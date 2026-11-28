import { OPERATOR_COOKIE, isOperator, operatorToken } from '@/lib/engine/auth';

export const dynamic = 'force-dynamic';

/** POST with x-kedge-operator: <secret> sets the operator cookie (a hash, httpOnly). DELETE signs out. */
export async function POST(req: Request) {
  const secret = process.env.OPERATOR_SECRET;
  if (!secret || !isOperator(req)) return Response.json({ error: 'Not allowed.' }, { status: 401 });
  const secure = new URL(req.url).protocol === 'https:' ? '; Secure' : '';
  return new Response(JSON.stringify({ ok: true, mode: 'live' }), {
    headers: { 'content-type': 'application/json', 'set-cookie': `${OPERATOR_COOKIE}=${operatorToken(secret)}; Path=/; HttpOnly; SameSite=Strict; Max-Age=604800${secure}` },
  });
}

export async function DELETE() {
  return new Response(JSON.stringify({ ok: true, mode: 'preview' }), {
    headers: { 'content-type': 'application/json', 'set-cookie': `${OPERATOR_COOKIE}=; Path=/; HttpOnly; SameSite=Strict; Max-Age=0` },
  });
}
