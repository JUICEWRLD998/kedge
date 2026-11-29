import { eq, and } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { defaultDeps, setStatus, type Deps } from '@/lib/loans/service';
import { loanView } from '@/lib/loans/view';
import { guardOk, planSale } from '@/lib/credit/liquidation';
import { interestMicro } from '@/lib/credit/interest';
import { formatUnits, parseUnits } from '@/lib/credit/money';
import { refusals, type Refusal } from '@/lib/credit/refusals';
import { verifyPreparedOrder } from '@/lib/signer/verify';
import { stampPayload } from '@/lib/signer/stamp';
import { pilotKey } from '@/lib/signer/server';
import { SOURCES } from '@/lib/price/sources';
import { getQuote } from '@/lib/gateway/quotes';
import { createOrder, executeOrder, getOrderStatus, getOrderDetail } from '@/lib/gateway/orders';
import type { OrderCreate } from '@/lib/gateway/types';
import { settleSale } from './settle';

export type GatewayOps = {
  quote(userId: string, assetId: string, qty: string): Promise<{ price: string }>;
  create(userId: string, assetId: string, qty: string): Promise<OrderCreate>;
  execute(userId: string, orderId: string, signatures: string[]): Promise<void>;
  status(userId: string, orderId: string): Promise<string>;
  /** Optional: the transaction hash and explorer link of a settled order. */
  detail?(userId: string, orderId: string): Promise<{ tx_hash?: string | null; explorer_url?: string | null }>;
};

export const realGateway: GatewayOps = {
  quote: (userId, assetId, qty) => getQuote({ userId, assetId, qty, qtyUnit: 'base', side: 'sell' }),
  create: (userId, assetId, qty) => createOrder({ userId, assetId, side: 'sell', qty }),
  execute: async (userId, orderId, signatures) => { await executeOrder({ userId, orderId, signatures }); },
  status: async (userId, orderId) => (await getOrderStatus({ userId, orderId })).status,
  detail: (userId, orderId) => getOrderDetail({ userId, orderId }),
};

type Borrower = typeof schema.borrowers.$inferSelect;

/** Server-kind wallets sign here. A browser-key wallet cannot be signed for by the server, so it is refused, never faked. */
export function defaultSign(b: Borrower, payload: string): string {
  if (b.signerKind !== 'server') throw new Error("This wallet is signed in its owner's browser; the server cannot sell for it.");
  const master = process.env.KEDGE_MASTER_SECRET;
  if (master && /^[0-9a-f]{64}$/i.test(master)) {
    const k = pilotKey(master, b.id); // a pilot wallet's key is derived from its id
    if (k.pubHex === b.signerPublicKey) return stampPayload(k.privHex, b.signerPublicKey, payload);
  }
  const priv = process.env.KEDGE_LIVE_SIGNER_PRIV;
  if (!priv) throw new Error('KEDGE_LIVE_SIGNER_PRIV is not set.');
  return stampPayload(priv, b.signerPublicKey, payload);
}

export type LiqDeps = Deps & {
  gw: GatewayOps;
  sign: (b: Borrower, payload: string) => string;
  /** The smallest sale the venue accepts, in micro-USDC. Unmeasured: the $1.40 buy passed, the sell minimum is learned in the first real sale. */
  venueMinMicro: bigint;
  polls: number;
  pollMs: number;
  sleep: (ms: number) => Promise<void>;
};
export const defaultLiqDeps: LiqDeps = {
  ...defaultDeps, gw: realGateway, sign: defaultSign, venueMinMicro: 1_000_000n, polls: 20, pollMs: 1500,
  sleep: ms => new Promise(r => setTimeout(r, ms)),
};

export type LiqResult =
  | { ok: true; kind: 'full' | 'partial'; soldUnits: bigint; proceedsMicro: bigint; toBookMicro: bigint; surplusMicro: bigint; shortfallMicro: bigint; orderId: string }
  | { ok: false; code: string; message: string; pending?: boolean };

const no = (code: string, message: string, pending = false): LiqResult => ({ ok: false, code, message, pending });

