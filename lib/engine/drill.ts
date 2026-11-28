import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { loanView } from '@/lib/loans/view';
import { liquidateLoan, defaultLiqDeps, type LiqDeps, type LiqResult } from './liquidate';

export type DrillResult = { ok: false; message: string } | { ok: true; ltvBps: number; thresholdBps: number; targetBps: number; result: LiqResult };

/**
 * DRILL: lowers ONE live loan's liquidation threshold to 300 bps under its current LTV (target 500 bps lower), then runs the
 * real liquidation path. Nothing after the threshold change is simulated: it is the production sale, labelled DRILL in the UI.
 */
export async function drillLoan(loanId: string, deps: LiqDeps = defaultLiqDeps): Promise<DrillResult> {
  const [l] = await db().select().from(schema.loans).where(eq(schema.loans.id, loanId)).limit(1);
  if (!l) return { ok: false, message: 'Unknown loan.' };
  if (l.mode !== 'live') return { ok: false, message: 'Only a live loan can be drilled; a drill loan holds shares that do not exist.' };
  if (l.status !== 'open') return { ok: false, message: `Loan is ${l.status}, not open.` };
  const view = await deps.anchor();
  if (!view.anchor.ok) return { ok: false, message: 'The anchor is unavailable, so the drill cannot price a sale.' };
  const v = loanView(l, view.anchor.priceNano, view.marketState, deps.now());
  const threshold = Math.max(1, v.ltvBps - 300);
  const target = Math.max(0, threshold - 500);
  await db().update(schema.loans).set({ liqThresholdBps: threshold, targetLtvBps: target, updatedAt: new Date() }).where(eq(schema.loans.id, loanId));
  return { ok: true, ltvBps: v.ltvBps, thresholdBps: threshold, targetBps: target, result: await liquidateLoan(loanId, deps) };
}
