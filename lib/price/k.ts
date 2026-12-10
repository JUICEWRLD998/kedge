import { pointAt } from './marketdata';
import { SOURCES } from './sources';

/** Ratio of a tokenized stock price to its perp price, scaled 1e12. The anchor is perp x k while NYSE is closed. */
export type K = { kE12: bigint; trackerNano: bigint; perpNano: bigint; trackerAgeS: number; perpAgeS: number; atS: number };

export function computeK(trackerNano: bigint, perpNano: bigint): bigint {
  if (perpNano <= 0n) throw new Error('perp price must be positive');
  return (trackerNano * 1_000_000_000_000n) / perpNano;
}

/**
 * k at the last close for any tracker/perp pair (defaults to SPYX / SP500).
 * Uses the token's own latest point at or before the close so the loan is valued in the exact pledged token.
 */
export async function bootstrapK(
  closeS: number,
  trackerSymbol: string = SOURCES.tracker.symbol,
  perpSymbol: string = SOURCES.perp.symbol,
  perpAssetClass: 'perp' = SOURCES.perp.assetClass,
): Promise<K> {
  const [t, p] = await Promise.all([pointAt(trackerSymbol, closeS), pointAt(perpSymbol, closeS, perpAssetClass)]);
  return { kE12: computeK(t.priceNano, p.priceNano), trackerNano: t.priceNano, perpNano: p.priceNano, trackerAgeS: t.ageS, perpAgeS: p.ageS, atS: closeS };
}

/** Each other tracker's price relative to the primary tracker at the close, scaled 1e12. */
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
