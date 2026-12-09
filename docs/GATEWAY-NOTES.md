# True Markets Gateway: field notes

What building against the Gateway taught us, with the evidence for each note. Dates are UTC. "Re-run" means the script in `scripts/spike/` reproduces it with an organization key.

## Prices

**1. Market data is keyed on the economic asset id.** `GET /v1/defi/market/prices?asset_id=<SPYX listing id>` returns `404 {"type":"not_found","message":"symbol not found"}`. The same call with the economic id (`cf8c20d5-...`) returns 200. Use `symbol=` (plus `asset_class=perp` for perps) or the economic id, never the listing id. Evidence: [anchor-probe](../evidence/anchor-probe-2026-11-28.md), row 6.

**2. `/prices/history/point` is the only call with a timestamp.** It returns `{symbol, timestamp, price}`, so the age of a price is `now - timestamp`. The candle endpoint returns a close with no timestamp, and on 2026-11-28 its SPYX close disagreed with the point price by 86 bp. Kedge measures staleness only from the point endpoint. Evidence: anchor-probe rows 1 and 4; `lib/price/marketdata.ts`.

**3. On a closed market the SPYX price can be a day old while the perp is seconds old.** On Saturday 2026-11-28 at about 13:09 UTC the SPYX point was 93,951 s old (26.1 h) and the S&P 500 perp point was 2 s old. Among the S&P token prices, SPYX 735.86, Ondo SPYON 740.32 and Robinhood SPY 731.85 spread by 116 bp. Evidence: anchor-probe rows 1, 2 and 5.

**4. `asset_class=perp` on the assets endpoint returns 400.** `GET /v1/gateway/assets?asset_class=perp` returns `400 invalid_argument` ("must be a supported asset class"). `?product_type=perp` returns 139 perps. Evidence: anchor-probe row 7.

**5. The token tracks the ETF and the perp tracks the index.** The two differ by a stable ratio, about 0.1001 on 2026-11-28 (`kE12 = 100072829374`). Kedge snapshots the ratio at the last close and multiplies the live perp by it. Evidence: `lib/price/k.ts`, `/api/anchor` field `k`.

## Orders and fees

**6. A quote needs `TM-On-Behalf-Of`.** An organization token alone returns 401 on `POST /quotes`. Evidence: `evidence/p0/quotes.json`.

**7. The venue fee on SPYX is 0.5%,** measured as fee over notional on a real quote, not the 0.2% first assumed. A $1.40 buy cost $0.007. Evidence: `evidence/p0/quotes.json`, `evidence/p0/t2-detail.json`.

**8. The spread is structural.** A $1.40 buy filled at 737.88 a share and a 0.0019 sell quoted at 730.76, against an anchor near 736. The sell side sits 70 to 85 bp under the anchor, and a $50,000 sell (68 shares) was only 5 bp worse than a small one. A 50 bp sale guard would have refused the real sale, so the guard is 150 bp. Evidence: `evidence/p0/quotes.json`.

**9. Orders have no $5 minimum at creation.** A $1.40 buy completed in 4 s. The recorded sale of $1.385 completed, so the sell minimum is at most $1.38. Evidence: `evidence/p0/t2-create.json`, `evidence/run-2026-11-28.json`.

## Transfers

**10. Transfers have a minimum of about $5, for USDC and for stock tokens.** `POST /transfers` of USDC returns `400 amount_below_minimum` ("transfer amount is below minimum transfer size") at 0.01, 0.1, 0.5, 1, 1.5, 2, 2.5, 3, 3.5, 4 and 4.5. At 5, 10 and 25 the minimum check passes and the call returns `422 insufficient_balance`, so the minimum is between $4.50 and $5.00. Create-only attempts to move 0.00189732, 0.001 and 0.0005 SPYX between Gateway wallets also returned `400 amount_below_minimum`. Nothing was moved in any of these calls. Re-run: `scripts/spike/mintransfer.mjs`, `scripts/spike/spyxcreate.mjs`.

This is the reason pledge, borrow, repay and release are ledger entries in this build.

**11. Transfer completion times are not measured.** No transfer could run at this budget, so Kedge has no data on how long one takes.

**12. Offramps have no $5 minimum at creation.** `POST /ramps` with `direction: "offramp"` returned 201 and a `redirect_url` for Coinbase and PayPal at $0.50 and $0.60. The provider pages were never opened, so provider minimums, KYC and whether funds leave the wallet are untested. Re-run: `scripts/spike/ramp.mjs`.

## Custody and events

**13. `/custody/allocations` needs a DeFi listing that also trades on CeFi.** SPYX has only a DeFi listing, so it cannot serve as a lien through allocations. Kedge holds the lien in its own loan record instead. Evidence: anchor-probe row 9.

**14. There is no event stream for this key.** `GET /v1/events`, `/v1/events/`, `/stream`, `/subscribe`, `/events` and `/v1/gateway/events` all returned 404 with an organization token and `accept: text/event-stream`. Kedge polls order status and writes its own ledger.

## Accounts and signing

**15. Creating a user can return 503, and re-sending the same body is safe.** `lib/gateway/errors.ts` retries up to five times with backoff. If the user already has wallets, the signer sent is not used, so Kedge compares keys on its side.

**16. `@turnkey/api-key-stamper` would not install** (`notarget`), so the signature is built by hand: P-256, SHA-256, low-S, DER, then the JSON wrapper, then base64url without padding (`lib/signer/stamp.ts`).

**17. An organization has a user limit.** On 2026-11-29 `POST /users` returned `organization has reached its user limit; contact support to raise it`. `GET /organizations/{org}/users` listed 5 users at that point, so the limit appears to be 5. It is not documented, and the organization record, `/limits` and `/quotas` are not readable with the API key. Plan for it before offering wallet creation to the public, and ask True Markets to raise it. Kedge does not offer public wallet creation in this build for that reason.

## Platform

**18. Vercel Hobby cron runs once a day.** The risk engine needs to run every few minutes, so GitHub Actions calls `POST /api/engine/tick` every five minutes with an operator header (`.github/workflows/tick.yml`).

## Added 2026-12-09 (Kedge v2)

**19. The UAT sandbox needs its own key.** `POST api.uat.truemarkets.co/v1/auth/api-key/token` with the production key returns `401 invalid api key`, so there is no paper-deposit route for this organization and Kedge keeps its paper ledger itself. Evidence: `evidence/p0-v2-a-uat.json`.

**20. A sell quote needs no funds, but needs `TM-On-Behalf-Of`, and has no quote id.** `POST /v1/gateway/quotes` returns `{qty, price, notional, fee}` for any organization user, and `401` without the header. There is no id, so a paper receipt stores the quote payload and the time it was fetched. Evidence: `evidence/p0-v2-b-quote-sell.json`.

**21. The quote price barely moves with size.** 1 share 721.85, 10 shares 721.45, 68 or more shares 720.61, flat up to 2,000 shares ($1.44M). The quote is not depth-aware, so the 1.5% sale guard (R5) cannot be tripped by a large order; a demonstration of R5 needs a shocked anchor. The sell fee in these quotes is about 0.50% of notional.

**22. Price history depth.** `/prices/history/point` reaches back about 5 weeks (404 before 2026-10-30). Hyperliquid's public `candleSnapshot` for `xyz:SP500` at 1 hour reaches 2026-08-11, 17 weekends. Friday 21:00 to Monday 13:00 UTC moves range from -52 bp to +331 bp (2026-11-20, an up-move). No real weekend in that window comes near the roughly -50% a 35% loan needs to reach the 70% sale line. Evidence: `evidence/p0-v2.md`, `evidence/p0-v2-c-history.json`.

