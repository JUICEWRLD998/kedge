import { PARAMS } from './params';

export type AssetTier = 'treasury' | 'index' | 'bluechip' | 'highbeta';

export type AssetRisk = {
  aprBps: number;
  maxLtvOpenBps: number;
  maxLtvClosedBps: number;
  liqLtvBps: number;
  targetLtvBps: number;
};

export type CatalogAsset = {
  symbol: string;
  name: string;
  ticker: string;
  tier: AssetTier;
  tierLabel: string;
  decimals: number;
  listingId: string;
  economicId: string;
  /** Solana SPL mint if verified (for read-only wallet check). */
  solanaMint?: string;
  /** 24/7 perpetual anchor feeds (TM perp + Hyperliquid xyz cross-check). Null means NYSE-open-hours credit only. */
  perp: { symbol: string; assetClass: 'perp'; hlCoin: string } | null;
  /** Additional issuer spot trackers for cross-checking while NYSE is open. */
  issuers: readonly { name: string; symbol: string }[];
  risk: AssetRisk;
};

/**
 * Verified live against True Markets Gateway (/v1/gateway/assets) and Hyperliquid (dex: "xyz") on 2026-12-10.
 * Tier 1-3 assets are credit-eligible under explicit, risk-tiered LTV and liquidation parameters.
 */
