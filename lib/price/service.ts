import { computeAnchor, type Anchor, type Issuer } from '@/lib/credit/anchor';
import { lastClose, marketState } from '@/lib/credit/calendar';
import { CATALOG, DEFAULT_SYMBOL, requireCatalogAsset, type CatalogAsset } from '@/lib/credit/catalog';
import { PARAMS } from '@/lib/credit/params';
import type { MarketState } from '@/lib/credit/ltv';
import { latestPoint } from './marketdata';
import { hlMid, resetHlCache } from './hyperliquid';
import { bootstrapK, issuerScalesAtClose, type K } from './k';

export type AnchorView = {
  symbol?: string;
  anchor: Anchor;
  marketState: MarketState;
  at: string;
  k: { kE12: string; atS: number; trackerAgeS: number };
  inputs: { name: string; priceNano: string | null; ageS: number | null; note: string }[];
};

type CloseData = { k: K; scales: Awaited<ReturnType<typeof issuerScalesAtClose>> };
/** One bootstrap per (asset, NYSE close). When a new close passes, the key changes and k is re-bootstrapped. Failures are not cached. */
const closeCache = new Map<string, Promise<CloseData>>();
const getClose = (asset: CatalogAsset, closeS: number): Promise<CloseData> => {
  if (!asset.perp) throw new Error(`${asset.symbol} has no 24/7 perp`);
  const key = `${asset.symbol}:${closeS}`;
  let p = closeCache.get(key);
  if (!p) {
    p = bootstrapK(closeS, asset.symbol, asset.perp.symbol, asset.perp.assetClass).then(async k => ({
      k,
      scales: asset.issuers.length ? await issuerScalesAtClose(closeS, k.trackerNano, asset.issuers.map(i => i.symbol)) : {},
    }));
    p.catch(() => closeCache.delete(key));
    closeCache.set(key, p);
  }
  return p;
};
export const resetKCache = () => { closeCache.clear(); resetHlCache(); };
/** The ratio at the most recent close, for the price chart (app/api/chart). Defaults to SPYX. */
export const currentK = async (now: Date = new Date(), symbol: string = DEFAULT_SYMBOL) =>
  (await getClose(requireCatalogAsset(symbol), lastClose(now))).k;

const settle = async <T,>(p: Promise<T>): Promise<{ v: T } | { err: string }> => p.then(v => ({ v }), e => ({ err: String(e?.message ?? e) }));

