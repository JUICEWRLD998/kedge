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

/** Each other tracker's price relative to SPYX at the close, scaled 1e12: scale = SPYX / issuer. Multiplying a fresh issuer price by it puts that issuer in SPYX terms. */
export async function issuerScalesAtClose(closeS: number, trackerNano: bigint, symbols: readonly string[]): Promise<Record<string, { scaleE12: bigint } | { err: string }>> {
  const out: Record<string, { scaleE12: bigint } | { err: string }> = {};
  await Promise.all(symbols.map(async sym => {
    try {
      const p = await pointAt(sym, closeS);
      if (p.priceNano <= 0n) throw new Error('non-positive price at close');
      out[sym] = { scaleE12: (trackerNano * 1_000_000_000_000n) / p.priceNano };
    } catch (e) {
      out[sym] = { err: String((e as Error)?.message ?? e) };
    }
  }));
  return out;
}
