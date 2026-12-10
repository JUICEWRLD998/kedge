import { PARAMS } from './params';
import type { AssetRisk } from './catalog';

export type MarketState = 'open' | 'closed';

/** Value in micro-USDC. Shares in base units, anchor in nano-USD per whole share. Rounds down. */
export function valueMicro(sharesUnits: bigint, anchorNano: bigint, decimals: number): bigint {
  return (sharesUnits * anchorNano) / 10n ** BigInt(decimals + 3);
}

export const maxLtvBps = (s: MarketState, risk?: Pick<AssetRisk, 'maxLtvOpenBps' | 'maxLtvClosedBps'>) =>
  s === 'closed' ? (risk?.maxLtvClosedBps ?? PARAMS.maxLtvClosedBps) : (risk?.maxLtvOpenBps ?? PARAMS.maxLtvOpenBps);

export const maxBorrowMicro = (value: bigint, s: MarketState, risk?: Pick<AssetRisk, 'maxLtvOpenBps' | 'maxLtvClosedBps'>) =>
  (value * BigInt(maxLtvBps(s, risk))) / 10_000n;

/** LTV in bps, rounded up. A zero value is fully underwater, so report a huge number. */
export function ltvBps(debt: bigint, value: bigint): bigint {
  if (value <= 0n) return 1_000_000n;
  return (debt * 10_000n + value - 1n) / value;
}

export type Health = 'healthy' | 'watch' | 'liquidatable';

export function health(ltv: bigint, s: MarketState, liqBps: number = PARAMS.liqLtvBps, risk?: Pick<AssetRisk, 'maxLtvOpenBps' | 'maxLtvClosedBps'>): Health {
  if (ltv >= BigInt(liqBps)) return 'liquidatable';
  if (ltv >= BigInt(maxLtvBps(s, risk))) return 'watch';
  return 'healthy';
}
