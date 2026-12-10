/**
 * Pure two-sided Earn Pool math.
 * USDC savers supply the liquidity that backs stock-collateralized loans.
 * 85% of borrower interest flows pro-rata to savers; 15% accrues to the protocol reserve.
 */
export const SEED_POOL_MICRO = 250_000_000_000n; // $250,000 protocol seed liquidity in the paper pool
export const SAVER_SHARE_BPS = 8500; // 85% to savers, 15% reserve
export const BASE_BORROW_APR_BPS = 950; // 9.5% baseline when pool is idle

export type PoolMetrics = {
  seedMicro: bigint;
  saverDepositsMicro: bigint;
  totalLiquidityMicro: bigint;
  totalBorrowedMicro: bigint;
  availableMicro: bigint;
  utilizationBps: number;
  weightedBorrowAprBps: number;
  liveSaverApyBps: number;
  targetSaverApyBps: number; // projected at 65% utilization
  totalCollateralMicro: bigint;
  backingRatioBps: number; // e.g., 24000 = 240% overcollateralized
};

export function computePoolMetrics(a: {
  saverDepositsMicro: bigint;
  openLoans: { principalMicro: bigint; aprBps: number; collateralMicro: bigint }[];
  seedMicro?: bigint;
}): PoolMetrics {
  const seed = a.seedMicro ?? SEED_POOL_MICRO;
  const totalLiquidityMicro = seed + a.saverDepositsMicro;
  const totalBorrowedMicro = a.openLoans.reduce((t, l) => t + l.principalMicro, 0n);
  const totalCollateralMicro = a.openLoans.reduce((t, l) => t + l.collateralMicro, 0n);
  const availableMicro = totalLiquidityMicro > totalBorrowedMicro ? totalLiquidityMicro - totalBorrowedMicro : 0n;
  const utilizationBps = totalLiquidityMicro > 0n
    ? Number((totalBorrowedMicro * 10_000n) / totalLiquidityMicro)
    : 0;
  const weightedBorrowAprBps = totalBorrowedMicro > 0n
    ? Number(a.openLoans.reduce((t, l) => t + l.principalMicro * BigInt(l.aprBps), 0n) / totalBorrowedMicro)
    : BASE_BORROW_APR_BPS;
  // Saver APY = utilization * weightedBorrowApr * 85%
  const liveSaverApyBps = Math.floor((utilizationBps * weightedBorrowAprBps * SAVER_SHARE_BPS) / 100_000_000);
  const targetSaverApyBps = Math.floor((6500 * weightedBorrowAprBps * SAVER_SHARE_BPS) / 100_000_000);
  const backingRatioBps = totalBorrowedMicro > 0n
    ? Number((totalCollateralMicro * 10_000n) / totalBorrowedMicro)
    : 0;

  return {
    seedMicro: seed,
    saverDepositsMicro: a.saverDepositsMicro,
    totalLiquidityMicro,
    totalBorrowedMicro,
    availableMicro,
    utilizationBps,
    weightedBorrowAprBps,
    liveSaverApyBps,
    targetSaverApyBps,
    totalCollateralMicro,
    backingRatioBps,
  };
}

export function validateEarnDeposit(cashMicro: bigint, amountMicro: bigint): { ok: true } | { ok: false; message: string } {
  if (amountMicro < 1_000_000n) return { ok: false, message: 'Minimum Earn deposit is $1.00 USDC.' };
  if (amountMicro > cashMicro) return { ok: false, message: 'Not enough USDC in your account for that deposit.' };
  return { ok: true };
}

export function validateEarnWithdraw(depositedMicro: bigint, poolAvailableMicro: bigint, amountMicro: bigint): { ok: true } | { ok: false; message: string } {
  if (amountMicro <= 0n) return { ok: false, message: 'Enter an amount to withdraw.' };
  if (amountMicro > depositedMicro) return { ok: false, message: 'You cannot withdraw more than your Earn deposit.' };
  if (amountMicro > poolAvailableMicro) return { ok: false, message: 'Pool utilization is too high for that withdrawal right now. Wait for a loan repayment or withdraw a smaller amount.' };
  return { ok: true };
}
