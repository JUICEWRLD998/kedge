import { and, eq, sql } from 'drizzle-orm';
import { createHash } from 'node:crypto';
import { db, schema } from '@/lib/db';
import { PARAMS } from '@/lib/credit/params';
import { parseUnits, formatUnits } from '@/lib/credit/money';
import type { Refusal } from '@/lib/credit/refusals';
import type { MarketState } from '@/lib/credit/ltv';
import { currentAnchor, sharedAnchor, type AnchorView } from '@/lib/price/service';
import { getQuote } from '@/lib/gateway/quotes';
import { SOURCES } from '@/lib/price/sources';
import {
  open, repay, addCollateral, planLiquidation, applySale, startingShares, startingCashMicro, START_CHOICES, DECIMALS,
  type Account, type Loan, type Event, type Fail, type PriceCtx, type SaleQuote,
} from './engine';

export type Deps = {
  anchor: () => Promise<AnchorView>;
  sharedAnchor: () => Promise<AnchorView>;
  quoteSell: (sharesUnits: bigint, anchorNano: bigint) => Promise<SaleQuote>;
  now: () => Date;
  newId: () => string;
};

/**
 * A paper sale is priced by a real Gateway quote (free, moves nothing). It needs any org user for TM-On-Behalf-Of, so it uses the first
 * borrower row. If the quote cannot be had, the sale is priced at the anchor less the measured spread and labelled "estimated".
 */
export async function liveQuoteSell(sharesUnits: bigint, anchorNano: bigint, now = new Date()): Promise<SaleQuote> {
  try {
    const userId = process.env.TM_QUOTE_USER_ID ?? (await db().select({ u: schema.borrowers.tmUserId }).from(schema.borrowers).limit(1))[0]?.u;
    if (!userId) throw new Error('no org user to quote for');
    const q = await getQuote({ userId, assetId: SOURCES.tracker.listingId, qty: formatUnits(sharesUnits, DECIMALS), qtyUnit: 'base', side: 'sell' });
    return { priceNano: parseUnits(q.price, 9), feeMicro: parseUnits(q.fee, 6), source: 'gateway-quote', quotedAt: now, raw: q };
  } catch {
    const spread = 75n; // bp under the anchor, measured 70-85 on the sell side (P0)
    const px = (anchorNano * (10_000n - spread)) / 10_000n;
    const gross = (sharesUnits * px) / 10n ** BigInt(DECIMALS + 3);
    return { priceNano: px, feeMicro: (gross * BigInt(PARAMS.feeBps)) / 10_000n, source: 'estimated', quotedAt: now };
  }
}

export const defaultDeps: Deps = {
  anchor: () => currentAnchor(),
  sharedAnchor: () => sharedAnchor(),
  quoteSell: (s, a) => liveQuoteSell(s, a),
  now: () => new Date(),
  newId: () => crypto.randomUUID(),
};

const ctx = (v: AnchorView): PriceCtx => ({ anchor: v.anchor, state: v.marketState });
const SIGNUPS_PER_IP_PER_DAY = 20;

const toLoan = (r: typeof schema.paperLoans.$inferSelect): Loan => ({
  id: r.id, accountId: r.accountId, status: r.status as Loan['status'], sharesUnits: r.sharesUnits, principalMicro: r.principalMicro,
  accruedMicro: r.accruedMicro, accrualAt: r.accrualAt, aprBps: r.aprBps, liqThresholdBps: r.liqThresholdBps, targetLtvBps: r.targetLtvBps,
  maxLtvBpsAtOpen: r.maxLtvBpsAtOpen, anchorNanoAtOpen: r.anchorNanoAtOpen, marketStateAtOpen: r.marketStateAtOpen as MarketState,
  openedAt: r.openedAt, closedAt: r.closedAt,
});
const toAccount = (r: typeof schema.paperAccounts.$inferSelect): Account => ({ id: r.id, sharesUnits: r.sharesUnits, cashMicro: r.cashMicro });

export const hashIp = (ip: string) => createHash('sha256').update('kedge-paper-ip:' + ip).digest('hex').slice(0, 32);

