import { sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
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
  // Seconds since the 5-minute engine tick last ran (null if it never has). Informational: 200 depends only on pricing.
  let lastTickAgeS: number | null = null;
  try {
    const [t] = await db().select({ at: sql<Date | null>`max(${schema.priceTicks.fetchedAt})` }).from(schema.priceTicks);
    if (t?.at) lastTickAgeS = Math.max(0, Math.round((Date.now() - new Date(t.at).getTime()) / 1000));
  } catch { lastTickAgeS = null; }
  return Response.json(
    { status: ok ? 'ok' : 'pricing_paused', anchor: method, lastTickAgeS, sha: process.env.VERCEL_GIT_COMMIT_SHA?.slice(0, 7) ?? null },
    { status: ok ? 200 : 503, headers: { 'cache-control': 'no-store' } },
  );
}
