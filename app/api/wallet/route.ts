import { createWallet } from '@/lib/wallet/create';

export const dynamic = 'force-dynamic';

/** POST { signerPublicKey } -> a Gateway wallet whose signer is the caller's own browser key. */
export async function POST(req: Request) {
  let body: any = null;
  try { body = await req.json(); } catch { /* handled below */ }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const r = await createWallet({ signerPublicKey: body?.signerPublicKey, ip, salt: process.env.KEDGE_MASTER_SECRET ?? '' });
  if (!r.ok) return Response.json({ error: r.message }, { status: r.status });
  return Response.json({ borrowerId: r.borrowerId, tmUserId: r.tmUserId, solanaAddress: r.solanaAddress, existing: r.existing, liveAllowed: r.liveAllowed });
}
