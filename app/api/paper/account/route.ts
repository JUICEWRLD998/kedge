import { createAccount } from '@/lib/paper/service';
import { buildState } from '@/lib/paper/state';
import { accountIdFrom, setCookieHeader } from '@/lib/session/paper';

export const dynamic = 'force-dynamic';
const ip = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';

/** GET: the paper account in the cookie, with multi-asset holdings, loans, Earn pool, events and live prices. 404 when there is none. */
export async function GET(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ error: 'No paper account yet.' }, { status: 404 });
  const state = await buildState(id);
  return state ? Response.json(state) : Response.json({ error: 'No paper account yet.' }, { status: 404 });
}

/** POST { startUsd: 1000 | 5000 | 25000, mode?: 'balanced' | 'cash' | 'spyx' }: open a paper account and set its cookie. */
export async function POST(req: Request) {
  let b: any; try { b = await req.json(); } catch { b = {}; }
  const mode = b?.mode === 'cash' || b?.mode === 'balanced' || b?.mode === 'spyx' ? b.mode : 'spyx';
  const r = await createAccount({ startUsd: Number(b?.startUsd ?? 5000), ip: ip(req), mode });
  if (!r.ok) return Response.json({ ok: false, code: r.code, message: r.message }, { status: 422 });
  return new Response(JSON.stringify({ ok: true }), { headers: { 'content-type': 'application/json', 'set-cookie': setCookieHeader(req, r.accountId) } });
}
