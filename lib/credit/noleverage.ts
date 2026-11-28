import { refusals, type Refusal } from './refusals';

/**
 * A buy may only spend dollars the borrower owns. Borrowed principal still on the books is excluded.
 * Credit for life, not leverage.
 */
export function checkNoLeverage(a: {
  availableUsdcMicro: bigint;
  outstandingPrincipalMicro: bigint;
  buyNotionalMicro: bigint;
}): { ok: true } | Refusal {
  const own = a.availableUsdcMicro - a.outstandingPrincipalMicro;
  const ownClamped = own > 0n ? own : 0n;
  if (a.buyNotionalMicro > ownClamped) return refusals.noLeverage(ownClamped);
  return { ok: true };
}
