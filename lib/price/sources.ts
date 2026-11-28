/** Market data is keyed on symbol (+ asset class for perps); listing ids return 404 there. Ids copied from evidence/p0 and the 2026-11-28 anchor probe. */
export const MARKET_BASE = process.env.TM_MARKET_BASE ?? 'https://api.truemarkets.co/v1/defi/market';
export const HL_URL = 'https://api.hyperliquid.xyz/info';

export const SOURCES = {
  tracker: { symbol: 'SPYX', decimals: 8, listingId: '0016331d-4c93-4dcd-87d5-12e0ff36f931', economicId: 'cf8c20d5-b1ec-44ed-9891-579320790409' },
  issuers: [
    { name: 'SPYON', symbol: 'SPYON' },
    { name: 'SPY-robinhood', symbol: 'SPY' },
  ],
  perp: { symbol: 'SP500', assetClass: 'perp', hlCoin: 'xyz:SP500' },
} as const;
