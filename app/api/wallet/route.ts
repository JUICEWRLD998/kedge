import { sql } from 'drizzle-orm';
import { db, schema } from '@/lib/db';
import { CATALOG } from '@/lib/credit/catalog';
import { sharedCatalogAnchors } from '@/lib/price/service';
import { maxBorrowMicro, maxLtvBps, valueMicro } from '@/lib/credit/ltv';
import { hashIp } from '@/lib/paper/service';
import { catalogBalances, isSolanaAddress } from '@/lib/wallet/solana';

export const dynamic = 'force-dynamic';
export const maxDuration = 30;
const LOOKUPS_PER_IP_PER_DAY = 60;
const ip = (req: Request) => (req.headers.get('x-forwarded-for') ?? '').split(',')[0].trim() || 'unknown';

/**
 * POST { address }: read ALL 12 curated tokenized stock balances (SPYX, NVDAX, AAPLX, GLDX, TSLAX, MSFTX, AMZNX,
 * GOOGLX, METAX, COINX, PLTRX, SGOVX) of any Solana address over public RPC and compute unified borrowing power.
 */
export async function POST(req: Request) {
  let b: any; try { b = await req.json(); } catch { return Response.json({ ok: false, message: 'Send JSON.' }, { status: 400 }); }
  const address = typeof b?.address === 'string' ? b.address.trim() : '';
  if (!isSolanaAddress(address)) return Response.json({ ok: false, message: 'That does not look like a Solana address. Paste the full address, 32 to 44 letters and digits.' }, { status: 400 });
  try {
    const day = new Date().toISOString().slice(0, 10);
    const [row] = await db().insert(schema.previewWallets).values({ ipHash: 'wallet:' + hashIp(ip(req)), day, count: 1 })
      .onConflictDoUpdate({ target: [schema.previewWallets.ipHash, schema.previewWallets.day], set: { count: sql`${schema.previewWallets.count} + 1` } }).returning();
    if (row.count > LOOKUPS_PER_IP_PER_DAY) return Response.json({ ok: false, message: 'That is the limit of wallet lookups for today.' }, { status: 429 });
  } catch { /* limiter must not block read-only lookup */ }

  const [bal, anchors] = await Promise.all([catalogBalances(address), sharedCatalogAnchors()]);
  if (!bal.ok) return Response.json({ ok: false, message: bal.message }, { status: 502 });

  const at = new Date().toISOString();
  const marketState = anchors.SPYX?.marketState ?? 'closed';
  let totalValue = 0n;
  let totalMax = 0n;

  const holdings = CATALOG
    .filter(a => (bal.bySymbol[a.symbol] ?? 0n) > 0n)
    .map(a => {
      const units = bal.bySymbol[a.symbol]!;
      const av = anchors[a.symbol];
      const priceNano = av?.anchor.ok ? av.anchor.priceNano : null;
      const val = priceNano ? valueMicro(units, priceNano, a.decimals) : 0n;
      const limitBps = maxLtvBps(marketState, a.risk);
      const max = priceNano ? maxBorrowMicro(val, marketState, a.risk) : 0n;
      totalValue += val;
      totalMax += max;
      return {
        symbol: a.symbol,
        name: a.name,
        tierLabel: a.tierLabel,
        units: units.toString(),
        decimals: a.decimals,
        priceNano: priceNano?.toString() ?? null,
        paused: !priceNano,
        valueMicro: val.toString(),
        maxMicro: max.toString(),
        maxLtvBps: limitBps,
      };
    });

  // Backwards-compatible SPYX fields alongside the full multi-asset holdings list
  const spyx = holdings.find(h => h.symbol === 'SPYX');
  const spyxAv = anchors.SPYX;
  return Response.json({
    ok: true,
    at,
    marketState,
    holdings,
    totalValueMicro: totalValue.toString(),
    totalMaxMicro: totalMax.toString(),
    units: spyx?.units ?? '0',
    anchorNano: spyxAv?.anchor.ok ? spyxAv.anchor.priceNano.toString() : undefined,
    paused: spyx ? spyx.paused : !spyxAv?.anchor.ok,
    valueMicro: totalValue.toString(),
    maxMicro: totalMax.toString(),
  });
}
