import { currentAnchor, type AnchorView } from '@/lib/price/service';

export const dynamic = 'force-dynamic';

let cache: { at: number; view: AnchorView } | null = null;
const TTL_MS = 5_000;

/** bigint is not JSON, so prices go out as decimal strings of nano-USD. Cached 5 s so a refresh storm costs one upstream call. */
export async function GET() {
  if (!cache || Date.now() - cache.at > TTL_MS) cache = { at: Date.now(), view: await currentAnchor() };
  const { anchor, ...rest } = cache.view;
  const body = anchor.ok
    ? { ok: true, method: anchor.method, priceNano: anchor.priceNano.toString(), used: anchor.used, skipped: anchor.skipped, ...rest }
    : { ok: false, code: anchor.code, detail: anchor.detail, ...rest };
  return Response.json(body, { headers: { 'cache-control': 'no-store' } });
}
