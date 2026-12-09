import { loadEvents } from '@/lib/paper/service';
import { toCsv } from '@/lib/app/statement';
import { accountIdFrom } from '@/lib/session/paper';
import type { PaperEvent } from '@/lib/app/types';

export const dynamic = 'force-dynamic';

/** GET: every event of the paper account in the cookie, as a CSV download. Optional ?month=2026-12 limits it to one month. */
export async function GET(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ error: 'No paper account yet.' }, { status: 404 });
  const rows = await loadEvents(id, 5000);
  let events = JSON.parse(JSON.stringify(rows, (_, v) => (typeof v === 'bigint' ? v.toString() : v))) as PaperEvent[];
  const month = new URL(req.url).searchParams.get('month');
  if (month && /^[0-9]{4}-[0-9]{2}$/.test(month)) events = events.filter(e => e.createdAt.startsWith(month));
  return new Response(toCsv(events), {
    headers: { 'content-type': 'text/csv; charset=utf-8', 'content-disposition': `attachment; filename="kedge-${month ?? 'all'}.csv"`, 'cache-control': 'no-store' },
  });
}
