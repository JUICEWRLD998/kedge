# Anchor probe, 2026-11-28 13:03-13:10 UTC (Saturday, NYSE closed)

These are public endpoints, so no key was used. Raw responses are trimmed to the fields that were used. They are cited as E35 in CATALOGUE.md.

| # | Call | Result |
|---|---|---|
| 1 | `GET /v1/defi/market/prices/history/point?symbol=SPYX&timestamp=1795871359` | `{"asset_id":"cf8c20d5-...","symbol":"SPYX","timestamp":1795777408,"price":"729.595973480693"}`, which is **93,951 s old (26.1 h)** |
| 2 | `GET /v1/defi/market/prices/history/point?symbol=SP500&asset_class=perp&timestamp=1795871359` | `{"asset_id":"82362c07-...","symbol":"SP500","timestamp":1795871357,"price":"7288.75"}`, which is **2 s old** |
| 3 | `POST https://api.hyperliquid.xyz/info {"type":"allMids","dex":"xyz"}` (13:04:46 UTC) | `xyz:SP500=7290.25`, `xyz:NVDA=147.385`, `xyz:XYZ100=26630.5` |
| 4 | `GET /v1/defi/market/prices?symbol=SPYX` | 1h candle close `735.862`. This disagrees with row 1 by 86 bp, and the candles carry no timestamp |
| 5 | `/prices?symbol=` for each SPY tracker | SPYX 735.86, SPYON 740.32, SPY (Robinhood chain) 731.85: a **116 bp** spread on a closed market. VOOX 660.61 tracks VOO, not SPY |
| 6 | `/prices?asset_id=0016331d-...` (the SPYX **listing** id) | `404 {"type":"not_found","message":"symbol not found"}`. The same call with the **economic** id `cf8c20d5-...` returns 200. Market data is keyed on `economic_asset_id` |
| 7 | `GET /v1/gateway/assets?asset_class=perp` | `400 invalid_argument` ("must be a supported asset class"). `?product_type=perp` returns 139 perps |
| 8 | Perps in the Gateway catalog | SP500 `64f804d6-adf1-4221-9d6b-6a372a39a542`, NVDA `6c49da79-16b7-40c8-b7e3-413e83941fd1` (both `hypercore-perp`) |
| 9 | Listings sharing SPYX's economic asset | only `SPYX solana defi xstocks`, with no CeFi listing. `/custody/allocations` requires "a DeFi listing that also trades on CeFi", so it cannot serve as a lien on SPYX |

What follows from these results:
- Off-hours, the only fresh S&P price is the perp. On a closed market the issuer prices are stale (26 h) and disagree with each other (116 bp).
- The token tracks the ETF and the perp tracks the index, so the anchor needs a ratio `k = SPY-token / SP500-perp` (about 0.1010 today), snapshotted at the last close.
- Only `/prices/history/point` returns a timestamp, so staleness is measured from it.