export const CATALOG: readonly CatalogAsset[] = [
  {
    symbol: 'SPYX',
    name: 'SPDR S&P 500 ETF',
    ticker: 'SPY',
    tier: 'index',
    tierLabel: 'Tier 2 · Index',
    decimals: 8,
    listingId: '0016331d-4c93-4dcd-87d5-12e0ff36f931',
    economicId: 'cf8c20d5-b1ec-44ed-9891-579320790409',
    solanaMint: 'XsoCS1TfEyfFhfvj8EtZ528L3CaKBDBRqRapnBbDF2W',
    perp: { symbol: 'SP500', assetClass: 'perp', hlCoin: 'xyz:SP500' },
    issuers: [
      { name: 'SPYON', symbol: 'SPYON' },
      { name: 'SPY-robinhood', symbol: 'SPY' },
    ],
    risk: {
      aprBps: PARAMS.aprBps,
      maxLtvOpenBps: PARAMS.maxLtvOpenBps,
      maxLtvClosedBps: PARAMS.maxLtvClosedBps,
      liqLtvBps: PARAMS.liqLtvBps,
      targetLtvBps: PARAMS.targetLtvBps,
    },
  },
  {
    symbol: 'GLDX',
    name: 'SPDR Gold Shares',
    ticker: 'GLD',
    tier: 'index',
    tierLabel: 'Tier 2 · Gold',
    decimals: 8,
    listingId: 'bfea0dc5-504f-4a10-a63b-4e72c43eb7de',
    economicId: '17922db9-1229-46f7-8ad3-a762e1d79243',
    solanaMint: 'Xsv9hRk1z5ystj9MhnA7Lq4vjSsLwzL2nxrwmwtD3re',
    perp: { symbol: 'GOLD', assetClass: 'perp', hlCoin: 'xyz:GOLD' },
    issuers: [],
    risk: {
      aprBps: 900,
      maxLtvOpenBps: 5000,
      maxLtvClosedBps: 3500,
      liqLtvBps: 7000,
      targetLtvBps: 5000,
    },
  },
  {
    symbol: 'NVDAX',
    name: 'NVIDIA Corp',
    ticker: 'NVDA',
    tier: 'bluechip',
    tierLabel: 'Tier 3 · Blue-Chip Tech',
    decimals: 8,
    listingId: '796851ff-07d0-47f1-9f41-ce4336b468a3',
    economicId: 'ff98fe4c-ca30-4d08-b74d-72abbabe99bc',
    solanaMint: 'Xsc9qvGR1efVDFGLrVsmkzv3qi45LTBjeUKSPmx9qEh',
    perp: { symbol: 'NVDA', assetClass: 'perp', hlCoin: 'xyz:NVDA' },
    issuers: [],
    risk: {
      aprBps: 1050,
      maxLtvOpenBps: 4000,
      maxLtvClosedBps: 2500,
      liqLtvBps: 6500,
      targetLtvBps: 4500,
    },
  },
  {
    symbol: 'AAPLX',
    name: 'Apple Inc',
    ticker: 'AAPL',
    tier: 'bluechip',
    tierLabel: 'Tier 3 · Blue-Chip Tech',
    decimals: 8,
    listingId: 'e675876b-3d60-47d4-b425-8e4cbcf362db',
    economicId: 'eb11db35-0d68-4cbf-897f-37f2d1ab87e1',
    solanaMint: 'XsbEhLAtcf6HdfpFZ5xEMdqW8nfAvcsP5bdudRLJzJp',
    perp: { symbol: 'AAPL', assetClass: 'perp', hlCoin: 'xyz:AAPL' },
    issuers: [],
    risk: {
      aprBps: 1050,
      maxLtvOpenBps: 4000,
      maxLtvClosedBps: 2500,
      liqLtvBps: 6500,
      targetLtvBps: 4500,
    },
  },
  {
    symbol: 'MSFTX',
    name: 'Microsoft Corp',
    ticker: 'MSFT',
    tier: 'bluechip',
    tierLabel: 'Tier 3 · Blue-Chip Tech',
    decimals: 8,
    listingId: '87502b7c-fc1a-4e76-aaad-f953b9a9e703',
    economicId: 'd9b2ad54-a5cf-4046-a4e1-3b51327cebfe',
    solanaMint: 'XspzcW1PRtgf6Wj92HCiZdjzKCyFekVD8P5Ueh3dRMX',
    perp: { symbol: 'MSFT', assetClass: 'perp', hlCoin: 'xyz:MSFT' },
    issuers: [],
    risk: {
      aprBps: 1050,
      maxLtvOpenBps: 4000,
      maxLtvClosedBps: 2500,
      liqLtvBps: 6500,
      targetLtvBps: 4500,
    },
  },
  {
    symbol: 'AMZNX',
    name: 'Amazon.com Inc',
    ticker: 'AMZN',
    tier: 'bluechip',
    tierLabel: 'Tier 3 · Blue-Chip Tech',
    decimals: 8,
    listingId: '03ae75f3-eff9-41e2-aa8f-a3fcd59054ba',
    economicId: '51a2b3df-f7d3-41a4-89ca-b731312b8002',
    solanaMint: 'Xs3eBt7uRfJX8QUs4suhyU8p2M6DoUDrJyWBa8LLZsg',
    perp: { symbol: 'AMZN', assetClass: 'perp', hlCoin: 'xyz:AMZN' },
    issuers: [],
    risk: {
      aprBps: 1050,
      maxLtvOpenBps: 4000,
      maxLtvClosedBps: 2500,
      liqLtvBps: 6500,
      targetLtvBps: 4500,
    },
  },
  {
    symbol: 'GOOGLX',
    name: 'Alphabet Inc',
    ticker: 'GOOGL',
    tier: 'bluechip',
    tierLabel: 'Tier 3 · Blue-Chip Tech',
    decimals: 8,
    listingId: '1be149fa-7400-4d48-b654-1f60e3a56323',
    economicId: '92c9ded5-1ecf-4867-b62c-c75430351e7c',
    solanaMint: 'XsCPL9dNWBMvFtTmwcCA5v3xWPSMEBCszbQdiLLq6aN',
    perp: { symbol: 'GOOGL', assetClass: 'perp', hlCoin: 'xyz:GOOGL' },
    issuers: [],
    risk: {
      aprBps: 1050,
      maxLtvOpenBps: 4000,
      maxLtvClosedBps: 2500,
      liqLtvBps: 6500,
      targetLtvBps: 4500,
    },
  },
  {
    symbol: 'METAX',
    name: 'Meta Platforms',
    ticker: 'META',
    tier: 'bluechip',
    tierLabel: 'Tier 3 · Blue-Chip Tech',
    decimals: 8,
    listingId: '45708a45-c0dd-409d-adec-af3f82349509',
    economicId: '777533f7-c0eb-4f5b-9108-9c2345b1c6d4',
    solanaMint: 'Xsa62P5mvPszXL1krVUnU5ar38bBSVcWAB6fmPCo5Zu',
    perp: { symbol: 'META', assetClass: 'perp', hlCoin: 'xyz:META' },
    issuers: [],
    risk: {
      aprBps: 1050,
      maxLtvOpenBps: 4000,
      maxLtvClosedBps: 2500,
      liqLtvBps: 6500,
      targetLtvBps: 4500,
    },
  },
  {
    symbol: 'TSLAX',
    name: 'Tesla Inc',
    ticker: 'TSLA',
    tier: 'highbeta',
    tierLabel: 'Tier 3B · High-Beta',
    decimals: 8,
    listingId: 'f6a7fb6a-db4b-488f-926f-51ca8a3d27e0',
    economicId: '14594d60-1189-46e0-b169-b38ba28e635a',
    solanaMint: 'XsDoVfqeBukxuZHWhdvWHBhgEHjGNst4MLodqsJHzoB',
    perp: { symbol: 'TSLA', assetClass: 'perp', hlCoin: 'xyz:TSLA' },
    issuers: [],
    risk: {
      aprBps: 1150,
      maxLtvOpenBps: 3500,
      maxLtvClosedBps: 2000,
      liqLtvBps: 6000,
      targetLtvBps: 4000,
    },
  },
  {
    symbol: 'COINX',
    name: 'Coinbase Global',
    ticker: 'COIN',
    tier: 'highbeta',
    tierLabel: 'Tier 3B · High-Beta',
    decimals: 8,
    listingId: '6c5e526d-994e-4e95-88cc-9c5e12a1d764',
    economicId: '46e693dc-d445-463b-88f9-0acc5a9a6015',
    solanaMint: 'Xs7ZdzSHLU9ftNJsii5fCeJhoRWSC32SQGzGQtePxNu',
    perp: { symbol: 'COIN', assetClass: 'perp', hlCoin: 'xyz:COIN' },
    issuers: [],
    risk: {
      aprBps: 1200,
      maxLtvOpenBps: 3000,
      maxLtvClosedBps: 2000,
      liqLtvBps: 6000,
      targetLtvBps: 4000,
    },
  },
  {
    symbol: 'PLTRX',
    name: 'Palantir Technologies',
    ticker: 'PLTR',
    tier: 'highbeta',
    tierLabel: 'Tier 3B · High-Beta',
    decimals: 8,
    listingId: '97e114e1-649e-4262-abda-bd795b16f162',
    economicId: '0f8fd5e2-865f-465e-afd6-c35b8e698e90',
    solanaMint: 'XsoBhf2ufR8fTyNSjqfU71DYGaE6Z3SUGAidpzriAA4',
    perp: { symbol: 'PLTR', assetClass: 'perp', hlCoin: 'xyz:PLTR' },
    issuers: [],
    risk: {
      aprBps: 1200,
      maxLtvOpenBps: 3000,
      maxLtvClosedBps: 2000,
      liqLtvBps: 6000,
      targetLtvBps: 4000,
    },
  },
  {
    symbol: 'SGOVX',
    name: 'iShares 0-3M Treasury ETF',
    ticker: 'SGOV',
    tier: 'treasury',
    tierLabel: 'Tier 1 · US Treasury',
    decimals: 8,
    listingId: 'f46b3045-ad8e-4ebb-9587-21a5b836f63b',
    economicId: '1a6fe3c0-8f14-46de-bb29-383c1a7e484e',
    solanaMint: 'XsYD72ntjj7ZwoFDZCDmN2gamTcLpnywqvG7PQN5vCN',
    perp: null,
    issuers: [],
    risk: {
      aprBps: 750,
      maxLtvOpenBps: 7000,
      maxLtvClosedBps: 0, // No 24/7 perp anchor -> open-hours credit only; buy & hold 24/7
      liqLtvBps: 8000,
      targetLtvBps: 6500,
    },
  },
] as const;

