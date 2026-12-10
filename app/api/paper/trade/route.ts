import { tradeAsset, liveQuoteBuy, liveQuoteSell } from '@/lib/paper/service';
import { sharedAnchorFor } from '@/lib/price/service';
import { buyGuardOk, getCatalogAsset } from '@/lib/credit/catalog';
import { parseUsdc, parseUnits } from '@/lib/credit/money';
import { accountIdFrom } from '@/lib/session/paper';
import { DECIMALS } from '@/lib/paper/engine';

export const dynamic = 'force-dynamic';

/** GET /api/paper/trade?symbol=NVDAX&side=buy&amount=500 : Live Gateway quote + Anchored Price Guard check before trading. */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const symbol = (url.searchParams.get('symbol') ?? 'SPYX').toUpperCase();
  const side = url.searchParams.get('side') === 'sell' ? 'sell' : 'buy';
  const asset = getCatalogAsset(symbol);
  const listingId = url.searchParams.get('listingId') ?? asset?.listingId;
  const dec = asset?.decimals ?? DECIMALS;

  const av = asset ? await sharedAnchorFor(symbol) : null;
  const anchorNano = av?.anchor.ok ? av.anchor.priceNano : 0n;

  try {
    if (side === 'buy') {
      const amountMicro = parseUsdc(url.searchParams.get('amount') ?? '100');
      const q = await liveQuoteBuy(amountMicro, anchorNano > 0n ? anchorNano : 100_000_000_000n, symbol, listingId);
      const guard = anchorNano > 0n ? buyGuardOk(q.priceNano, anchorNano) : { ok: true, overBps: 0n };
      const net = amountMicro > q.feeMicro ? amountMicro - q.feeMicro : 0n;
      const estShares = q.priceNano > 0n ? (net * 10n ** BigInt(dec + 3)) / q.priceNano : 0n;
      return Response.json({
        ok: true, symbol, side, source: q.source,
        quotePriceNano: q.priceNano.toString(),
        anchorPriceNano: anchorNano > 0n ? anchorNano.toString() : null,
        feeMicro: q.feeMicro.toString(),
        estSharesUnits: estShares.toString(),
        guardOk: guard.ok,
        guardOverBps: Number(guard.overBps),
      });
    } else {
      const sharesUnits = parseUnits(url.searchParams.get('shares') ?? '1', dec);
      const q = await liveQuoteSell(sharesUnits, anchorNano > 0n ? anchorNano : 100_000_000_000n, new Date(), symbol);
      const gross = (sharesUnits * q.priceNano) / 10n ** BigInt(dec + 3);
      const proceeds = gross > q.feeMicro ? gross - q.feeMicro : 0n;
      return Response.json({
        ok: true, symbol, side, source: q.source,
        quotePriceNano: q.priceNano.toString(),
        anchorPriceNano: anchorNano > 0n ? anchorNano.toString() : null,
        feeMicro: q.feeMicro.toString(),
        estProceedsMicro: proceeds.toString(),
        guardOk: true,
        guardOverBps: 0,
      });
    }
  } catch (e: any) {
    return Response.json({ ok: false, message: String(e?.message ?? 'Could not quote order.') }, { status: 400 });
  }
}

/** POST { symbol, side: 'buy' | 'sell', amount?: "500.00", shares?: "1.5", listingId?: string, bypassGuard?: boolean } */
export async function POST(req: Request) {
  const id = accountIdFrom(req);
  if (!id) return Response.json({ ok: false, message: 'Open a paper account first.' }, { status: 401 });
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const symbol = String(b?.symbol ?? '').trim().toUpperCase();
  const side = b?.side === 'sell' ? 'sell' : b?.side === 'buy' ? 'buy' : null;
  if (!symbol || !side) return Response.json({ ok: false, message: 'Provide symbol and side (buy or sell).' }, { status: 400 });
  const dec = getCatalogAsset(symbol)?.decimals ?? DECIMALS;
  let amountMicro: bigint | undefined;
  let sharesUnits: bigint | undefined;
  try {
    amountMicro = side === 'buy' ? parseUsdc(String(b?.amount ?? '0')) : undefined;
    sharesUnits = side === 'sell' ? parseUnits(String(b?.shares ?? '0'), dec) : undefined;
  } catch {
    return Response.json({ ok: false, message: 'Amount or shares must be a plain decimal number.' }, { status: 400 });
  }
  const r = await tradeAsset({
    accountId: id, symbol, side, amountMicro, sharesUnits,
    listingId: typeof b?.listingId === 'string' ? b.listingId : undefined,
    bypassGuard: Boolean(b?.bypassGuard),
  });
  return r.ok ? Response.json(r) : Response.json({ ok: false, code: r.code, message: r.message }, { status: 422 });
}
