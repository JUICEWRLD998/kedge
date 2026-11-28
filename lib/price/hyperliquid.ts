import { z } from 'zod';
import { parseUnits } from '@/lib/credit/money';
import { HL_URL, SOURCES } from './sources';

const Mids = z.record(z.string(), z.string());

/** Independent cross-check for the TM perp price: Hyperliquid's builder dex "xyz". */
export async function hlMid(f: typeof fetch = fetch): Promise<bigint> {
  const res = await f(HL_URL, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ type: 'allMids', dex: 'xyz' }) });
  if (!res.ok) throw new Error(`hyperliquid: HTTP ${res.status}`);
  const v = Mids.parse(await res.json())[SOURCES.perp.hlCoin];
  if (!v) throw new Error(`hyperliquid: no ${SOURCES.perp.hlCoin}`);
  return parseUnits(v, 9);
}
