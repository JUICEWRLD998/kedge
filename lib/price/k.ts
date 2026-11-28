import { pointAt } from './marketdata';
import { SOURCES } from './sources';

/** Ratio of the SPYX token price to the S&P perp price, scaled 1e12. The anchor is perp x k while NYSE is closed. */
export type K = { kE12: bigint; trackerNano: bigint; perpNano: bigint; trackerAgeS: number; perpAgeS: number; atS: number };

export function computeK(trackerNano: bigint, perpNano: bigint): bigint {
  if (perpNano <= 0n) throw new Error('perp price must be positive');
  return (trackerNano * 1_000_000_000_000n) / perpNano;
}

/**
 * k at the last close. Uses SPYX's own latest point at or before the close, because the three SPY trackers disagree by
 * up to 150 bp on a closed market (probe 2026-11-28) and the loan is valued in SPYX. The age of that point is kept
 * and shown, since a tracker that last traded hours before the close makes k less exact.
 */
export async function bootstrapK(closeS: number): Promise<K> {
  const [t, p] = await Promise.all([pointAt(SOURCES.tracker.symbol, closeS), pointAt(SOURCES.perp.symbol, closeS, SOURCES.perp.assetClass)]);
  return { kE12: computeK(t.priceNano, p.priceNano), trackerNano: t.priceNano, perpNano: p.priceNano, trackerAgeS: t.ageS, perpAgeS: p.ageS, atS: closeS };
}

/** Last close the plan ships with (Friday 2026-11-27 early close, 18:00 UTC). Used until a later bootstrap replaces it. */
export const CLOSE_2026_11_27_S = 1795802400;
