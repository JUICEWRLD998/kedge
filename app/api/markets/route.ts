import { CATALOG } from '@/lib/credit/catalog';
import { maxLtvBps } from '@/lib/credit/ltv';
import { sharedCatalogAnchors } from '@/lib/price/service';
import { anchorJson } from '@/lib/price/json';
import { listAssets } from '@/lib/gateway/assets';

export const dynamic = 'force-dynamic';

let stockCatalogCache: { at: number; items: { symbol: string; name: string; listingId: string; chain: string; decimals: number }[] } | null = null;

async function allGatewayStocks() {
  const now = Date.now();
  if (stockCatalogCache && now - stockCatalogCache.at < 5 * 60_000) return stockCatalogCache.items;
  try {
    const raw = await listAssets({ assetClass: 'stock' });
    const items = raw
      .filter(a => a.chain === 'solana')
      .map(a => ({ symbol: a.symbol, name: typeof a.name === 'string' && a.name ? a.name : a.symbol, listingId: a.id, chain: a.chain ?? 'solana', decimals: a.decimals ?? 8 }));
    stockCatalogCache = { at: now, items };
    return items;
  } catch {
    return stockCatalogCache?.items ?? [];
  }
}

/**
 * GET /api/markets
 * Returns the curated 3-tier credit-eligible catalog with live anchored prices,
 * plus optional `?q=` search across all Solana stocks in True Markets Gateway (Tier 4 Buy & Hold Only).
 */
export async function GET(req: Request) {
  const url = new URL(req.url);
  const q = (url.searchParams.get('q') ?? '').trim().toUpperCase();
  const anchors = await sharedCatalogAnchors();
  const curatedSymbols = new Set(CATALOG.map(a => a.symbol));

  const curated = CATALOG.map(asset => {
    const av = anchors[asset.symbol];
    const aj = anchorJson(av);
    const spotInput = av.inputs.find(i => i.name === asset.symbol);
    let driftBps: number | null = null;
    if (av.anchor.ok && spotInput?.priceNano) {
      const spot = BigInt(spotInput.priceNano);
      const anc = av.anchor.priceNano;
      if (spot > 0n && anc > 0n) {
        driftBps = Number(((spot - anc) * 10_000n) / anc);
      }
    }
    return {
      symbol: asset.symbol,
      name: asset.name,
      ticker: asset.ticker,
      tier: asset.tier,
      tierLabel: asset.tierLabel,
      listingId: asset.listingId,
      decimals: asset.decimals,
      has247Perp: Boolean(asset.perp),
      perpSymbol: asset.perp?.symbol ?? null,
      risk: asset.risk,
      maxLtvNowBps: maxLtvBps(av.marketState, asset.risk),
      marketState: av.marketState,
      anchor: aj,
      spotPriceNano: spotInput?.priceNano ?? null,
      spotAgeS: spotInput?.ageS ?? null,
      driftBps,
    };
  });

  let buyOnly: { symbol: string; name: string; listingId: string; chain: string; decimals: number }[] = [];
  if (q.length >= 2) {
    const all = await allGatewayStocks();
    buyOnly = all
      .filter(s => !curatedSymbols.has(s.symbol.toUpperCase()) && (s.symbol.toUpperCase().includes(q) || s.name.toUpperCase().includes(q)))
      .slice(0, 24);
  }

  return Response.json({
    at: new Date().toISOString(),
    marketState: curated[0]?.marketState ?? 'closed',
    curated: q ? curated.filter(c => c.symbol.includes(q) || c.ticker.includes(q) || c.name.toUpperCase().includes(q)) : curated,
    buyOnly,
  });
}
