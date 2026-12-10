import { PARAMS } from './params';
import type { AssetRisk } from './catalog';
import { maxBorrowMicro, maxLtvBps, type MarketState } from './ltv';
import { anchorRefusal, refusals, type Refusal } from './refusals';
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
  /** Optional per-asset risk parameters. Defaults to PARAMS (SPYX). */
  risk?: Pick<AssetRisk, 'maxLtvOpenBps' | 'maxLtvClosedBps'>;
  /** When true, short liquidity returns R12 (Earn Pool) instead of R8 (house book). */
  poolBacked?: boolean;
};

/** Checks in the order from the plan: anchor, mode, size, limit, book/pool. The first failure wins. */
export function checkOrigination(i: OriginationInput): { ok: true; maxMicro: bigint } | Refusal {
  if (!i.anchor.ok) {
    return anchorRefusal(i.anchor);
  }
  if (i.live && !i.allowlisted) return refusals.notAllowlisted();
  if (i.principalMicro < PARAMS.minLoanMicro) return refusals.belowMin();
  const limitBps = maxLtvBps(i.state, i.risk);
  const max = maxBorrowMicro(i.valueMicro, i.state, i.risk);
  if (i.principalMicro > max) {
    return i.state === 'closed' ? refusals.overLimitClosed(max, i.principalMicro, limitBps) : refusals.overLimitOpen(max, i.principalMicro, limitBps);
  }
  if (i.bookAvailableMicro < i.principalMicro) {
    return i.poolBacked ? refusals.poolShort(i.bookAvailableMicro) : refusals.bookShort(i.bookAvailableMicro);
  }
  return { ok: true, maxMicro: max };
}
