import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { executeOrder, getOrderDetail, getOrderStatus } from '@/lib/gateway/orders';
import { liveBorrowerIdFrom } from '@/lib/session/live';

export const dynamic = 'force-dynamic';

const sleep = (ms: number) => new Promise(r => setTimeout(r, ms));

/**
 * POST { orderId: string, signatures: string[] }
 * Submits the user's browser-signed Turnkey stamps to True Markets Gateway, polls settlement briefly,
 * and returns the real Solana transaction hash & Solscan explorer link.
 */
export async function POST(req: Request) {
  const borrowerId = liveBorrowerIdFrom(req);
  if (!borrowerId) return Response.json({ ok: false, message: 'Create or connect a Live Wallet first.' }, { status: 401 });

  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, borrowerId)).limit(1);
  if (!b) return Response.json({ ok: false, message: 'Live wallet not found.' }, { status: 404 });

  let body: any;
  try { body = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }

  const orderId = String(body?.orderId ?? '').trim();
  const signatures: string[] = Array.isArray(body?.signatures) ? body.signatures.map(String) : [];
  if (!orderId || !signatures.length) {
    return Response.json({ ok: false, message: 'orderId and non-empty signatures[] are required.' }, { status: 400 });
  }

  try {
    const exec = await executeOrder({ userId: b.tmUserId, orderId, signatures });
    let status = exec.status;

    // Poll briefly for Solana settlement (real fills settle in ~3-6s per GATEWAY-NOTES.md #9)
    for (let i = 0; i < 8 && (status === 'pending' || status === 'initialized' || status === 'active'); i++) {
      await sleep(1200);
      try {
        const s = await getOrderStatus({ userId: b.tmUserId, orderId });
        status = s.status;
      } catch { break; }
    }

    let detail: Awaited<ReturnType<typeof getOrderDetail>> | null = null;
    try {
      detail = await getOrderDetail({ userId: b.tmUserId, orderId });
    } catch { /* return status even if detail isn't ready yet */ }

    const txHash = detail?.tx_hash ?? null;
    const explorerUrl = detail?.explorer_url ?? (txHash ? `https://solscan.io/tx/${txHash}` : null);

    return Response.json({
      ok: status !== 'failed' && status !== 'canceled',
      orderId,
      status,
      txHash,
      explorerUrl,
      executedVwap: detail?.executed_vwap ?? null,
      fee: detail?.fee ?? null,
    });
  } catch (e: any) {
    return Response.json({
      ok: false,
      message: String(e?.message ?? 'Could not execute signed order on True Markets Gateway.'),
    }, { status: 422 });
  }
}
