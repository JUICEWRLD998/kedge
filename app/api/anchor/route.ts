import { currentAnchor, type AnchorView } from '@/lib/price/service';
import { anchorJson } from '@/lib/price/json';

export const dynamic = 'force-dynamic';

let cache: { at: number; view: AnchorView } | null = null;
const TTL_MS = 5_000;

/** bigint is not JSON, so prices go out as decimal strings of nano-USD. Cached 5 s so a refresh storm costs one upstream call. */
export async function GET() {
  if (!cache || Date.now() - cache.at > TTL_MS) cache = { at: Date.now(), view: await currentAnchor() };
  return Response.json(anchorJson(cache.view), { headers: { 'cache-control': 'no-store' } });
}