async function logEvents(accountId: string, loanId: string | null, evs: Event[], at: Date) {
  if (!evs.length) return;
  await db().insert(schema.paperEvents).values(evs.map(e => ({
    accountId, loanId, kind: e.kind, amountMicro: e.amountMicro ?? null, sharesUnits: e.sharesUnits ?? null, anchorNano: e.anchorNano ?? null,
    detail: e.detail ? JSON.parse(JSON.stringify(e.detail, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) : null, createdAt: at,
  })));
}
async function logRefusal(accountId: string, r: Fail, inputs: unknown) {
  await db().insert(schema.paperEvents).values({ accountId, kind: 'refused', detail: JSON.parse(JSON.stringify({ code: r.code, message: r.message, inputs }, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) });
}

export type Result<T> = ({ ok: true } & T) | Fail;

export async function createAccount(a: { startUsd: number; ip: string }, deps: Deps = defaultDeps): Promise<Result<{ accountId: string }>> {
  if (!(START_CHOICES as readonly number[]).includes(a.startUsd)) return { ok: false, code: 'BAD', message: `Choose a starting balance of ${START_CHOICES.map(x => '$' + x).join(', ')}.` };
  const view = await deps.sharedAnchor();
  if (!view.anchor.ok) return { ok: false, code: 'BAD', message: 'Pricing is paused right now, so a paper account cannot be priced. Try again in a minute.' };
  const ipHash = hashIp(a.ip);
  const day = deps.now().toISOString().slice(0, 10);
  const key = 'paper:' + ipHash;
  const [row] = await db().insert(schema.previewWallets).values({ ipHash: key, day, count: 1 })
    .onConflictDoUpdate({ target: [schema.previewWallets.ipHash, schema.previewWallets.day], set: { count: sql`${schema.previewWallets.count} + 1` } }).returning();
  if (row.count > SIGNUPS_PER_IP_PER_DAY) return { ok: false, code: 'BAD', message: 'Too many paper accounts from this network today. Try again tomorrow.' };
  const shares = startingShares(a.startUsd, view.anchor.priceNano);
  const [acc] = await db().insert(schema.paperAccounts).values({ sharesUnits: shares, cashMicro: startingCashMicro(a.startUsd), startUsd: a.startUsd, ipHash }).returning({ id: schema.paperAccounts.id });
  await db().insert(schema.paperEvents).values({ accountId: acc.id, kind: 'account_open', sharesUnits: shares, anchorNano: view.anchor.priceNano, detail: { startUsd: a.startUsd } });
  return { ok: true, accountId: acc.id };
}

export async function loadAccount(id: string) {
  const [a] = await db().select().from(schema.paperAccounts).where(eq(schema.paperAccounts.id, id)).limit(1);
  if (!a) return null;
  const loans = await db().select().from(schema.paperLoans).where(eq(schema.paperLoans.accountId, id)).orderBy(schema.paperLoans.openedAt);
  return { account: toAccount(a), startUsd: a.startUsd, loans: loans.map(toLoan) };
}
export async function loadEvents(id: string, limit = 100) {
  return db().select().from(schema.paperEvents).where(eq(schema.paperEvents.accountId, id)).orderBy(sql`${schema.paperEvents.createdAt} desc`).limit(limit);
}

/** Compare-and-set the loan, then apply the account delta atomically. A lost race returns false and changes nothing. */
async function persist(before: Loan, after: Loan, accBefore: Account, accAfter: Account): Promise<boolean> {
  const upd = await db().update(schema.paperLoans).set({
    status: after.status, sharesUnits: after.sharesUnits, principalMicro: after.principalMicro, accruedMicro: after.accruedMicro,
    accrualAt: after.accrualAt, closedAt: after.closedAt, version: sql`${schema.paperLoans.version} + 1`,
  }).where(and(eq(schema.paperLoans.id, before.id), eq(schema.paperLoans.status, before.status),
    eq(schema.paperLoans.principalMicro, before.principalMicro), eq(schema.paperLoans.accruedMicro, before.accruedMicro),
    eq(schema.paperLoans.sharesUnits, before.sharesUnits))).returning({ id: schema.paperLoans.id });
  if (upd.length !== 1) return false;
  const dShares = accAfter.sharesUnits - accBefore.sharesUnits;
  const dCash = accAfter.cashMicro - accBefore.cashMicro;
  try {
    await db().update(schema.paperAccounts).set({
      sharesUnits: sql`${schema.paperAccounts.sharesUnits} + ${dShares}`, cashMicro: sql`${schema.paperAccounts.cashMicro} + ${dCash}`,
    }).where(eq(schema.paperAccounts.id, accAfter.id)); // the >= 0 constraints refuse an overdraft
  } catch (e) {
    await db().update(schema.paperLoans).set({
      status: before.status, sharesUnits: before.sharesUnits, principalMicro: before.principalMicro, accruedMicro: before.accruedMicro,
      accrualAt: before.accrualAt, closedAt: before.closedAt,
    }).where(eq(schema.paperLoans.id, before.id));
    throw e;
  }
  return true;
}

const RACE: Fail = { ok: false, code: 'BAD', message: 'This loan just changed. Reload and try again.' };

export async function openLoan(a: { accountId: string; principalMicro: bigint; sharesUnits?: bigint }, deps: Deps = defaultDeps): Promise<Result<{ loanId: string }>> {
  const s = await loadAccount(a.accountId);
  if (!s) return { ok: false, code: 'BAD', message: 'Unknown paper account.' };
  const view = await deps.anchor();
  const shares = a.sharesUnits ?? s.account.sharesUnits;
  const openCount = s.loans.filter(l => l.status === 'open' || l.status === 'liquidating').length;
  const r = open({ account: s.account, openLoans: openCount, principalMicro: a.principalMicro, sharesUnits: shares, price: ctx(view), now: deps.now(), id: deps.newId() });
  if (!r.ok) { await logRefusal(a.accountId, r, a); return r; }
  // Debit the shares first (the >= 0 constraint is the guard), then write the loan, then credit the cash.
  await db().update(schema.paperAccounts).set({ sharesUnits: sql`${schema.paperAccounts.sharesUnits} - ${shares}` }).where(eq(schema.paperAccounts.id, a.accountId));
  try {
    const l = r.loan;
    await db().insert(schema.paperLoans).values({
      id: l.id, accountId: l.accountId, status: l.status, sharesUnits: l.sharesUnits, sharesDecimals: DECIMALS, principalMicro: l.principalMicro,
      accruedMicro: 0n, accrualAt: l.accrualAt, aprBps: l.aprBps, liqThresholdBps: l.liqThresholdBps, targetLtvBps: l.targetLtvBps,
      maxLtvBpsAtOpen: l.maxLtvBpsAtOpen, anchorNanoAtOpen: l.anchorNanoAtOpen, marketStateAtOpen: l.marketStateAtOpen, openedAt: l.openedAt,
    });
  } catch (e) {
    await db().update(schema.paperAccounts).set({ sharesUnits: sql`${schema.paperAccounts.sharesUnits} + ${shares}` }).where(eq(schema.paperAccounts.id, a.accountId));
    throw e;
  }
  await db().update(schema.paperAccounts).set({ cashMicro: sql`${schema.paperAccounts.cashMicro} + ${a.principalMicro}` }).where(eq(schema.paperAccounts.id, a.accountId));
  await logEvents(a.accountId, r.loan.id, [r.event], deps.now());
  return { ok: true, loanId: r.loan.id };
}

async function loadFor(accountId: string, loanId: string) {
  const s = await loadAccount(accountId);
  const loan = s?.loans.find(l => l.id === loanId);
  return s && loan ? { s, loan } : null;
}

export async function repayLoan(a: { accountId: string; loanId: string; amountMicro: bigint; all?: boolean }, deps: Deps = defaultDeps): Promise<Result<{ closed: boolean }>> {
  const f = await loadFor(a.accountId, a.loanId);
  if (!f) return { ok: false, code: 'BAD', message: 'Unknown loan.' };
  const r = repay({ account: f.s.account, loan: f.loan, amountMicro: a.amountMicro, all: a.all, now: deps.now() });
  if (!r.ok) { await logRefusal(a.accountId, r, a); return r; }
  if (!(await persist(f.loan, r.loan, f.s.account, r.account))) return RACE;
  await logEvents(a.accountId, a.loanId, r.events, deps.now());
  return { ok: true, closed: r.loan.status === 'closed' };
}

export async function addLoanCollateral(a: { accountId: string; loanId: string; sharesUnits: bigint }, deps: Deps = defaultDeps): Promise<Result<object>> {
  const f = await loadFor(a.accountId, a.loanId);
  if (!f) return { ok: false, code: 'BAD', message: 'Unknown loan.' };
  const r = addCollateral({ account: f.s.account, loan: f.loan, sharesUnits: a.sharesUnits });
  if (!r.ok) { await logRefusal(a.accountId, r, a); return r; }
  if (!(await persist(f.loan, r.loan, f.s.account, r.account))) return RACE;
  await logEvents(a.accountId, a.loanId, r.events, deps.now());
  return { ok: true };
}

export type SweepLine = { loanId: string; action: 'ok' | 'paused' | 'sold' | 'refused' | 'race'; refusal?: Refusal };

/** Check every open loan of one account (or all accounts when id is null) and run the sale if the loan is past its threshold. Same rules as the live engine. */
export async function sweep(accountId: string | null, deps: Deps = defaultDeps): Promise<SweepLine[]> {
  const rows = await db().select().from(schema.paperLoans)
    .where(accountId ? and(eq(schema.paperLoans.accountId, accountId), eq(schema.paperLoans.status, 'open')) : eq(schema.paperLoans.status, 'open'));
  if (!rows.length) return [];
  const view = await deps.anchor();
  const lines: SweepLine[] = [];
  for (const row of rows) {
    const loan = toLoan(row);
    const now = deps.now();
    const plan = planLiquidation(loan, ctx(view), now);
    if (plan.kind === 'none') { lines.push({ loanId: loan.id, action: 'ok' }); continue; }
    if (plan.kind === 'paused') { lines.push({ loanId: loan.id, action: 'paused', refusal: plan.refusal }); continue; }
    if (!view.anchor.ok) continue;
    const [acc] = await db().select().from(schema.paperAccounts).where(eq(schema.paperAccounts.id, loan.accountId)).limit(1);
    const account = toAccount(acc);
    const quote = await deps.quoteSell(plan.sellShares, view.anchor.priceNano);
    const r = applySale({ account, loan, plan, quote, anchorNano: view.anchor.priceNano, now });
    if (!r.ok) { await logRefusal(loan.accountId, r, { loanId: loan.id }); lines.push({ loanId: loan.id, action: 'refused', refusal: r as Refusal }); continue; }
    if (!(await persist(loan, r.loan, account, r.account))) { lines.push({ loanId: loan.id, action: 'race' }); continue; }
    await logEvents(loan.accountId, loan.id, r.events, now);
    lines.push({ loanId: loan.id, action: 'sold' });
  }
  return lines;
}