async function refuse(r: Refusal, loanId: string, inputs: unknown): Promise<LiqResult> {
  await db().insert(schema.refusalLog).values({ code: r.code, loanId, message: r.message, inputs: JSON.parse(JSON.stringify(inputs, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) });
  return no(r.code, r.message);
}

/**
 * The production liquidation path (plan 6.9): CAS open -> liquidating, quote, guard, create, verify, record the order id
 * BEFORE executing, stamp, execute, poll, then settle. Every failure before the order lands puts the loan back to open.
 */
export async function liquidateLoan(loanId: string, deps: LiqDeps = defaultLiqDeps): Promise<LiqResult> {
  const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, loanId)).limit(1);
  if (!l) return no('BAD', 'Unknown loan.');
  if (l.status === 'liquidating') return resumeLiquidation(loanId, deps);
  if (l.status !== 'open' || !l.openedAt) return no('BAD', `Loan is ${l.status}, not open.`);
  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, l.borrowerId)).limit(1);

  const view = await deps.anchor();
  if (!view.anchor.ok) {
    const a = view.anchor;
    return refuse(a.code === 'R1' ? refusals.anchorStale(Number(/(\d+)s/.exec(a.detail)?.[1] ?? 0)) : refusals.feedsDisagree(Number(/(\d+) bp/.exec(a.detail)?.[1] ?? 0)), l.id, { detail: a.detail });
  }
  const anchorNano = view.anchor.priceNano;
  const v = loanView(l, anchorNano, view.marketState, deps.now());
  if (BigInt(v.ltvBps) < BigInt(l.liqThresholdBps)) return no('NOT_LIQUIDATABLE', `LTV ${v.ltvBps / 100}% is under the ${l.liqThresholdBps / 100}% threshold.`);

  const plan = planSale({ debt: BigInt(v.debtMicro), value: BigInt(v.valueMicro), shares: l.sharesUnits, venueMinMicro: deps.venueMinMicro, targetBps: l.targetLtvBps });
  if (plan.kind === 'none') return no('NOT_LIQUIDATABLE', 'Nothing to sell: the loan is back under its target.');
  const sell = plan.kind === 'full' ? l.sharesUnits : plan.sellShares;

  if (!(await setStatus(l.id, 'open', 'liquidating'))) return no('RACE', 'Another tick took this loan.');
  const back = async (r: LiqResult) => { await setStatus(l.id, 'liquidating', 'open'); return r; };

  const qty = formatUnits(sell, l.sharesDecimals);
  try {
    const q = await deps.gw.quote(b.tmUserId, SOURCES.tracker.listingId, qty);
    const g = guardOk(parseUnits(q.price, 9), anchorNano);
    if (!g.ok) return back(await refuse(refusals.fireSale(qty, g.underBps), l.id, { qty, price: q.price, anchorNano }));

    const prepared = await deps.gw.create(b.tmUserId, SOURCES.tracker.listingId, qty);
    const ok = verifyPreparedOrder({ side: 'sell', qty }, prepared, anchorNano);
    if (!ok.ok) return back(no('VERIFY', ok.reason));

    const proceeds = prepared.quote?.qty_out ? parseUnits(prepared.quote.qty_out, 6) : 0n;
    await db().insert(schema.ledger).values({
      loanId: l.id, kind: 'liq_sell', ledgerOnly: false, tmKind: 'order', tmId: prepared.order_id, status: 'pending',
      assetId: SOURCES.tracker.listingId, qty, amountMicro: proceeds,
    });
    const signatures = prepared.payloads.map(p => deps.sign(b, p.payload));
    await deps.gw.execute(b.tmUserId, prepared.order_id, signatures);
  } catch (e) {
    const sent = await db().select().from(schema.ledger).where(and(eq(schema.ledger.loanId, l.id), eq(schema.ledger.kind, 'liq_sell')));
    if (sent.length) return no('PENDING', `Order recorded but not confirmed (${(e as Error).message}). The next tick will check it.`, true); // never re-create: the order may have landed
    return back(no('GATEWAY', (e as Error).message));
  }
  return resumeLiquidation(l.id, deps);
}

/** Poll the recorded order, then settle. Safe to call again after a crash: it never creates a second order. */
export async function resumeLiquidation(loanId: string, deps: LiqDeps): Promise<LiqResult> {
  const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, loanId)).limit(1);
  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, l.borrowerId)).limit(1);
  const [row] = await db().select().from(schema.ledger).where(and(eq(schema.ledger.loanId, loanId), eq(schema.ledger.kind, 'liq_sell')));
  if (!row || !row.tmId) { await setStatus(loanId, 'liquidating', 'open'); return no('BAD', 'No sale order was recorded; the loan is open again.'); }

  let status = 'pending';
  for (let i = 0; i < deps.polls; i++) {
    status = await deps.gw.status(b.tmUserId, row.tmId);
    if (status === 'complete' || status === 'failed' || status === 'canceled') break;
    await deps.sleep(deps.pollMs);
  }
  if (status === 'failed' || status === 'canceled') {
    await db().update(schema.ledger).set({ status }).where(eq(schema.ledger.id, row.id));
    await setStatus(loanId, 'liquidating', 'open');
    return no('ORDER_' + status.toUpperCase(), `The sale order ${status}. The loan is open again.`);
  }
  if (status !== 'complete') return no('PENDING', `The sale order is still ${status}. The next tick will check it.`, true);

  const now = deps.now();
  const sold = parseUnits(row.qty!, l.sharesDecimals);
  const full = sold >= l.sharesUnits;
  const secs = Math.max(0, Math.floor((now.getTime() - (l.openedAt?.getTime() ?? now.getTime())) / 1000));
  const s = settleSale({ proceedsMicro: row.amountMicro ?? 0n, principalMicro: l.principalMicro, accruedInterestMicro: interestMicro(l.principalMicro, secs, l.aprBps), full });

  // The receipt: best effort. A missing hash never blocks settlement, and the order id still proves the sale.
  const d = await deps.gw.detail?.(b.tmUserId, row.tmId).catch(() => undefined);
  await db().update(schema.ledger).set({ status: 'completed', completedAt: now, txHash: d?.tx_hash ?? null, explorerUrl: d?.explorer_url ?? null }).where(eq(schema.ledger.id, row.id));
  const e = { loanId, ledgerOnly: true, status: 'completed', completedAt: now };
  // The proceeds stay in the borrower's Gateway wallet (transfers need $5), so these two rows are the allocation, not a transfer.
  if (s.toBookMicro > 0n) await db().insert(schema.ledger).values({ ...e, kind: 'proceeds_to_book', amountMicro: s.toBookMicro });
  if (s.surplusMicro > 0n) await db().insert(schema.ledger).values({ ...e, kind: 'surplus_to_borrower', amountMicro: s.surplusMicro });

  if (full) await setStatus(loanId, 'liquidating', 'liquidated', { closedAt: now, failureReason: s.shortfallMicro > 0n ? `shortfall ${s.shortfallMicro} micro` : null });
  else await setStatus(loanId, 'liquidating', 'open', { sharesUnits: l.sharesUnits - sold, principalMicro: s.newPrincipalMicro, openedAt: now });
  return { ok: true, kind: full ? 'full' : 'partial', soldUnits: sold, proceedsMicro: row.amountMicro ?? 0n, toBookMicro: s.toBookMicro, surplusMicro: s.surplusMicro, shortfallMicro: s.shortfallMicro, orderId: row.tmId };
}
