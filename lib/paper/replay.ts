import { view, planLiquidation, applySale, type Account, type Loan, type SaleQuote, type PriceCtx, type Event } from './engine';
import type { Health } from '@/lib/credit/ltv';

/** One step of a price path: time (ms) and price relative to the first point (1 = start). */
export type PathPoint = { t: number; ratio: number };

export type Frame = {
  t: number;
  anchorNano: bigint;
  /** Price change since the start of the path, in bp (already scaled and mirrored). */
  moveBp: number;
  ltvBps: number;
  health: Health;
  debtMicro: bigint;
  valueMicro: bigint;
  sharesUnits: bigint;
  sale?: { sellShares: bigint; paidToDebtMicro: bigint; surplusMicro: bigint; shortfallMicro: bigint; priceNano: bigint; source: SaleQuote['source']; raw: unknown; closed: boolean };
};

export type ReplayOut = {
  frames: Frame[];
  sold: boolean;
  /** Account and loan as they end after the replay. Copies: the caller's objects are never touched. */
  account: Account;
  loan: Loan;
};

const priceAt = (startNano: bigint, ratio: number) => (startNano * BigInt(Math.round(ratio * 1e9))) / 1_000_000_000n;
export const MAX_SALES = 4;

/**
 * Run a copy of one loan through a price path with the same health and sale rules as the live engine.
 * `quote` prices a sale: it receives the shares and the historic anchor at that moment. NYSE is closed for the whole weekend.
 * Interest accrues by the second between points. Nothing here reads the database or the clock.
 */
export async function replay(a: {
  account: Account; loan: Loan; path: readonly PathPoint[]; startAnchorNano: bigint;
  quote: (shares: bigint, anchorNano: bigint) => Promise<SaleQuote>;
}): Promise<ReplayOut> {
  let account = a.account;
  let loan: Loan = { ...a.loan, accrualAt: new Date(a.path[0]?.t ?? a.loan.accrualAt.getTime()) };
  const frames: Frame[] = [];
  let sales = 0;
  for (const p of a.path) {
    const now = new Date(p.t);
    const anchorNano = priceAt(a.startAnchorNano, p.ratio);
    const price: PriceCtx = { anchor: { ok: true, priceNano: anchorNano, method: 'perp', used: ['replay'], skipped: [] }, state: 'closed' };
    const v = view(loan, anchorNano, 'closed', now);
    const frame: Frame = { t: p.t, anchorNano, moveBp: Math.round((p.ratio - 1) * 10_000), ltvBps: v.ltvBps, health: v.health, debtMicro: v.debtMicro, valueMicro: v.valueMicro, sharesUnits: loan.sharesUnits };
    if (loan.status === 'open' && sales < MAX_SALES) {
      const plan = planLiquidation(loan, price, now);
      if (plan.kind === 'partial' || plan.kind === 'full') {
        const q = await a.quote(plan.sellShares, anchorNano);
        const r = applySale({ account, loan, plan, quote: q, anchorNano, now });
        sales++;
        if (r.ok) {
          const ev = r.events.find((e): e is Event & { kind: 'sale' } => e.kind === 'sale')!;
          const d = ev.detail as Record<string, string>;
          account = r.account; loan = r.loan;
          frame.sale = {
            sellShares: ev.sharesUnits ?? 0n, paidToDebtMicro: BigInt(d.paidToDebtMicro), surplusMicro: BigInt(d.surplusMicro), shortfallMicro: BigInt(d.shortfallMicro),
            priceNano: q.priceNano, source: q.source, raw: q.raw ?? null, closed: r.loan.status !== 'open',
          };
          const after = view(loan, anchorNano, 'closed', now);
          frame.ltvBps = after.ltvBps; frame.health = after.health; frame.debtMicro = after.debtMicro; frame.valueMicro = after.valueMicro; frame.sharesUnits = loan.sharesUnits;
        }
      }
    }
    frames.push(frame);
    if (loan.status !== 'open') break;
  }
  return { frames, sold: frames.some(f => f.sale), account, loan };
}
