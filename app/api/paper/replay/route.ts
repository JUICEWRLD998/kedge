import { runReplay, loadCandles, weekendsFrom } from '@/lib/paper/whatif';
import { accountIdFrom } from '@/lib/session/paper';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;

/** GET: the real weekends available, newest first, with their end-to-end and lowest move in bp. */
export async function GET() {
  try {
    const cs = await loadCandles();
    return Response.json({ ok: true, weekends: weekendsFrom(cs, Date.now()) });
  } catch {
    return Response.json({ ok: false, message: 'Weekend history is unavailable right now. Try again in a minute.' }, { status: 502 });
  }
}

/** POST { loanId?, weekend: "2026-11-20", multiplier: 1-40, mirror: boolean }: replay a copy of a loan. Writes nothing. */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const mult = Number(b?.multiplier ?? 1);
  if (typeof b?.weekend !== 'string' || !Number.isFinite(mult)) return Response.json({ ok: false, message: 'weekend and multiplier are required.' }, { status: 400 });
  try {
    const r = await runReplay({ accountId: id, loanId: typeof b.loanId === 'string' ? b.loanId : undefined, weekend: b.weekend, multiplier: mult, mirror: !!b.mirror });
    return r.ok ? Response.json(r) : Response.json(r, { status: 422 });
  } catch {
    return Response.json({ ok: false, message: 'The replay could not run. Try again in a minute.' }, { status: 502 });
  }
}
