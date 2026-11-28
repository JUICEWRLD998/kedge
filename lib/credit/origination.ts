import { PARAMS } from './params';
import { maxBorrowMicro, type MarketState } from './ltv';
import { refusals, type Refusal } from './refusals';
import type { Anchor } from './anchor';

export type OriginationInput = {
  anchor: Anchor;
  state: MarketState;
  valueMicro: bigint;
  principalMicro: bigint;
  /** LIVE loans need the borrower on the allowlist. PREVIEW runs the same checks and stops before any money moves. */
  live: boolean;
  allowlisted: boolean;
  bookAvailableMicro: bigint;
};

/** Checks in the order from the plan: anchor, mode, size, limit, book. The first failure wins. */
export function checkOrigination(i: OriginationInput): { ok: true; maxMicro: bigint } | Refusal {
  if (!i.anchor.ok) {
    const bp = Number(/(\d+) bp/.exec(i.anchor.detail)?.[1] ?? 0);
    const age = Number(/(\d+)s/.exec(i.anchor.detail)?.[1] ?? 0);
    return i.anchor.code === 'R1' ? refusals.anchorStale(age) : refusals.feedsDisagree(bp);
  }
  if (i.live && !i.allowlisted) return refusals.notAllowlisted();
  if (i.principalMicro < PARAMS.minLoanMicro) return refusals.belowMin();
  const max = maxBorrowMicro(i.valueMicro, i.state);
  if (i.principalMicro > max) {
    return i.state === 'closed' ? refusals.overLimitClosed(max, i.principalMicro) : refusals.overLimitOpen(max, i.principalMicro);
  }
  if (i.bookAvailableMicro < i.principalMicro) return refusals.bookShort(i.bookAvailableMicro);
  return { ok: true, maxMicro: max };
}
