export const PARAMS = {
  aprBps: 900,
  maxLtvOpenBps: 5000,
  maxLtvClosedBps: 3500,
  liqLtvBps: 7000,
  targetLtvBps: 5000,
  feeBps: 50, // measured 0.5% on SPYX (P0 quotes)
  saleGuardBps: 150, // measured: the sell side sits 70-85 bp under the anchor
  staleSeconds: 120,
  perpCrossCheckBps: 25,
  sourceSpreadBps: 50, // R11: fresh price sources (in SPYX terms) may differ by at most this
  minLoanMicro: 100_000n,
  liveCapMicro: 1_000_000n,
  secondsPerYear: 31_536_000n,
} as const;
