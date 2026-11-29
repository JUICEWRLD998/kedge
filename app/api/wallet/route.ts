import { createWallet } from '@/lib/wallet/create';
import { walletView } from '@/lib/wallet/view';

export const dynamic = 'force-dynamic';

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** GET ?id=<borrowerId> -> the wallet's address and its SPYX and USDC balances. The id is a random uuid only the wallet's own browser holds. */
export async function GET(req: Request) {
  const id = new URL(req.url).searchParams.get('id') ?? '';
  if (!UUID.test(id)) return Response.json({ error: 'Send the wallet id.' }, { status: 400 });
  const w = await walletView(id);
  if (!w.ok) return Response.json({ error: w.message }, { status: w.status });
  return Response.json(w.wallet, { headers: { 'cache-control': 'no-store' } });
}

/** POST { signerPublicKey } -> a Gateway wallet whose signer is the caller's own browser key. */
export async function POST(req: Request) {
  let body: any = null;
  try { body = await req.json(); } catch { /* handled below */ }
  const ip = req.headers.get('x-forwarded-for')?.split(',')[0].trim() || 'unknown';
  const r = await createWallet({ signerPublicKey: body?.signerPublicKey, ip, salt: process.env.KEDGE_MASTER_SECRET ?? '' });
  if (!r.ok) return Response.json({ error: r.message }, { status: r.status });
  return Response.json({ borrowerId: r.borrowerId, tmUserId: r.tmUserId, solanaAddress: r.solanaAddress, existing: r.existing, liveAllowed: r.liveAllowed });
}
