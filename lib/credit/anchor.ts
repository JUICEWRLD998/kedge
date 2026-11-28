import { PARAMS } from './params';
import type { MarketState } from './ltv';

export type Issuer = { name: string; priceNano: bigint; ageS: number };
export type AnchorInput = {
  perpNano: bigint;
  perpAgeS: number;
  hlNano: bigint;
  kE12: bigint;
  issuers: Issuer[];
  state: MarketState;
};
export type Anchor =
  | { ok: true; priceNano: bigint; method: 'perp' | 'median'; used: string[]; skipped: { name: string; why: string }[] }
  | { ok: false; code: 'R1' | 'R2'; detail: string };

const median = (xs: bigint[]) => {
  const s = [...xs].sort((a, b) => (a < b ? -1 : a > b ? 1 : 0));
  const m = s.length >> 1;
  return s.length % 2 ? s[m] : (s[m - 1] + s[m]) / 2n;
};

export function computeAnchor(i: AnchorInput): Anchor {
  if (i.perpAgeS > PARAMS.staleSeconds) return { ok: false, code: 'R1', detail: `perp age ${i.perpAgeS}s` };
  const diff = i.perpNano > i.hlNano ? i.perpNano - i.hlNano : i.hlNano - i.perpNano;
  const bp = (diff * 10_000n) / i.hlNano;
  if (bp > BigInt(PARAMS.perpCrossCheckBps)) return { ok: false, code: 'R2', detail: `${bp} bp` };

  const implied = (i.perpNano * i.kE12) / 1_000_000_000_000n;
  const skipped: { name: string; why: string }[] = [];

  if (i.state === 'closed') {
    for (const s of i.issuers) skipped.push({ name: s.name, why: 'market closed' });
    return { ok: true, priceNano: implied, method: 'perp', used: ['perp'], skipped };
  }
  const fresh = i.issuers.filter(s => {
    if (s.ageS <= PARAMS.staleSeconds) return true;
    skipped.push({ name: s.name, why: `stale ${s.ageS}s` });
    return false;
  });
  if (!fresh.length) return { ok: true, priceNano: implied, method: 'perp', used: ['perp'], skipped };
  return {
    ok: true,
    priceNano: median([implied, ...fresh.map(s => s.priceNano)]),
    method: 'median',
    used: ['perp', ...fresh.map(s => s.name)],
    skipped,
  };
}
