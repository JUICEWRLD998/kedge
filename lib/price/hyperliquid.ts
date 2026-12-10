import { z } from 'zod';
import { parseUnits } from '@/lib/credit/money';
import { HL_URL, SOURCES } from './sources';

const Mids = z.record(z.string(), z.string());

let midsCache: { at: number; p: Promise<Record<string, string>> } | null = null;
export const resetHlCache = () => { midsCache = null; };

/** Fetch all Hyperliquid "xyz" builder-dex mids. Uses a 2s shared window only when `useCache` is true (never on direct credit/liquidation checks). */
export async function hlAllMids(f: typeof fetch = fetch, useCache = false): Promise<Record<string, string>> {
  if (!useCache || f !== fetch) {
    const res = await f(HL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'allMids', dex: 'xyz' }) });
    if (!res.ok) throw new Error(`hyperliquid: HTTP ${res.status}`);
    return Mids.parse(await res.json());
  }
  const now = Date.now();
  if (!midsCache || now - midsCache.at > 2_000) {
    const p = f(HL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'allMids', dex: 'xyz' }) })
      .then(async res => {
        if (!res.ok) throw new Error(`hyperliquid: HTTP ${res.status}`);
        return Mids.parse(await res.json());
      });
    p.catch(() => { midsCache = null; });
    midsCache = { at: now, p };
  }
  return midsCache.p;
}

/** Independent cross-check for a TM perp price: Hyperliquid's builder dex "xyz". Defaults to SP500 for backwards compatibility. */
export async function hlMid(f: typeof fetch = fetch, coin: string = SOURCES.perp.hlCoin, useCache = false): Promise<bigint> {
  const mids = await hlAllMids(f, useCache);
  const v = mids[coin];
  if (!v) throw new Error(`hyperliquid: no ${coin}`);
  return parseUnits(v, 9);
}
