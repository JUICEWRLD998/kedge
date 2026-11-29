# Kedge

**Kedge lends dollars against the tokenized S&P 500 shares in your True Markets wallet, without selling them, and prices the loan from the live S&P 500 perpetual when the stock market is closed.**

Built for the True Markets "Call for Builders: Build the Next Fintech App" (DevSpot #91), on the True Markets Gateway API.

## What is real and what is not

Read this first. Everything below it is held to it.

| | Status |
|---|---|
| The anchor price, limits, interest, health and every refusal | **Live**, on mainnet price data |
| The sale at the sale line | **Live.** A real True Markets order, signed and settled on Solana ([transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN)) |
| Pledge, borrow, repay, release | **Ledger entries.** Gateway transfers have a minimum of about $5, and this build was funded with $2. No cash is sent to the borrower. |
| Lending to the public | **Not live.** Live loans run on the builder's wallet and on invited pilot wallets, capped at $1.00 a loan. Everyone else gets a preview with live prices. |
| A licence to lend | **Not live.** A launch needs digital-lender registration where it lends. |

Every claim in this file is mapped to the command or file that proves it in [CLAIMS.md](CLAIMS.md), including the ones that are not proven.

## The problem

A person holds $1,900 of tokenized S&P 500 shares (SPYX) in a True Markets wallet and needs cash this weekend. Selling means giving up the position, paying the spread and, for many people, a tax event. Borrowing against the shares is the obvious alternative, and it does not exist for a Gateway wallet: Kamino accepts tokenized stocks as collateral, but the Gateway docs say True Markets approves only the transactions it built for an order or transfer you placed, so a Gateway wallet cannot reach it.

Pricing is the reason this is hard, and it is hardest on a weekend. On Saturday 28 November, with NYSE closed, the last SPYX pool price was **26.1 hours old** while the S&P 500 perpetual on True Markets was **2 seconds old**. The three S&P token prices disagreed with each other by **116 basis points**. A lender that trusts the pool price lends against a number that is a day stale. Raw probe results: [evidence/anchor-probe-2026-11-28.md](evidence/anchor-probe-2026-11-28.md).

## What Kedge does

| Before | After |
|---|---|
| Sell the shares to get cash | Keep the shares, borrow up to 35% of their value over a weekend (50% when NYSE is open) |
| A lender prices from a pool trade that is a day old | The price is the live S&P 500 perp, scaled by a ratio measured at the last close |
| A thin weekend pool can turn a loan into a fire sale | A sale is refused if the venue price is more than 1.5% under the anchor |

How it works, in five lines:

1. **Anchor.** Kedge computes one SPYX price. When NYSE is closed it is the True Markets perp times a ratio `k` (the SPYX-to-index ratio at Friday's close, about 0.1001). When NYSE is open it is the median of the perp-implied price and fresh issuer prices. It refuses to price if the perp is older than 120 seconds or if True Markets and Hyperliquid disagree by more than 25 bp.
2. **Limit.** You can borrow up to 35% of your shares' value while NYSE is closed, 50% while it is open.
3. **Lien.** Your pledged shares stay in your wallet. Kedge refuses to move or sell them.
4. **Interest.** 9% APR, simple, by the second, rounded up to the next millionth of a dollar.
5. **Sale line.** If debt reaches 70% of value, Kedge sells just enough shares to return the loan to 50%, repays the book, and returns the rest to you. It checks the price against the anchor first and tries again a minute later if the pool is thin.

## Try it in 60 seconds

Open the live app (the link is in this repository's About box).

1. **Borrow** opens on a computed loan: the live price, a chart, your limit, interest, daily cost and the price at which Kedge would sell. Change the dollar value of your holding and everything updates.
2. Press **Borrow**. In preview, nothing is lent and the screen says so.
3. **How it works** (`/rules`) prints every constant from the code and every refusal word for word, plus the price inputs in use right now with their ages.
4. **Recorded run** (`/run/run-2026-11-28`) is the mainnet run below, read-only. It renders with True Markets unreachable.
5. `GET /api/health` returns 200 when SPYX can be priced and 503 when lending is paused.
6. **Create your wallet** makes a real True Markets wallet from a key generated in your browser. New wallets depend on a per-organization user limit at True Markets, see [What breaks first](#what-breaks-first).

To check the code instead: `npm install && npm test`. It runs 110 tests, including the ones named after the claims above.

## How Kedge uses True Markets

| Gateway call | What Kedge uses it for | Source |
|---|---|---|
| `POST /v1/auth/api-key/token` | Mint the organization token (cached, re-minted after 50 min or on a 401) | `lib/gateway/auth.ts:35` |
| `POST /v1/account/organizations/{org}/users` | Create a borrower wallet from a device key, or a Kedge-signed pilot wallet | `lib/gateway/users.ts:13` |
| `GET /v1/account/organizations/{org}/users/{id}` | Read a wallet's addresses | `lib/gateway/users.ts:20` |
| `GET /v1/gateway/balances` | Holdings, the collateral check, the no-leverage rule | `lib/gateway/balances.ts:6` |
| `POST /v1/gateway/quotes` | The executable price used by the sale guard | `lib/gateway/quotes.ts:8` |
| `POST /v1/gateway/orders` | Create the buy and the liquidation sale | `lib/gateway/orders.ts:9` |
| `POST /v1/gateway/orders/{id}/execute` | Submit an order after the signature | `lib/gateway/orders.ts:18` |
| `GET /v1/gateway/orders/{id}/status` and `/orders/{id}` | Poll to completion, read the fill and the transaction hash | `lib/gateway/orders.ts:25`, `:30` |
| Market data `/prices/history/point` | The perp price and its age, the only timestamped price | `lib/price/marketdata.ts:15` |

Every request on behalf of a wallet carries `TM-On-Behalf-Of`. Every response is parsed with zod, so a shape change fails loudly and no field is guessed. The sale is signed with Turnkey's API-key stamp, written by hand because `@turnkey/api-key-stamper` would not install (`lib/signer/stamp.ts`). Before any signature, `lib/signer/verify.ts` checks that the order is waiting for a signature, that the quote has no issues, that the quantity equals what Kedge asked for, that each payload matches its digest, and that the price is inside the guard.

Hyperliquid's public S&P 500 price is used only as an independent cross-check on the True Markets perp (`lib/price/hyperliquid.ts:9`). It never sets a price on its own.

## The mainnet run

Recorded 2026-11-28 17:04 UTC on the builder's wallet. Source: [evidence/run-2026-11-28.json](evidence/run-2026-11-28.json), rendered at `/run/run-2026-11-28`.

| Step | What happened | Real or ledger |
|---|---|---|
| Buy | $1.40 of SPYX bought by order, 0.00189732 SPYX at 737.88, complete in 4 s ([transaction](https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd)) | Real |
| Loan 1 | Pledge, borrow $0.40, repay $0.400001 six seconds later, release | Ledger |
| Loan 2 | Pledge, borrow $0.40, with the sale threshold forced for the drill | Ledger |
| Sale | 0.00189732 SPYX sold at VWAP 730.094 against an anchor of 729.23, fee $0.00696 ([transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN)) | Real |
| Settlement | $1.385221 of proceeds: $0.400001 to the book, $0.985220 back to the borrower | Ledger |

Loan 2 is labelled as a drill on the page. The threshold was forced so the real sale path would run, because no market move was available to trigger it. The sale itself is real.

## Rules and parameters

These are the constants in `lib/credit/params.ts`. The Rules page prints them from the code.

| Parameter | Value |
|---|---|
| Interest | 9% APR, simple, per second, rounded up |
| Limit, NYSE closed / open | 35% / 50% of value |
| Sale line / level after a sale | 70% / 50% |
| Venue fee on SPYX (measured) | 0.5% |
| Sale price guard | 1.5% under the anchor |
| Price staleness limit | 120 seconds |
| Perp cross-check | 25 bp |
| Smallest loan / live cap | $0.10 / $1.00 |

Refusals are first-class. Stale price, disagreeing feeds, over the limit, a fire-sale price, borrowing to buy stock, moving pledged shares, a short book, a wallet not on the pilot, a live loan over the cap, a loan under the minimum: each has fixed wording in `lib/credit/refusals.ts` and appears on `/rules`.

## Wallets and who holds the key

- **A wallet you create without an invite** has a signing key generated in your browser (non-extractable, kept in IndexedDB). It never leaves your device. Kedge cannot sell for it, so it cannot take a live loan.
- **An invited pilot wallet** has a signing key that Kedge derives from a server secret and the wallet id, so it can sign the sale at the sale line. That is custody of the key. It is why the pilot is invite-only, capped at $1.00 a loan, and described on `/rules`.
- Kedge holds no customer cash. A loan is a ledger entry and nothing is sent to the borrower in this build.

## What is live, next and not live

| | |
|---|---|
| **Live** | The anchor, limits, interest, health, every refusal, the sale at the sale line, device-key wallets, invited pilot wallets, `/api/health` |
| **Next** | Cash and shares moving on-chain (needs a funded book above the $5 transfer minimum). A pilot funding path that has been run end to end. Passkey signing instead of a device key |
| **Not live** | A licence to lend. Lending to the public |

## What breaks first

1. **Capital.** The book lends its own dollars. Growth stops at the size of the book until a lender funds it.
2. **Regulation.** Lending to the public needs a licence where Kedge lends. Nigeria has 492 registered digital lenders, so the path exists.
3. **Weekend gaps.** The S&P can open Monday far from Friday's close. A loan at the 35% weekend limit reaches the sale line only if the shares fall 50%, and is underwater only past a 65% fall.
4. **Wallet quota.** True Markets caps how many users this organization can create. At the time of writing it is full (5 users), so a new visitor gets a clear message and the preview keeps working. A raise has to come from True Markets.
5. **Signing scope.** The server checks the digest, quantity and price of an order before it signs, but it does not parse the transaction inside the payload. It trusts the Gateway order builder for that.

## Hard problems

Field notes with raw evidence are in [docs/GATEWAY-NOTES.md](docs/GATEWAY-NOTES.md). The ones that shaped the design:

- Market data is keyed on the economic asset id. The listing id returns 404.
- `/prices/history/point` is the only call that carries a timestamp, so staleness is measured from it. Candles carry none.
- Gateway transfers have a minimum of about $5, for USDC and for stock tokens. That is why credit here is ledger-only.
- The sell side of SPYX sits 70 to 85 bp under the anchor even when the pool is deep, so the sale guard is 150 bp, not the 50 bp first planned.
- There is no event stream for this key. Every events path returned 404, so Kedge polls order status.
- Vercel Hobby cron runs once a day, so the risk engine is driven every five minutes by GitHub Actions (`.github/workflows/tick.yml`).

## Run it locally

```bash
npm install
cp .env.example .env.local   # True Markets key, a 32-byte hex master secret, an operator secret, a Postgres URL
npx drizzle-kit push         # create the schema from lib/db/schema.ts
npm run dev
npm test                     # 110 tests; 13 integration tests are skipped without a database and a True Markets key
```

Stack: Next.js 16, React 19, TypeScript, Drizzle on Neon Postgres, zod, `@noble/curves` for signing, Motion for animation, CSS Modules.

## Built during the event

The git history starts on 2026-11-28 and everything here was written between 2026-11-28 and 2026-11-29, inside the event window (2026-10-26 to 2026-11-29). The True Markets Gateway is integrated in this repository's code, as listed above.

## Where each judging criterion lives

| Criterion | Where to look |
|---|---|
| Technical implementation | `lib/credit` (pure, tested engine), `lib/signer`, `lib/engine`; `npm test` |
| Quality of the Gateway integration | The table above; the sale transaction; [docs/GATEWAY-NOTES.md](docs/GATEWAY-NOTES.md) |
| Design and user experience | Borrow, Loan and Rules screens; screenshots in `docs/ui/` |
| Creativity | Pricing a closed-market loan from the live perp, with the stale pool price measured against it |
| Completeness | README, [CLAIMS.md](CLAIMS.md), tests, health endpoint, recorded run |

## Repository map

```
app/            routes and API (loans, wallet, anchor, chart, health, engine tick)
components/     Borrow, Loan, shell and UI kit
lib/credit/     the credit engine: anchor, limits, interest, liquidation, refusals, state machine
lib/gateway/    the typed True Markets client
lib/price/      market data, Hyperliquid cross-check, the Friday ratio
lib/signer/     key derivation, the Turnkey stamp, the order verifier
lib/engine/     tick, liquidation, settlement, drill
evidence/       raw probe results and the recorded run
docs/           field notes and UI notes
```

---

Mustapha Fadhlullah — independent security researcher