export const DEFAULT_SYMBOL = 'SPYX';

const BY_SYMBOL = new Map<string, CatalogAsset>(CATALOG.map(a => [a.symbol.toUpperCase(), a]));

export function getCatalogAsset(symbol: string): CatalogAsset | undefined {
  return BY_SYMBOL.get(symbol.toUpperCase());
}

export function requireCatalogAsset(symbol: string): CatalogAsset {
  const a = getCatalogAsset(symbol);
  if (!a) throw new Error(`Unsupported catalog asset: ${symbol}`);
  return a;
}

export const CREDIT_SYMBOLS = CATALOG.map(a => a.symbol);

/** Buy Price Guard: checks whether a buy quote is overpriced vs the anchored fair price (limit 150 bp by default). */
export function buyGuardOk(quoteNano: bigint, anchorNano: bigint, maxOverBps: number = PARAMS.saleGuardBps): { ok: true; overBps: bigint } | { ok: false; overBps: bigint } {
  if (anchorNano <= 0n || quoteNano <= 0n) return { ok: false, overBps: 10_000n };
  if (quoteNano <= anchorNano) return { ok: true, overBps: 0n };
  const overBps = ((quoteNano - anchorNano) * 10_000n + anchorNano - 1n) / anchorNano;
  return overBps <= BigInt(maxOverBps) ? { ok: true, overBps } : { ok: false, overBps };
}
