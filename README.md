# Kedge

**Buy tokenized US stocks, gold, and T-bills with Anchored Price Protection, borrow USDC against your portfolio without selling, or earn yield funding loans — priced 24/7 from live perpetuals when NYSE is closed.**

Built on the True Markets Gateway API for the "Call for Builders: Build the Next Fintech App" (DevSpot #91).

**Live app:** https://kedge-phi.vercel.app (open it, pick a starting portfolio or USDC cash in Paper Sandbox; no sign-up)

## Judge path (about 5 minutes)

No sign-up, no wallet, no real money. Do these in order on https://kedge-phi.vercel.app.

| Step | Do | What it proves |
|---|---|---|
| 1 | Open the app, pick **Balanced portfolio** ($5,000) or **USDC cash** | Multi-asset portfolio (`SPYX`, `NVDAX`, `GLDX` + USDC) at live perp-anchored prices |
| 2 | Open **Markets** (`/markets`), search for any stock, preview a **Buy** | Curated 3-tier credit catalog (12 verified Solana stocks/ETFs/T-bills) + live search across 2,000+ Gateway stocks (Tier 4 Buy & Hold Only). Every buy quote is checked by the **Anchored Buy Price Guard (R13)** against live 24/7 perps |
| 3 | Go to **Borrow** (`/borrow`), switch between `SPYX`, `NVDAX`, and `GLDX`, and toggle **Smart pledge** | Asset-specific risk tiers (35% closed LTV on SPYX/GLDX, 25% on NVDAX, 20% on TSLAX/COINX; `SGOVX` open-hours only) and partial-pledge collateral so leftover shares stay free for a second loan |
| 4 | Open a loan and press **Cash out** or drag the **stress test** | Live ticking interest, multi-asset weekend gap stress test priced from real True Markets quotes, and live Gateway `POST /v1/gateway/ramps` off-ramp session generation |
| 5 | Open **Earn** (`/earn`), deposit USDC | Two-sided liquidity pool: 85% of borrower interest flows to USDC savers; new loans refuse with **R12** if pool liquidity runs dry |
| 6 | Press **Ask Kedge** and ask "What is NVDAX's weekend limit and how much liquidity is in Earn?" | Read-only grounded tools (`getAnchor`, `previewLoan`, `stressLoan`, `myLoans`, `getPoolStats`, `explainRefusal`, `draftLoan`) with a strict numeric grounding check |
| 7 | Open **How it works** (`/how`) and `/api/health` | Every constant, refusal wording, live price inputs, and `lastTickAgeS` from the 5-minute risk engine |

To check the code instead: `npm test` runs 189 tests (multi-asset risk tiers, Earn Pool coupling, buy price guard R13, paper ledger, grounding check); [CLAIMS.md](CLAIMS.md) maps each claim to its proof; the real mainnet sale is [this transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN).

## What is real and what is not

Read this first. Everything below it is held to it.

| | Status |
|---|---|
| The SPYX price, the limits, interest, health, and every refusal | **Live**, on real True Markets and Hyperliquid prices |
| The sale at the sale line, in the public app | **Paper.** It is priced by a live True Markets sell quote (`POST /v1/gateway/quotes`) and the receipt says "not executed" |
| The sale at the sale line, on mainnet | **Real, once.** The same engine sold real SPYX on 2026-11-28: [transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN) |
| Cash and shares in the public app | **Paper.** Visitors get a paper account with $1,000, $5,000 or $25,000 of SPYX at the live price. Nothing real moves |
| Lending real money to the public | **Not live.** No licence to lend is held |
| The wallet check | **Real read.** It reads the real SPYX balance of any Solana address over public RPC. No keys, nothing is lent |

Every claim in this file is mapped to the command or file that proves it in [CLAIMS.md](CLAIMS.md), including the claims that are not proven.

## The problem

A person holds $1,900 of tokenized S&P 500 shares (SPYX) in a True Markets wallet and needs cash this weekend. Selling gives up the position, pays the spread and, for many people, creates a tax event. Borrowing against the shares does not exist for a Gateway wallet: Kamino accepts tokenized stocks as collateral, but True Markets approves only the transactions it built for an order or transfer you placed, so a Gateway wallet cannot reach it.

Pricing is why this is hard, and weekends are the worst case. On Saturday 2026-11-28, with NYSE closed, the last SPYX pool price was **26.1 hours old** while the S&P 500 perpetual on True Markets was **2 seconds old**. The three S&P token prices differed by **116 basis points**. A lender that trusts the pool price lends against a stale number. Raw probe: [evidence/anchor-probe-2026-11-28.md](evidence/anchor-probe-2026-11-28.md).

## What you can do in the app

Open the live app and press **Start with a paper account**.

1. **Home.** Net worth, "You can borrow now", a live SPYX chart, and "Why this price": which sources set today's price and which were skipped.
2. **Borrow.** Pick an amount. See the limit, the interest per day, the price at which Kedge would sell, and any refusal in plain words. Confirm to open a paper loan.
3. **Loan page.** Debt ticking by the second, a health bar, repay or add shares, and a **stress test**: drag "Monday opens down X%" (0 to 60%) and see the loan-to-value, whether Kedge sells, and what you keep. A one-line coach says how far the price must fall before a sale.
4. **Ask Kedge** (top bar). A chat assistant that answers from read-only tools on your own account. It states only numbers a tool returned (checked in code, see below), can draft a loan that you confirm on Borrow, and cannot open, repay or move anything.
5. **Notifications, Statements, Check a wallet, Settings.** A bell for sales and loans near their limit; monthly statements with a CSV of every event; the wallet check; theme and account reset.
6. **How it works** (`/how`) prints every constant from the code and every refusal word for word, with the price inputs in use right now and their ages.

`GET /api/health` returns 200 when SPYX can be priced, 503 when lending is paused, and `lastTickAgeS`, the seconds since the 5-minute risk engine last ran.

## How the price and the loan work

1. **Anchor.** One SPYX price. While NYSE is closed it is the True Markets perp times a ratio `k` (SPYX to the index at the last close, about 0.1001, measured fresh at each close). While NYSE is open it is SPYX's own point price when that is fresh, otherwise the median of the fresh sources. It refuses to price if the perp is older than 120 s (R1), if True Markets and Hyperliquid perps differ by more than 25 bp (R2), or while open if the fresh sources disagree by more than the limit (R11). The code is `lib/credit/anchor.ts` and `lib/price/service.ts`.
2. **Limit.** Borrow up to 35% of value while NYSE is closed, 50% while it is open.
3. **Interest.** 9% APR, simple, by the second, rounded up to the next millionth of a dollar.
4. **Sale line.** At 70% loan-to-value Kedge sells just enough shares to return to 50%, repays the loan and hands back the surplus. A sale is refused if the venue price is more than 1.5% under the anchor (R5).
5. **Paper and live share one engine.** Paper loans call the same `lib/credit` functions as the mainnet path; `tests/integration/paper.int.test.ts` and `tests/paper/` check it.

## How Kedge uses True Markets

| Gateway call | Used for | Source |
|---|---|---|
| `POST /v1/auth/api-key/token` | Organization token, cached and re-minted on a 401 | `lib/gateway/auth.ts:35` |
| `POST /v1/gateway/quotes` (with `TM-On-Behalf-Of`) | Live buy & sell quotes across `/markets` and paper liquidations, checked against the live perp anchor (R5 & R13) | `lib/gateway/quotes.ts:5`, `lib/paper/service.ts` |
| `GET /v1/gateway/assets` | Live search across 2,000+ Solana stock listings (Tier 4 Buy & Hold Only) | `lib/gateway/assets.ts:5`, `app/api/markets/route.ts` |
| `POST /v1/gateway/ramps` | Live Coinbase / PayPal on-ramp and off-ramp checkout sessions | `lib/gateway/ramps.ts:15`, `app/api/ramps/route.ts` |
| Market data `/prices/history/point` | The perp price and its age, the only timestamped price | `lib/price/marketdata.ts:15` |
| `GET /v1/gateway/balances` | Holdings and the no-leverage check on the live path | `lib/gateway/balances.ts:6` |
| `POST /v1/gateway/orders`, `/orders/{id}/execute`, `/orders/{id}/status` | The real buy and the real sale on mainnet | `lib/gateway/orders.ts:9`, `:18`, `:25` |

Every request on behalf of a wallet carries `TM-On-Behalf-Of`; every response is parsed with zod. Before any signature, `lib/signer/verify.ts` checks the order, the quote, the quantity and the price guard. Hyperliquid's public S&P 500 price is only a cross-check (`lib/price/hyperliquid.ts:9`).

Field notes with raw evidence are in [docs/GATEWAY-NOTES.md](docs/GATEWAY-NOTES.md): what a quote does and does not return, history depth, the $5 transfer minimum, the 5-user organization limit.

## The AI, and how it is kept honest

- `lib/ai/ask.ts` calls OpenRouter's chat-completions API with tool calling (model `openai/gpt-4.1-mini`, fallback `anthropic/claude-haiku-4.5`). Tools are read-only and return pre-formatted text: `lib/ai/tools.ts` (`getAnchor`, `previewLoan`, `stressLoan`, `myLoans`, `explainRefusal`, `draftLoan`).
- **Grounding check** (`lib/ai/ground.ts`): every dollar figure, percentage, decimal or number of 100 or more in an answer must appear in a tool result or in the user's own question. An answer that fails is sent back once; if it fails again the user sees the tools' own text instead.
- `tests/ai/grounding.test.ts` runs that check on 10 recorded live answers ([evidence/p5-recorded.json](evidence/p5-recorded.json)) and on planted bad figures that it must reject. `tests/ai/ask.test.ts` covers the retry and fallback paths with a scripted model.
- 40 questions per account and 120 per network per day. If the model is down, the chat says so and every money screen keeps working.

## Rules and parameters

| Parameter | Value |
|---|---|
| Interest | 9% APR, simple, per second, rounded up |
| Limit, NYSE closed / open | 35% / 50% of value |
| Sale line / level after a sale | 70% / 50% |
| Sale price guard | 1.5% under the anchor |
| Price staleness limit | 120 seconds |
| Open paper loans per account | 5 |

Constants live in `lib/credit/params.ts`; refusals R1 to R11 have fixed wording in `lib/credit/refusals.ts`.

## The mainnet run (v1)

Recorded 2026-11-28 on the builder's own wallet, $2 in total. Raw record: [evidence/run-2026-11-28.json](evidence/run-2026-11-28.json).

| Step | What happened | Real or ledger |
|---|---|---|
| Buy | $1.40 of SPYX, 0.00189732 SPYX at 737.88 ([transaction](https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd)) | Real |
| Loan 1 | Pledge, borrow $0.40, repay, release | Ledger |
| Loan 2 | Pledge, borrow $0.40, sale threshold forced for the drill | Ledger |
| Sale | 0.00189732 SPYX sold at VWAP 730.094 against an anchor of 729.23 ([transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN)) | Real |

Gateway transfers have a minimum of about $5, so pledge, borrow, repay and release were ledger entries. Loan 2 was a drill: the threshold was forced so the real sale path would run.

## What breaks first

1. **Capital.** A lender lends its own dollars. Growth stops at the size of the book.
2. **Regulation.** Lending to the public needs a licence where it lends.
3. **Weekend gaps.** The S&P can open Monday far from Friday's close. A loan at the 35% weekend limit reaches the sale line only after a 50% fall. Over the 17 weekends since 2026-08-11 the largest Friday-to-Monday perp move was +3.3% and the largest fall was 0.5% (`docs/GATEWAY-NOTES.md`), so the stress test shows what a fall would do; it is arithmetic, not an observed event.
4. **Signing for other people.** To sell at the sale line Kedge must sign for the borrower's wallet. The mainnet build did that only for the builder's wallet. A public version needs custody or a delegated signature, and True Markets caps this organization at 5 users.
5. **Paper prices.** A paper sale uses a live quote's discount applied to the current anchor. The quote itself is not depth-aware (a quote for 1 share and for 2,000 shares differ by about 17 bp), so large sales are not stress-tested by the venue.

## Run it locally

```bash
npm install
cp .env.example .env.local   # True Markets key, operator secret, master secret, Postgres URL, OPENROUTER_API_KEY
npx drizzle-kit push
npm run dev
npm test                     # 181 tests; 18 integration tests are skipped without a database and a True Markets key
```

Stack: Next.js 16, React 19, TypeScript, Tailwind v4 with shadcn/ui, Motion, Drizzle on Neon Postgres, zod, `@noble/curves`.

## What was built when

- **v1 (2026-11-28 and 2026-11-29, inside the event window 2026-10-26 to 2026-11-29):** the credit engine, the price anchor, the signer, the True Markets integration, the mainnet run.
- **v2 (2026-12-09):** paper accounts and loans, the new interface, the stress test, Ask Kedge, notifications, statements, the wallet check, the price fixes (a live `k`, SPYX's own price while NYSE is open, and the R11 refusal when sources disagree), and the risk-engine heartbeat. These were built after 2026-11-29 and rest on the v1 engine.
- **v3 (2026-12-10):** curated 3-tier multi-asset catalog (12 verified Solana assets: `SGOVX`, `SPYX`, `GLDX`, `NVDAX`, `AAPLX`, `MSFTX`, `AMZNX`, `GOOGLX`, `METAX`, `TSLAX`, `COINX`, `PLTRX`) + live search over 2,000+ Gateway stocks, Markets buy/sell with Anchored Price Guard (`R13`), partial-pledge loans, two-sided Earn Pool (`R12`), Gateway fiat ramps (`/api/ramps`), and multi-asset AI tools. Pending True Markets org user-limit increase above 5 users to open public real-wallet onboarding. See `git log`.

## Where each judging criterion lives

| Criterion | Where to look |
|---|---|
| Technical implementation | `lib/credit` (pure, tested engine), `lib/paper`, `lib/ai/ground.ts`, `lib/signer`; `npm test` |
| Quality of the Gateway integration | The table above; the sale transaction; [docs/GATEWAY-NOTES.md](docs/GATEWAY-NOTES.md) |
| Design and user experience | The live app; light and dark themes; screenshots in `docs/ui/` |
| Creativity | A closed-market loan priced from the live perp, a stress test on real rules, and an assistant that cannot state a number the engine did not produce |
| Completeness | This README, [CLAIMS.md](CLAIMS.md), [AGENT.md](AGENT.md), tests, `/api/health` |

## Repository map

```
app/            routes and API (paper account and loans, stress, ask, wallet, export, anchor, health, engine tick)
components/     the app screens, shadcn-based UI kit in components/ds
lib/credit/     anchor, limits, interest, liquidation, refusals, state machine
lib/paper/      paper accounts and loans on the same engine, stress test, sweep
lib/ai/         tool-calling loop, tools, grounding check, rate limits
lib/gateway/    the typed True Markets client
lib/price/      market data, Hyperliquid cross-check, the close ratio
lib/signer/     key derivation, the Turnkey stamp, the order verifier (mainnet path)
evidence/       raw probes, recorded AI answers, the mainnet run
docs/           field notes and UI notes
demo/           the v1 demo project (a v2 video was not made)
```

---

Mustapha Fadhlullah, independent security researcher
