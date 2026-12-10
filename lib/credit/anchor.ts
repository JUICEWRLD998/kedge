import { PARAMS } from './params';
import type { MarketState } from './ltv';

/** An issuer or tracker price already scaled to SPYX terms (its own ratio at the last close applied). */
export type Issuer = { name: string; priceNano: bigint; ageS: number };
export type AnchorInput = {
  perpNano: bigint;
  perpAgeS: number;
  hlNano: bigint;
  kE12: bigint;
  /** SPYX's own latest point. Primary input while NYSE is open. */
  tracker?: Issuer;
  /** Other SPY trackers, scaled to SPYX terms. Cross-checks and fallback only. */
  issuers: Issuer[];
  state: MarketState;
};
export type Anchor =
  | { ok: true; priceNano: bigint; method: 'perp' | 'tracker' | 'median'; used: string[]; skipped: { name: string; why: string }[] }
  | { ok: false; code: 'R1' | 'R2' | 'R11'; detail: string };

const median = (xs: bigint[]) => {
  const s = [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2n;
};

const spreadBps = (prices: bigint[]) => {
  const lo = prices.reduce((a, b) => (b < a ? b : a));
  const hi = prices.reduce((a, b) => (b > a ? b : a));
  return lo > 0n ? ((hi - lo) * 10_000n) / lo : 10_000n;
};

export function computeAnchor(i: AnchorInput): Anchor {
  if (i.perpAgeS > PARAMS.staleSeconds) return { ok: false, code: 'R1', detail: `perp age ${i.perpAgeS}s` };
  const diff = i.perpNano > i.hlNano ? i.perpNano - i.hlNano : i.hlNano - i.perpNano;
  const bp = (diff * 10_000n) / i.hlNano;
  if (bp > BigInt(PARAMS.perpCrossCheckBps)) return { ok: false, code: 'R2', detail: `${bp} bp` };

  const implied = (i.perpNano * i.kE12) / 1_000_000_000_000n;
  const skipped: { name: string; why: string }[] = [];
  const all = [...(i.tracker ? [i.tracker] : []), ...i.issuers];

  if (i.state === 'closed') {
    for (const s of all) skipped.push({ name: s.name, why: 'market closed' });
    return { ok: true, priceNano: implied, method: 'perp', used: ['perp'], skipped };
  }
  const fresh = all.filter(s => {
    if (s.ageS <= PARAMS.staleSeconds) return true;
    skipped.push({ name: s.name, why: `stale ${s.ageS}s` });
    return false;
  });

  const tracker = i.tracker && fresh.includes(i.tracker) ? i.tracker : undefined;
  const limitBp = BigInt(PARAMS.sourceSpreadBps);

  // R11: Primary sources (perp-implied and the actual pledged tracker) must always agree.
  if (tracker && spreadBps([implied, tracker.priceNano]) > limitBp) {
    return { ok: false, code: 'R11', detail: `${spreadBps([implied, tracker.priceNano])} bp` };
  }

  // Check spread across all fresh sources; if a single secondary issuer is an outlier while >= 3 sources
  // (including perp-implied + tracker) form a tight agreeing quorum, quarantine the outlier instead of halting.
  let keptFresh = fresh;
  const fullSpread = spreadBps([implied, ...fresh.map(s => s.priceNano)]);
  if (fullSpread > limitBp) {
    if (tracker && fresh.length >= 3) {
      const agreeingSecondary = fresh.filter(s => s !== tracker && spreadBps([implied, tracker.priceNano, s.priceNano]) <= limitBp);
      if (agreeingSecondary.length >= 1) {
        // 3+ independent sources agree tightly (perp-implied + tracker + >=1 secondary) -> quarantine minority outliers
        const keepSet = new Set<Issuer>([tracker, ...agreeingSecondary]);
        for (const s of fresh) {
          if (!keepSet.has(s)) {
            const dev = spreadBps([tracker.priceNano, s.priceNano]);
            skipped.push({ name: s.name, why: `outlier ${dev} bp` });
          }
        }
        keptFresh = fresh.filter(s => keepSet.has(s));
      } else {
        return { ok: false, code: 'R11', detail: `${fullSpread} bp` };
      }
    } else {
      return { ok: false, code: 'R11', detail: `${fullSpread} bp` };
    }
  }

  if (tracker) {
    for (const s of keptFresh) if (s !== tracker) skipped.push({ name: s.name, why: 'cross-check only' });
    return { ok: true, priceNano: tracker.priceNano, method: 'tracker', used: [tracker.name], skipped };
  }
  if (!keptFresh.length) return { ok: true, priceNano: implied, method: 'perp', used: ['perp'], skipped };
  return { ok: true, priceNano: median([implied, ...keptFresh.map(s => s.priceNano)]), method: 'median', used: ['perp', ...keptFresh.map(s => s.name)], skipped };
}
