import { and, eq, inArray, sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { PARAMS } from '@/lib/credit/params';
import { valueMicro, maxLtvBps } from '@/lib/credit/ltv';
import { debtMicro } from '@/lib/credit/interest';
import { checkOrigination } from '@/lib/credit/origination';
import { refusals, type Refusal } from '@/lib/credit/refusals';
import { transition, type LoanStatus } from '@/lib/credit/state';
import { currentAnchor, type AnchorView } from '@/lib/price/service';
import { getBalances, availableUnits } from '@/lib/gateway/balances';
import { SOURCES } from '@/lib/price/sources';

/** The ledger book: dollars Kedge may lend at once. Ledger-only (option 2), so it is a limit, not a wallet. */
export const BOOK_MICRO = 5_000_000n;
const PLEDGED: LoanStatus[] = ['pledged', 'open', 'liquidating'];

export type Deps = { anchor: () => Promise<AnchorView>; heldUnits: (tmUserId: string) => Promise<bigint>; now: () => Date };
export const defaultDeps: Deps = {
  anchor: () => currentAnchor(),
  heldUnits: async tmUserId => availableUnits(await getBalances(tmUserId), SOURCES.tracker.symbol, SOURCES.tracker.decimals),
  now: () => new Date(),
};

/** Compare-and-set: the update only lands if the loan is still in the expected state. False means another actor won. */
export async function setStatus(id: string, from: LoanStatus, to: LoanStatus, extra: Partial<typeof schema.loans.$inferInsert> = {}): Promise<boolean> {
  transition(from, to); // throws on an illegal move before touching the DB
  const rows = await db().update(schema.loans).set({ ...extra, status: to, updatedAt: new Date() })
    .where(and(eq(schema.loans.id, id), eq(schema.loans.status, from))).returning({ id: schema.loans.id });
  return rows.length === 1;
}

type Bad = { ok: false; code: 'BAD'; message: string };
const bad = (message: string): Bad => ({ ok: false, code: 'BAD', message });

async function record(r: Refusal, loanId: string | null, inputs: unknown) {
  await db().insert(schema.refusalLog).values({
    code: r.code, loanId, message: r.message,
    inputs: JSON.parse(JSON.stringify(inputs, (_, v) => (typeof v === 'bigint' ? v.toString() : v))),
  });
}

export async function pledgedUnits(borrowerId: string): Promise<bigint> {
  const r = await db().select({ s: sql<string>`coalesce(sum(${schema.loans.sharesUnits}), 0)` }).from(schema.loans)
    .where(and(eq(schema.loans.borrowerId, borrowerId), inArray(schema.loans.status, PLEDGED)));
  return BigInt(r[0].s);
}

async function outstandingMicro(): Promise<bigint> {
  const r = await db().select({ s: sql<string>`coalesce(sum(${schema.loans.principalMicro}), 0)` }).from(schema.loans)
    .where(and(eq(schema.loans.mode, 'live'), inArray(schema.loans.status, ['open', 'liquidating'])));
  return BigInt(r[0].s);
}

export type OpenResult = { ok: true; loanId: string } | Refusal | Bad;

/**
 * Open a loan: anchor, holdings, origination checks, then draft -> pledged -> open, each step a compare-and-set,
 * each with its ledger row. The pledge is a lien in the borrower's wallet (no transfer: transfers need $5).
 * LIVE reads real holdings; DRILL takes the stated shares, since a drill uses forced inputs.
 */
export async function openLoan(
  a: { borrowerId: string; mode: 'live' | 'drill'; principalMicro: bigint; sharesUnits?: bigint },
  deps: Deps = defaultDeps,
): Promise<OpenResult> {
  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, a.borrowerId)).limit(1);
  if (!b) return bad('Unknown borrower.');
  const live = a.mode === 'live';
  const view = await deps.anchor();

  let shares: bigint;
  if (live) {
    const free = (await deps.heldUnits(b.tmUserId)) - (await pledgedUnits(b.id));
    shares = free > 0n ? free : 0n;
    if (shares === 0n) return bad('No unpledged SPYX in this wallet.');
    if (a.principalMicro > PARAMS.liveCapMicro) { const r = refusals.liveCap(); await record(r, null, { ...a, shares }); return r; }
  } else {
    if (!a.sharesUnits || a.sharesUnits <= 0n) return bad('sharesUnits is required for a drill.');
    shares = a.sharesUnits;
  }

  const anchorNano = view.anchor.ok ? view.anchor.priceNano : 0n;
  const value = valueMicro(shares, anchorNano, SOURCES.tracker.decimals);
  const book = BOOK_MICRO - (await outstandingMicro());
  const check = checkOrigination({
    anchor: view.anchor, state: view.marketState, valueMicro: value, principalMicro: a.principalMicro,
    live, allowlisted: b.liveAllowed, bookAvailableMicro: book > 0n ? book : 0n,
  });
  if (!check.ok) { await record(check, null, { ...a, shares, value }); return check; }

  const [loan] = await db().insert(schema.loans).values({
    borrowerId: b.id, mode: a.mode, assetId: SOURCES.tracker.listingId, sharesUnits: shares, sharesDecimals: SOURCES.tracker.decimals,
    principalMicro: a.principalMicro, aprBps: PARAMS.aprBps, maxLtvBpsAtOpen: maxLtvBps(view.marketState),
    anchorNanoAtOpen: anchorNano, marketStateAtOpen: view.marketState,
  }).returning();

  const entry = (kind: 'pledge' | 'disburse') => db().insert(schema.ledger).values({
    loanId: loan.id, kind, ledgerOnly: true, status: 'completed', completedAt: deps.now(),
    amountMicro: kind === 'disburse' ? a.principalMicro : null,
    qty: kind === 'pledge' ? shares.toString() : null, assetId: kind === 'pledge' ? SOURCES.tracker.listingId : null,
  });
  if (!(await setStatus(loan.id, 'draft', 'pledged'))) return bad('Loan changed while opening.');
  await entry('pledge');
  if (!(await setStatus(loan.id, 'pledged', 'open', { openedAt: deps.now() }))) return bad('Loan changed while opening.');
  await entry('disburse'); // the unique index makes a second disburse impossible
  return { ok: true, loanId: loan.id };
}

export type RepayResult = { ok: true; paidMicro: bigint } | Bad;

/** Full repayment: debt at this second (interest rounded up), then the lien is released. A second call finds the loan already repaid and does nothing. */
export async function repayLoan(loanId: string, deps: Deps = defaultDeps): Promise<RepayResult> {
  const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, loanId)).limit(1);
  if (!l) return bad('Unknown loan.');
  if (l.status !== 'open' || !l.openedAt) return bad(`Loan is ${l.status}, not open.`);
  const now = deps.now();
  const debt = debtMicro(l.principalMicro, Math.max(0, Math.floor((now.getTime() - l.openedAt.getTime()) / 1000)));
  if (!(await setStatus(l.id, 'open', 'repaid', { closedAt: now }))) return bad('Loan changed before repayment landed.');
  const e = { loanId: l.id, ledgerOnly: true, status: 'completed', completedAt: now };
  await db().insert(schema.ledger).values({ ...e, kind: 'repay', amountMicro: debt });
  await db().insert(schema.ledger).values({ ...e, kind: 'release', qty: l.sharesUnits.toString(), assetId: l.assetId });
  await setStatus(l.id, 'repaid', 'closed');
  return { ok: true, paidMicro: debt };
}
