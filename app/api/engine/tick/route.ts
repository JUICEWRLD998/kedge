import { isOperator } from '@/lib/engine/auth';
import { tick } from '@/lib/engine/tick';
import { sweep } from '@/lib/paper/service';

export const dynamic = 'force-dynamic';
export const maxDuration = 60;

/** Run by GitHub Actions every 5 minutes and by the operator. It may sell real shares, so it needs x-kedge-operator. */
export async function POST(req: Request) {
  if (!isOperator(req)) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  const r = await tick();
  const body = JSON.parse(JSON.stringify(r, (_, v) => (typeof v === 'bigint' ? v.toString() : v)));
  return Response.json(body);
}
