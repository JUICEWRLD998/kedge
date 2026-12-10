import { eq } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { createOrder } from '@/lib/gateway/orders';
import { buyGuardOk, getCatalogAsset } from '@/lib/credit/catalog';
import { parseUnits } from '@/lib/credit/money';
import { refusals } from '@/lib/credit/refusals';
import { sharedAnchorFor } from '@/lib/price/service';
import { verifyPreparedOrder } from '@/lib/signer/verify';
import { liveBorrowerIdFrom } from '@/lib/session/live';

export const dynamic = 'force-dynamic';

/**
 * POST { symbol, side: 'buy' | 'sell', qty: "5.00" (USD for buy, shares for sell), listingId?: string, bypassGuard?: boolean }
 * Prepares a real Solana DeFi order via True Markets Gateway, verifies the quote & digests, checks Anchored Buy Price Guard (R13),
 * and returns unsigned payloads for the user's non-extractable browser P-256 key to sign locally.
 */
export async function POST(req: Request) {
  const borrowerId = liveBorrowerIdFrom(req);
  if (!borrowerId) return Response.json({ ok: false, message: 'Create or connect a Live Wallet first.' }, { status: 401 });

  const [b] = await db().select().from(schema.borrowers).where(eq(schema.borrowers.id, borrowerId)).limit(1);
  if (!b) return Response.json({ ok: false, message: 'Live wallet not found.' }, { status: 404 });

  let body: any;
  try { body = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }

  const symbol = String(body?.symbol ?? '').trim().toUpperCase();
  const side = body?.side === 'sell' ? 'sell' : body?.side === 'buy' ? 'buy' : null;
  const qty = String(body?.qty ?? '').trim();
  const bypassGuard = Boolean(body?.bypassGuard);
  if (!symbol || !side || !/^\d+(\.\d{1,8})?$/.test(qty) || Number(qty) <= 0) {
    return Response.json({ ok: false, message: 'Provide valid symbol, side (buy/sell), and positive qty.' }, { status: 400 });
  }

  const cat = getCatalogAsset(symbol);
  const assetId = typeof body?.listingId === 'string' && body.listingId ? body.listingId : cat?.listingId;
  if (!assetId) return Response.json({ ok: false, message: `Missing Gateway listing id for ${symbol}.` }, { status: 400 });

  let anchorNano: bigint | undefined;
  if (cat) {
    const av = await sharedAnchorFor(symbol).catch(() => null);
    if (av?.anchor.ok) anchorNano = av.anchor.priceNano;
  }

  try {
    const prepared = await createOrder({ userId: b.tmUserId, assetId, side, qty });
    const v = verifyPreparedOrder({ side, qty }, prepared, side === 'sell' ? anchorNano : undefined);
    if (!v.ok) {
      return Response.json({ ok: false, message: `Order verification failed: ${v.reason}` }, { status: 422 });
    }

    // Anchored Buy Price Guard (R13) on real buys!
    let guardOverBps = 0;
    if (side === 'buy' && anchorNano && prepared.quote?.qty_out) {
      const spend12 = parseUnits(prepared.quote.qty, 12);
      const shares12 = parseUnits(prepared.quote.qty_out, 12);
      if (shares12 > 0n) {
        const effPriceNano = (spend12 * 1_000_000_000n) / shares12;
        const g = buyGuardOk(effPriceNano, anchorNano);
        guardOverBps = Number(g.overBps);
        if (!g.ok && !bypassGuard) {
          const ref = refusals.buyPriceGuard(symbol, g.overBps);
          return Response.json({ ok: false, code: ref.code, message: ref.message, guardOverBps }, { status: 422 });
        }
      }
    }

    return Response.json({
      ok: true,
      orderId: prepared.order_id,
      venue: prepared.venue ?? 'defi',
      quote: prepared.quote,
      payloads: prepared.payloads,
      anchorNano: anchorNano?.toString() ?? null,
      guardOverBps,
    });
  } catch (e: any) {
    return Response.json({
      ok: false,
      message: String(e?.message ?? 'True Markets Gateway refused to prepare this order.'),
    }, { status: 422 });
  }
}
