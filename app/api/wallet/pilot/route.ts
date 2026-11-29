import { createPilotWallet } from '@/lib/wallet/pilot';
import { pilotFromRequest, pilotSetCookie } from '@/lib/pilot/session';

export const dynamic = 'force-dynamic';

/** POST { code } -> a Kedge-signed wallet with live loans on, and the pilot cookie that proves it is yours. */
export async function POST(req: Request) {
  let body: any = null;
  try { body = await req.json(); } catch { /* handled below */ }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const r = await createPilotWallet({ code: body?.code, ip, master: process.env.KEDGE_MASTER_SECRET ?? '', existingId: pilotFromRequest(req) });
  if (!r.ok) return Response.json({ error: r.message }, { status: r.status });
  const secure = new URL(req.url).protocol === 'https:';
  return new Response(JSON.stringify({ borrowerId: r.borrowerId, solanaAddress: r.solanaAddress, existing: r.existing }), {
    headers: { 'content-type': 'application/json', 'set-cookie': pilotSetCookie(r.borrowerId, secure) },
  });
}
