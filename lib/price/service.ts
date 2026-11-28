import { computeAnchor, type Anchor, type Issuer } from '@/lib/credit/anchor';
import { marketState } from '@/lib/credit/calendar';
import type { MarketState } from '@/lib/credit/ltv';
import { latestPoint } from './marketdata';
import { hlMid } from './hyperliquid';
import { bootstrapK, CLOSE_2026_11_27_S, type K } from './k';
import { SOURCES } from './sources';

export type AnchorView = {
  anchor: Anchor;
  marketState: MarketState;
  at: string;
  k: { kE12: string; atS: number; trackerAgeS: number };
  inputs: { name: string; priceNano: string | null; ageS: number | null; note: string }[];
};

let kCache: K | null = null;
const getK = async () => (kCache ??= await bootstrapK(CLOSE_2026_11_27_S));
export const resetKCache = () => { kCache = null; };
/** The Friday-close ratio, for the price chart (app/api/chart). Same cached value the anchor uses. */
export const currentK = () => getK();

const settle = async <T,>(p: Promise<T>): Promise<{ v: T } | { err: string }> => p.then(v => ({ v }), e => ({ err: String(e?.message ?? e) }));

/** Gather every input, then let the pure anchor function decide. A source that fails is reported, never guessed. */
export async function currentAnchor(now: Date = new Date()): Promise<AnchorView> {
  const state = marketState(now);
  const [perp, hl, k, ...iss] = await Promise.all([
    settle(latestPoint(SOURCES.perp.symbol, SOURCES.perp.assetClass)),
    settle(hlMid()),
    settle(getK()),
    ...SOURCES.issuers.map(i => settle(latestPoint(i.symbol))),
  ]);
  const inputs: AnchorView['inputs'] = [];
  const note = (name: string, r: { v: { priceNano: bigint; ageS: number } } | { err: string }) =>
    inputs.push('v' in r ? { name, priceNano: r.v.priceNano.toString(), ageS: r.v.ageS, note: 'ok' } : { name, priceNano: null, ageS: null, note: r.err });
  note('perp', perp);
  inputs.push('v' in hl ? { name: 'hyperliquid', priceNano: hl.v.toString(), ageS: 0, note: 'ok' } : { name: 'hyperliquid', priceNano: null, ageS: null, note: hl.err });
  SOURCES.issuers.forEach((s, i) => note(s.name, iss[i]));

  if ('err' in perp || 'err' in hl || 'err' in k) {
    const why = [perp, hl, k].map(r => ('err' in r ? r.err : '')).filter(Boolean).join('; ');
    return { anchor: { ok: false, code: 'R1', detail: `perp age 9999s (${why})` }, marketState: state, at: now.toISOString(), k: { kE12: '0', atS: 0, trackerAgeS: 0 }, inputs };
  }
  const issuers: Issuer[] = SOURCES.issuers.flatMap((s, i) => {
    const r = iss[i];
    return 'v' in r ? [{ name: s.name, priceNano: r.v.priceNano, ageS: r.v.ageS }] : [];
  });
  const anchor = computeAnchor({ perpNano: perp.v.priceNano, perpAgeS: perp.v.ageS, hlNano: hl.v, kE12: k.v.kE12, issuers, state });
  return { anchor, marketState: state, at: now.toISOString(), k: { kE12: k.v.kE12.toString(), atS: k.v.atS, trackerAgeS: k.v.trackerAgeS }, inputs };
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
