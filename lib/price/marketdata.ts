import { z } from 'zod';
import { parseUnits } from '@/lib/credit/money';
import { MARKET_BASE } from './sources';

const Point = z.object({ symbol: z.string(), timestamp: z.number(), price: z.string() });

export type PricePoint = { priceNano: bigint; ts: number; ageS: number };

export const deps = { fetch: (u: string) => fetch(u), nowS: () => Math.floor(Date.now() / 1000) };

/** The only market-data call that carries a timestamp, so staleness is measured from it. Candles have none. */
export async function pointAt(symbol: string, atS: number, assetClass?: string): Promise<PricePoint> {
  const q = new URLSearchParams({ symbol, timestamp: String(atS) });
  if (assetClass) q.set('asset_class', assetClass);
  const res = await deps.fetch(`${MARKET_BASE}/prices/history/point?${q}`);
  if (!res.ok) throw new Error(`market data ${symbol}: HTTP ${res.status}`);
  const p = Point.parse(await res.json());
  return { priceNano: parseUnits(p.price, 9), ts: p.timestamp, ageS: Math.max(0, atS - p.timestamp) };
}

export const latestPoint = (symbol: string, assetClass?: string) => pointAt(symbol, deps.nowS(), assetClass);
