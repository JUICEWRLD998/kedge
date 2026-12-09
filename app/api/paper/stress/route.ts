import { runStress } from '@/lib/paper/whatif';
import { accountIdFrom } from '@/lib/session/paper';

export const dynamic = 'force-dynamic';

/** POST { loanId? }: the loan's health and any sale at every fall from 0 to 60%, from today's real anchor. Writes nothing. */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let b: any = {}; try { b = await req.json(); } catch { /* an empty body means the hypothetical loan */ }
  try {
    const r = await runStress({ accountId: id, loanId: typeof b?.loanId === 'string' ? b.loanId : undefined });
    return r.ok ? Response.json(r) : Response.json(r, { status: 422 });
  } catch {
    return Response.json({ ok: false, message: 'The stress test could not run. Try again in a minute.' }, { status: 502 });
  }
}
