import { isOperator } from '@/lib/engine/auth';
import { tick } from '@/lib/engine/tick';
import { sweep } from '@/lib/paper/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Run by GitHub Actions every 5 minutes and by the operator. It may sell real shares, so it needs x-kedge-operator. */
export async function POST(req: Request) {
  if (!isOperator(req)) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  const r = await tick();
  // Paper loans get the same sweep, so a paper loan past its sale line sells even when nobody has the app open.
  const paper = await sweep(null).catch(() => null);
  const body = JSON.parse(JSON.stringify({ ...r, paper: paper ? { checked: paper.length, sold: paper.filter(x => x.action === 'sold').length } : null }, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  return Response.json(body);
}
