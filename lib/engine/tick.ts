import { and, eq, inArray } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { loanView } from '@/lib/loans/view';
import { liquidateLoan, resumeLiquidation, defaultLiqDeps, type LiqDeps, type LiqResult } from './liquidate';

export type TickLine = { loanId: string; ltvBps: number | null; action: 'ok' | 'frozen' | 'resumed' | 'liquidated'; result?: LiqResult };

/**
 * One pass over every LIVE loan. A loan stuck in `liquidating` is resumed first (it already has an order, so it is never re-sold).
 * A frozen anchor does nothing: no sale, no new loan. Repay still works elsewhere.
 */
export async function tick(deps: LiqDeps = defaultLiqDeps): Promise<{ at: string; anchorOk: boolean; lines: TickLine[] }> {
  const view = await deps.anchor();
  // One row per tick, priced or not, so /api/health can say when the engine last ran.
  await db().insert(schema.priceTicks).values(view.anchor.ok
    ? { source: view.anchor.method, symbol: 'SPYX', priceNano: view.anchor.priceNano, fetchedAt: deps.now() }
    : { source: 'heartbeat', symbol: 'SPYX', priceNano: 0n, fetchedAt: deps.now() });
  const loans = await db().select().from(schema.loans).where(and(eq(schema.loans.mode, 'live'), inArray(schema.loans.status, ['open', 'liquidating'])));
  const lines: TickLine[] = [];
  for (const l of loans) {
    if (l.status === 'liquidating') {
      lines.push({ loanId: l.id, ltvBps: null, action: 'resumed', result: await resumeLiquidation(l.id, deps) });
      continue;
    }
    if (!view.anchor.ok) { lines.push({ loanId: l.id, ltvBps: null, action: 'frozen' }); continue; }
    const v = loanView(l, view.anchor.priceNano, view.marketState, deps.now());
    if (BigInt(v.ltvBps) >= BigInt(l.liqThresholdBps)) lines.push({ loanId: l.id, ltvBps: v.ltvBps, action: 'liquidated', result: await liquidateLoan(l.id, deps) });
    else lines.push({ loanId: l.id, ltvBps: v.ltvBps, action: 'ok' });
  }
  return { at: deps.now().toISOString(), anchorOk: view.anchor.ok, lines };
}
