import { PARAMS } from './params';

/** Simple interest per second, rounded UP in micro-USDC (favours the book). */
export function interestMicro(principalMicro: bigint, seconds: number, aprBps: number = PARAMS.aprBps): bigint {
  if (seconds <= 0) return 0n;
  const num = principalMicro * BigInt(aprBps) * BigInt(Math.floor(seconds));
  const den = 10_000n * PARAMS.secondsPerYear;
  return (num + den - 1n) / den;
}

export const debtMicro = (principal: bigint, seconds: number) => principal + interestMicro(principal, seconds);
