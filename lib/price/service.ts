import { computeAnchor, type Anchor, type Issuer } from '@/lib/credit/anchor';
import { lastClose, marketState } from '@/lib/credit/calendar';
import type { MarketState } from '@/lib/credit/ltv';
import { latestPoint } from './marketdata';
import { hlMid } from './hyperliquid';
import { bootstrapK, issuerScalesAtClose, type K } from './k';
import { SOURCES } from './sources';

export type AnchorView = {
  anchor: Anchor;
  marketState: MarketState;
  at: string;
  k: { kE12: string; atS: number; trackerAgeS: number };
  inputs: { name: string; priceNano: string | null; ageS: number | null; note: string }[];
};

type CloseData = { k: K; scales: Awaited<ReturnType<typeof issuerScalesAtClose>> };
/** One bootstrap per NYSE close. When a new close passes, the key changes and k is re-bootstrapped. A failure is not cached. */
const closeCache = new Map<number, Promise<CloseData>>();
const getClose = (closeS: number): Promise<CloseData> => {
  let p = closeCache.get(closeS);
  if (!p) {
    p = bootstrapK(closeS).then(async k => ({ k, scales: await issuerScalesAtClose(closeS, k.trackerNano, SOURCES.issuers.map(i => i.symbol)) }));
    p.catch(() => closeCache.delete(closeS));
    closeCache.set(closeS, p);
  }
  return p;
};
export const resetKCache = () => closeCache.clear();
/** The ratio at the most recent close, for the price chart (app/api/chart). Same cached value the anchor uses. */
export const currentK = async (now: Date = new Date()) => (await getClose(lastClose(now))).k;

const settle = async <T,>(p: Promise<T>): Promise<{ v: T } | { err: string }> => p.then(v => ({ v }), e => ({ err: String(e?.message ?? e) }));

/** Gather every input, then let the pure anchor function decide. A source that fails is reported, never guessed. */
export async function currentAnchor(now: Date = new Date()): Promise<AnchorView> {
  const state = marketState(now);
  const [perp, hl, close, trk, ...iss] = await Promise.all([
    settle(latestPoint(SOURCES.perp.symbol, SOURCES.perp.assetClass)),
    settle(hlMid()),
    settle(getClose(lastClose(now))),
    settle(latestPoint(SOURCES.tracker.symbol)),
    ...SOURCES.issuers.map(i => settle(latestPoint(i.symbol))),
  ]);
  const inputs: AnchorView['inputs'] = [];
  const note = (name: string, r: { v: { priceNano: bigint; ageS: number } } | { err: string }) =>
    inputs.push('v' in r ? { name, priceNano: r.v.priceNano.toString(), ageS: r.v.ageS, note: 'ok' } : { name, priceNano: null, ageS: null, note: r.err });
  note('perp', perp);
  note(SOURCES.tracker.symbol, trk);
  inputs.push('v' in hl ? { name: 'hyperliquid', priceNano: hl.v.toString(), ageS: 0, note: 'ok' } : { name: 'hyperliquid', priceNano: null, ageS: null, note: hl.err });
  SOURCES.issuers.forEach((s, i) => note(s.name, iss[i]));

  if ('err' in perp || 'err' in hl || 'err' in close) {
    const why = [perp, hl, close].map(r => ('err' in r ? r.err : '')).filter(Boolean).join('; ');
    return { anchor: { ok: false, code: 'R1', detail: `perp age 9999s (${why})` }, marketState: state, at: now.toISOString(), k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs };
  }
  const { k, scales } = close.v;
  // Every other tracker is put into SPYX terms with its own ratio at the last close. One that cannot be scaled is dropped, and the input table says why.
  const toSpyx = (name: string, symbol: string, r: typeof iss[number]): Issuer[] => {
    const sc = scales[symbol];
    if (!('v' in r)) return [];
    if (!sc || 'err' in sc) { const row = inputs.find(x => x.name === name); if (row) row.note = `not used: cannot scale (${sc && 'err' in sc ? sc.err : 'no ratio'})`; return []; }
    return [{ name, priceNano: (r.v.priceNano * sc.scaleE12) / 1_000_000_000_000n, ageS: r.v.ageS }];
  };
  const issuers: Issuer[] = SOURCES.issuers.flatMap((s, i) => toSpyx(s.name, s.symbol, iss[i]));
  const tracker: Issuer | undefined = 'v' in trk ? { name: SOURCES.tracker.symbol, priceNano: trk.v.priceNano, ageS: trk.v.ageS } : undefined;
  const anchor = computeAnchor({ perpNano: perp.v.priceNano, perpAgeS: perp.v.ageS, hlNano: hl.v, kE12: k.kE12, tracker, issuers, state });
  return { anchor, marketState: state, at: now.toISOString(), k: { kE12: k.kE12.toString(), atS: k.atS, trackerAgeS: k.trackerAgeS }, inputs };
}

/**
 * The anchor for pages and previews: one fetch shared by every caller inside a 2 s window, so many visitors
 * (and their 5 s polls) cost True Markets one request, not one each. A failure is shared for the same 2 s, never longer.
 * Lending and selling keep calling currentAnchor() directly.
 */
const SHARE_MS = 2_000;
let shared: { at: number; p: Promise<AnchorView> } | null = null;
export function sharedAnchor(): Promise<AnchorView> {
  const t = Date.now();
  if (!shared || t - shared.at > SHARE_MS) shared = { at: t, p: currentAnchor() };
  return shared.p;
}
