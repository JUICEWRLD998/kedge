import { HL_URL, SOURCES } from '@/lib/price/sources';
import { currentK } from '@/lib/price/service';

export const dynamic = 'force-dynamic';

// The chart behind the SPYX price: Hyperliquid's S&P 500 perp candles, scaled into SPYX dollars by k (the
// Friday-close ratio the anchor uses). It is a picture of the price history, never an input to lending.
const RANGES = {
  '1d': { ms: 86_400_000, interval: '15m' },
  '1w': { ms: 7 * 86_400_000, interval: '1h' },
} as const;
type Range = keyof typeof RANGES;

const TTL_MS = 60_000;
const cache = new Map<Range, { at: number; body: unknown }>();

export async function GET(req: Request) {
  const range = (new URL(req.url).searchParams.get('range') ?? '1d') as Range;
  if (!(range in RANGES)) return Response.json({ ok: false, error: 'range must be 1d or 1w' }, { status: 400 });
  const hit = cache.get(range);
  if (hit && Date.now() - hit.at < TTL_MS) return Response.json(hit.body, { headers: { 'cache-control': 'no-store' } });
  try {
    const { ms, interval } = RANGES[range];
    const res = await fetch(HL_URL, {
      method: 'POST', headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ type: 'candleSnapshot', req: { coin: SOURCES.perp.hlCoin, interval, startTime: Date.now() - ms } }),
    });
    if (!res.ok) throw new Error(`hyperliquid: HTTP ${res.status}`);
    const rows = (await res.json()) as { t: number; c: string }[];
    const k = Number((await currentK()).kE12) / 1e12;
    const points = rows.map(r => ({ t: r.t, p: Number(r.c) * k })).filter(q => Number.isFinite(q.p) && q.p > 0);
    const body = { ok: true, range, points };
    cache.set(range, { at: Date.now(), body });
    return Response.json(body, { headers: { 'cache-control': 'no-store' } });
  } catch (e) {
    return Response.json({ ok: false, error: (e as Error).message }, { status: 502 });
  }
}
