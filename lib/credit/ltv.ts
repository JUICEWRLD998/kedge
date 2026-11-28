import { PARAMS } from './params';

export type MarketState = 'open' | 'closed';

/** Value in micro-USDC. Shares in base units, anchor in nano-USD per whole share. Rounds down. */
export function valueMicro(sharesUnits: bigint, anchorNano: bigint, decimals: number): bigint {
  return (sharesUnits * anchorNano) / 10n ** BigInt(decimals + 3);
}

export const maxLtvBps = (s: MarketState) => (s === 'closed' ? PARAMS.maxLtvClosedBps : PARAMS.maxLtvOpenBps);
export const maxBorrowMicro = (value: bigint, s: MarketState) => (value * BigInt(maxLtvBps(s))) / 10_000n;

/** LTV in bps, rounded up. A zero value is fully underwater, so report a huge number. */
export function ltvBps(debt: bigint, value: bigint): bigint {
  if (value <= 0n) return 1_000_000n;
  return (debt * 10_000n + value - 1n) / value;
}

export type Health = 'healthy' | 'watch' | 'liquidatable';

export function health(ltv: bigint, s: MarketState, liqBps: number = PARAMS.liqLtvBps): Health {
  if (ltv >= BigInt(liqBps)) return 'liquidatable';
  if (ltv >= BigInt(maxLtvBps(s))) return 'watch';
  return 'healthy';
}
