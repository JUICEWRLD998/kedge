import { PARAMS } from './params';

export type SalePlan = { kind: 'none' } | { kind: 'partial'; sellShares: bigint } | { kind: 'full' };

/** Shares to sell to bring LTV back to target, conservative on the fee and the guard. */
export function planSale(a: { debt: bigint; value: bigint; shares: bigint; venueMinMicro: bigint; targetBps?: number }): SalePlan {
  const T = BigInt(a.targetBps ?? PARAMS.targetLtvBps);
  const p = ((10_000n - BigInt(PARAMS.feeBps)) * (10_000n - BigInt(PARAMS.saleGuardBps))) / 10_000n;
  const num = a.debt * 10_000n - T * a.value;
  if (num <= 0n) return { kind: 'none' };
  let xv = (num + (p - T) - 1n) / (p - T);
  if (xv < a.venueMinMicro) xv = a.venueMinMicro;
  if (xv >= a.value || a.value - xv < a.venueMinMicro) return { kind: 'full' };
  const sell = (xv * a.shares + a.value - 1n) / a.value;
  return sell >= a.shares ? { kind: 'full' } : { kind: 'partial', sellShares: sell };
}

/** Refuse when the executable price is more than guardBps under the anchor. */
export function guardOk(execNano: bigint, anchorNano: bigint, guardBps: number = PARAMS.saleGuardBps): { ok: true } | { ok: false; underBps: bigint } {
  const floor = (anchorNano * (10_000n - BigInt(guardBps))) / 10_000n;
  if (execNano >= floor) return { ok: true };
  return { ok: false, underBps: ((anchorNano - execNano) * 10_000n) / anchorNano };
}
