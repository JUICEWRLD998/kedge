// The JSON shape of GET /api/paper/account (lib/paper/state.ts). Money is micro-USD as a decimal string; shares are 1e-8 units.
export type Health = 'healthy' | 'watch' | 'liquidatable';
export type PaperLoan = {
  id: string; status: 'open' | 'liquidating' | 'closed' | 'liquidated';
  sharesUnits: string; principalMicro: string; interestMicro: string; debtMicro: string; valueMicro: string;
  ltvBps: number; health: Health; maxLtvBps: number; liqThresholdBps: number; maxBorrowMicro: string; saleLineNano: string | null;
  openedAt: string; closedAt: string | null; aprBps: number; targetLtvBps: number;
};
export type PaperEvent = {
  id: string; loanId: string | null; kind: 'account_open' | 'borrow' | 'repay' | 'add_collateral' | 'sale' | 'release' | 'refused';
  amountMicro: string | null; sharesUnits: string | null; anchorNano: string | null; detail: Record<string, any> | null; createdAt: string;
};
export type AnchorInput = { name: string; priceNano: string | null; ageS: number | null; note: string };
export type AnchorJson = {
  ok: boolean; method?: 'perp' | 'tracker' | 'median'; priceNano?: string; used?: string[]; skipped?: { name: string; why: string }[];
  code?: string; detail?: string; marketState: 'open' | 'closed'; at: string; k: { kE12: string; atS: number; trackerAgeS: number }; inputs: AnchorInput[];
};
export type PaperState = {
  account: { id: string; sharesUnits: string; cashMicro: string; pledgedUnits: string; startUsd: number };
  anchor: AnchorJson; pricingPaused: boolean;
  limits: { maxOpenLoans: number; aprBps: number; maxLtvOpenBps: number; maxLtvClosedBps: number; liqLtvBps: number; minLoanMicro: string };
  loans: PaperLoan[]; events: PaperEvent[];
};
export type ApiResult = { ok: true; [k: string]: unknown } | { ok: false; code?: string; message: string };

// /api/paper/stress and /api/paper/replay (lib/paper/whatif.ts). Nothing here is saved.
export type StressPoint = {
  dropBps: number; anchorNano: string; ltvBefore: number; healthBefore: Health; sells: boolean; sellShares: string; closed: boolean;
  ltvAfter: number; sharesAfter: string; surplusMicro: string; shortfallMicro: string;
};
export type StressResult = {
  ok: true; hypothetical: boolean; startAnchorNano: string; saleAtDropBps: number | null; points: StressPoint[];
  loan: { principalMicro: string; sharesUnits: string; debtMicro: string; ltvBps: number; liqThresholdBps: number; saleLineNano: string | null };
};
export type Weekend = { id: string; startMs: number; endMs: number; endBp: number; lowBp: number };
export type ReplayFrame = {
  t: number; anchorNano: string; moveBp: number; ltvBps: number; health: Health; debtMicro: string; valueMicro: string; sharesUnits: string;
  sale?: { sellShares: string; paidToDebtMicro: string; surplusMicro: string; shortfallMicro: string; priceNano: string; source: 'gateway-quote' | 'estimated'; raw: { price?: string; fee?: string; qty?: string } | null; closed: boolean };
};
export type ReplayResult = {
  ok: true; weekend: Weekend; multiplier: number; mirror: boolean; hypothetical: boolean; startAnchorNano: string;
  loan: { principalMicro: string; sharesUnits: string; liqThresholdBps: number; targetLtvBps: number };
  frames: ReplayFrame[]; sold: boolean;
  quote: { source: string; discountBp: string; livePriceNano: string; quotedAt: string } | null;
  end: { sharesUnits: string; status: string; cashGainMicro: string };
};
