import { sharedAnchor as currentAnchor } from '@/lib/price/service';

export const dynamic = 'force-dynamic';

/** Liveness for uptime monitors: whether Kedge can price SPYX right now. 200 when it can, 503 when lending is paused. */
export async function GET() {
  let ok = false;
  let method: string | null = null;
  try {
    const view = await currentAnchor();
    ok = view.anchor.ok;
    method = view.anchor.ok ? view.anchor.method : null;
  } catch { ok = false; }
  return Response.json(
    { status: ok ? 'ok' : 'pricing_paused', anchor: method, sha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null },
    { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } },
  );
}