/** Gather every input for a catalog asset, then let the pure anchor function decide. A source that fails is reported, never guessed. */
export async function currentAnchorFor(symbol: string, now: Date = new Date(), useSharedHl = false): Promise<AnchorView> {
  const asset = requireCatalogAsset(symbol);
  const state = marketState(now);
  const inputs: AnchorView['inputs'] = [];
  const note = (name: string, r: { v: { priceNano: bigint; ageS: number } } | { err: string }) =>
    inputs.push('v' in r ? { name, priceNano: r.v.priceNano.toString(), ageS: r.v.ageS, note: 'ok' } : { name, priceNano: null, ageS: null, note: r.err });

  // Assets without a 24/7 perp (e.g. SGOVX T-bills): priced from their own spot point.
  if (!asset.perp) {
    const trk = await settle(latestPoint(asset.symbol));
    note(asset.symbol, trk);
    if ('err' in trk) {
      return {
        symbol: asset.symbol,
        anchor: { ok: false, code: 'R1', detail: `spot age 9999s (${trk.err})` },
        marketState: state,
        at: now.toISOString(),
        k: { kE12: '1000000000000', atS: 0, trackerAgeS: 0 },
        inputs,
      };
    }
    if (state === 'open' && trk.v.ageS > PARAMS.staleSeconds) {
      return {
        symbol: asset.symbol,
        anchor: { ok: false, code: 'R1', detail: `spot age ${trk.v.ageS}s` },
        marketState: state,
        at: now.toISOString(),
        k: { kE12: '1000000000000', atS: 0, trackerAgeS: trk.v.ageS },
        inputs,
      };
    }
    return {
      symbol: asset.symbol,
      anchor: { ok: true, priceNano: trk.v.priceNano, method: 'tracker', used: [asset.symbol], skipped: state === 'closed' ? [{ name: 'perp', why: 'no 24/7 perp (buy/hold only while closed)' }] : [] },
      marketState: state,
      at: now.toISOString(),
      k: { kE12: '1000000000000', atS: 0, trackerAgeS: trk.v.ageS },
      inputs,
    };
  }

  const [perp, hl, close, trk, ...iss] = await Promise.all([
    settle(latestPoint(asset.perp.symbol, asset.perp.assetClass)),
    settle(hlMid(fetch, asset.perp.hlCoin, useSharedHl)),
    settle(getClose(asset, lastClose(now))),
    settle(latestPoint(asset.symbol)),
    ...asset.issuers.map(i => settle(latestPoint(i.symbol))),
  ]);
  note('perp', perp);
  note(asset.symbol, trk);
  inputs.push('v' in hl ? { name: 'hyperliquid', priceNano: hl.v.toString(), ageS: 0, note: 'ok' } : { name: 'hyperliquid', priceNano: null, ageS: null, note: hl.err });
  asset.issuers.forEach((s, i) => note(s.name, iss[i]));

  if ('err' in perp || 'err' in hl || 'err' in close) {
    const why = [perp, hl, close].map(r => ('err' in r ? r.err : '')).filter(Boolean).join('; ');
    return { symbol: asset.symbol, anchor: { ok: false, code: 'R1', detail: `perp age 9999s (${why})` }, marketState: state, at: now.toISOString(), k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs };
  }
  const { k, scales } = close.v;
  const toTracker = (name: string, sym: string, r: typeof iss[number]): Issuer[] => {
    const sc = scales[sym];
    if (!('v' in r)) return [];
    if (!sc || 'err' in sc) { const row = inputs.find(x => x.name === name); if (row) row.note = `not used: cannot scale (${sc && 'err' in sc ? sc.err : 'no ratio'})`; return []; }
    return [{ name, priceNano: (r.v.priceNano * sc.scaleE12) / 1_000_000_000_000n, ageS: r.v.ageS }];
  };
  const issuers: Issuer[] = asset.issuers.flatMap((s, i) => toTracker(s.name, s.symbol, iss[i]));
  const tracker: Issuer | undefined = 'v' in trk ? { name: asset.symbol, priceNano: trk.v.priceNano, ageS: trk.v.ageS } : undefined;
  const anchor = computeAnchor({ perpNano: perp.v.priceNano, perpAgeS: perp.v.ageS, hlNano: hl.v, kE12: k.kE12, tracker, issuers, state });
  return { symbol: asset.symbol, anchor, marketState: state, at: now.toISOString(), k: { kE12: k.kE12.toString(), atS: k.atS, trackerAgeS: k.trackerAgeS }, inputs };
}

/** Backwards-compatible default for SPYX. */
export const currentAnchor = (now: Date = new Date()): Promise<AnchorView> => currentAnchorFor(DEFAULT_SYMBOL, now);

const SHARE_MS = 2_000;
const sharedMap = new Map<string, { at: number; p: Promise<AnchorView> }>();

export function sharedAnchorFor(symbol: string): Promise<AnchorView> {
  const key = symbol.toUpperCase();
  const t = Date.now();
  const hit = sharedMap.get(key);
  if (!hit || t - hit.at > SHARE_MS) {
    const p = currentAnchorFor(key, new Date(), true);
    sharedMap.set(key, { at: t, p });
    return p;
  }
  return hit.p;
}

export const sharedAnchor = (): Promise<AnchorView> => sharedAnchorFor(DEFAULT_SYMBOL);

/** Fetch live shared anchors for all curated catalog assets in parallel. */
export async function sharedCatalogAnchors(): Promise<Record<string, AnchorView>> {
  const entries = await Promise.all(CATALOG.map(async a => [a.symbol, await sharedAnchorFor(a.symbol)] as const));
  return Object.fromEntries(entries);
}
