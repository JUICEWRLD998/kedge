# Kedge

**Buy tokenized US stocks, gold, and Treasury ETFs with live price protection, borrow USDC against your shares without selling them, or earn yield funding stock-backed loans.**

Built on the True Markets Gateway API for the "Call for Builders: Build the Next Fintech App" (DevSpot #91).

**Live app:** https://kedge-phi.vercel.app (no sign-up, no wallet required — start in Paper Sandbox with live prices, or create a real Solana wallet on `/live`)
**Telegram watchtower:** https://t.me/kedgesentinel_bot (non-custodial alerts & read-only commands: `/price NVDAX`, `/pool`, `/wallet`, `/status`, `/ask`)
**Test suite:** `npm install && npm test` (193 unit tests pass; 18 integration tests skip without DB/API keys)

![Kedge Home — multi-asset portfolio and unified borrowing power](docs/ui/shots-v4/02-home.png)

---

## What Kedge is (for users)

If you hold US stocks or gold ETFs and need cash on a Saturday — for rent, a bill, or an emergency — your usual choices are bad: sell your shares into a thin weekend pool (giving up upside and potentially triggering taxes), or take a high-interest loan app at 20%+ per fortnight.

Kedge puts three connected tools in one app:

1. **Markets (`/markets`) — Buy shares without getting overcharged.** Buy 12 curated Solana-tokenized assets (`SPYX`, `GLDX`, `NVDAX`, `AAPLX`, `MSFTX`, `AMZNX`, `GOOGLX`, `METAX`, `TSLAX`, `COINX`, `PLTRX`, `SGOVX`) or search over 2,000+ True Markets stocks. Before every buy, Kedge compares the live venue quote against the 24/7 perpetual fair price and pauses the trade if the pool is more than 1.5% overpriced (**Rule R13**).
2. **Borrow (`/borrow`) — Cash against your shares, any hour.** Pick which stock to borrow against and choose **Smart pledge** (locks only the shares needed, keeping the rest free to trade or back another loan) or **All free shares** (lowest LTV). Interest runs per second; repay whenever you want and every share returns. When NYSE is closed, Kedge prices collateral from live 24/7 perpetuals instead of stale token pools.
3. **Earn (`/earn`) — Supply USDC to fund loans.** Savers deposit USDC into the Kedge Earn Pool and earn **85% of borrower interest** pro-rata (15% protocol reserve), backed by overcollateralized stock positions protected by automated liquidation lines. Every loan draws directly from this pool; if liquidity runs out, new loans pause (**Rule R12**).

| Markets (12 curated assets + 2,000+ search) | Borrow (multi-asset + Smart pledge) |
|---|---|
| ![Kedge Markets](docs/ui/shots-v4/03-markets.png) | ![Kedge Borrow](docs/ui/shots-v4/04-borrow.png) |

| Two-sided Earn Pool | Onboarding (Balanced, Cash, or SPYX) |
|---|---|
| ![Kedge Earn Pool](docs/ui/shots-v4/05-earn.png) | ![Kedge Onboarding](docs/ui/shots-v4/01-onboarding.png) |

---

## Judge walkthrough (5 minutes, no sign-up)

Open https://kedge-phi.vercel.app and follow these steps in order:

| Step | Action | What it proves |
|---|---|---|
| 1 | Pick **$5,000** and **Balanced portfolio** (`SPYX` + `NVDAX` + `GLDX` + cash), click **Open paper account** | Multi-asset holdings valued live from True Markets + Hyperliquid perpetual anchors |
| 2 | Open **Markets** (`/markets`), filter tiers, search `QQQ`, and preview a **Buy** | 12 risk-tiered credit assets + live search over 2,000+ Gateway stocks (Tier 4 labeled *Buy & Hold Only*). Every buy quote runs through **Anchored Buy Price Guard (R13)** and **No-Leverage (R6)** |
| 3 | Click **Fund via Ramp** on Markets (or **Cash out** on any open loan) | Live `POST /v1/gateway/ramps` integration returning real Coinbase/PayPal ramp sessions |
| 4 | Open **Borrow** (`/borrow`), switch between `SPYX` (35% closed), `NVDAX` (25% closed), and `GLDX` (35% closed), and keep **Smart pledge** on | Asset-specific risk tiers and partial-pledge collateral — leftover shares stay free for a second loan |
| 5 | Open your new loan and drag the **stress test** to "Monday opens down 50%" | Same `lib/credit` engine simulates LTV, partial liquidation sizing, and surplus on the loan's own asset |
| 6 | Open **Earn** (`/earn`) and deposit `$250` USDC | Live TVL, utilization, 85% saver APY, stock collateral backing ratio, and bank-run withdrawal protection |
| 7 | Click **Ask Kedge** (top bar) and ask *"What is NVDAX's weekend limit and how much liquidity is in Earn?"* | Read-only tools (`getAnchor`, `previewLoan`, `stressLoan`, `myLoans`, `getPoolStats`, `explainRefusal`, `draftLoan`) checked by a strict numeric grounding guard (`lib/ai/ground.ts`) |
| 8 | Open **How it works** (`/how`) and `/api/health` | Every parameter and refusal wording from code, live price inputs with ages, and `lastTickAgeS` from the 5-minute risk engine |

---

## What is live and what is paper

Everything below is held to strict honesty (see [CLAIMS.md](CLAIMS.md) for line-by-line proof, including unproven items):

| Component | Status |
|---|---|
| Per-asset prices, close ratios `k`, LTV limits, interest, Earn Pool math, and refusals (`R1`–`R13`) | **Live**, on real True Markets market data and Hyperliquid perpetuals |
| Buy and liquidation quotes in the public app | **Live quotes, paper settlement.** Priced by `POST /v1/gateway/quotes`; receipts state whether a live quote or fallback estimate was used |
| Fiat ramp sessions (`Fund via Ramp`, `Cash out`) | **Live Gateway API** (`POST /v1/gateway/ramps`); paper USDC is not real funds |
| Mainnet stock buy & liquidation sale | **Real on Solana mainnet (2026-11-28).** Buy [tx](https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd) and sale [tx](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN) executed by the same engine |
| Public user balances in the web app | **Paper Sandbox.** Visitors test the full Buy, Borrow, and Earn loop with paper funds; nothing real moves |
| Public real-money wallet onboarding & stock buying (`/live`) | **Live.** Any visitor in an allowed country can create a non-custodial Solana wallet (browser non-extractable P-256 key via `POST /users`), fund via USDC or Coinbase/PayPal ramps, and buy/sell real tokenized stocks on Solana mainnet with Rule R13 price protection |
| Public retail lending & USDC yield deposits | **Paper Sandbox / Allowlisted Pilot.** Real-money consumer lending requires a lending licence; real shares on `/live` stay 100% under the user's own browser key |
| Solana wallet check (`/wallet`) | **Real read.** Reads live on-chain SPYX balance over public Solana RPC; no keys, no custody |

---

## Architecture

```mermaid
flowchart LR
    B["Browser (Next.js 16 + Tailwind v4)"] --> API["Next.js Route Handlers"]
    API --> CREDIT["lib/credit (Pure Engine: Anchor, Tiers, LTV, Interest, Liq, R1-R13)"]
    API --> PAPER["lib/paper (Multi-Asset Ledger, Trade, Earn Pool, Stress Test)"]
    API --> AI["lib/ai (Read-Only Tools + Numeric Grounding Check)"]
    CREDIT --> PRICE["lib/price (Per-Asset k + TM Perps + Hyperliquid Cross-Check)"]
    PAPER --> GW["lib/gateway (Auth, Assets, Quotes, Orders, Balances, Ramps)"]
    GW --> TM["True Markets Gateway API"]
    PRICE --> TM
    PRICE --> HL["Hyperliquid xyz Perps"]
    PAPER --> DB["Neon Postgres (Drizzle ORM)"]
    CRON["GitHub Actions (*/5 min)"] --> API
```

---

## Multi-asset risk tiers

Different stocks carry different weekend gap risk. Kedge enforces explicit parameters per tier in [`lib/credit/catalog.ts`](lib/credit/catalog.ts):

| Tier | Assets | Max LTV (Open / Closed) | Sale Line | Target LTV After Sale | APR | Pricing Anchor |
|---|---|---|---|---|---|---|
| **Tier 1 · US Treasury** | `SGOVX` | 70% / 0% (open hours only) | 80% | 65% | 7.5% | Spot point (no 24/7 perp) |
| **Tier 2 · Indices & Gold** | `SPYX`, `GLDX` | 50% / 35% | 70% | 50% | 9.0% | `SP500` / `GOLD` perps × close ratio `k` |
| **Tier 3 · Blue-Chip Tech** | `NVDAX`, `AAPLX`, `MSFTX`, `AMZNX`, `GOOGLX`, `METAX` | 40% / 25% | 65% | 45% | 10.5% | Single-stock 24/7 perps × close ratio `k` |
| **Tier 3B · High-Beta** | `TSLAX`, `COINX`, `PLTRX` | 30–35% / 20% | 60% | 40% | 11.5–12.0% | Single-stock 24/7 perps × close ratio `k` |
| **Tier 4 · Buy & Hold Only** | 2,000+ other Solana stocks | 0% (buy & hold only) | — | — | — | Live Gateway catalog; refused for weekend credit |

**Why perp anchoring matters:** On Saturday 2026-11-28, the `SPYX` pool price was **26.1 hours old** while the S&P 500 perp was **2 seconds old**, and SPY trackers disagreed by **116 bp** ([evidence/anchor-probe-2026-11-28.md](evidence/anchor-probe-2026-11-28.md)). On single stocks, weekend pool drift is much wider — we measured off-hours `NVDAon` routing with **68% price impact**. Anchoring both buys (**R13**) and liquidations (**R5**) to dual-venue 24/7 perps prevents both overpriced weekend buys and fire-sale liquidations.

---

## True Markets Gateway integration

Every request on behalf of a wallet sends `TM-On-Behalf-Of` and parses responses with `zod`. Field notes documenting 22 real API behaviours are in [docs/GATEWAY-NOTES.md](docs/GATEWAY-NOTES.md).

| Gateway endpoint | Used for | Source |
|---|---|---|
| `POST /v1/auth/api-key/token` | ES256 organization token, cached and re-minted on 401 | [`lib/gateway/auth.ts:28`](lib/gateway/auth.ts#L28) |
| `GET /v1/gateway/assets` | Live search across 2,000+ Solana stock listings on `/markets` | [`lib/gateway/assets.ts:5`](lib/gateway/assets.ts#L5), [`app/api/markets/route.ts:14`](app/api/markets/route.ts#L14) |
| `GET /v1/defi/market/prices/history/point` | Timestamped perp and spot prices for per-asset anchors and close ratios `k` | [`lib/price/marketdata.ts:15`](lib/price/marketdata.ts#L15), [`lib/price/service.ts:36`](lib/price/service.ts#L36) |
| `POST /v1/gateway/quotes` | Live buy/sell quotes on `/markets` (checked by R13) and liquidation quotes (checked by R5) | [`lib/gateway/quotes.ts:5`](lib/gateway/quotes.ts#L5), [`lib/paper/service.ts:34`](lib/paper/service.ts#L34) |
| `POST /v1/gateway/ramps` | Live Coinbase / PayPal fiat on-ramp and off-ramp checkout sessions | [`lib/gateway/ramps.ts:15`](lib/gateway/ramps.ts#L15), [`app/api/ramps/route.ts:10`](app/api/ramps/route.ts#L10) |
| `POST /v1/account/organizations/{org}/users` | Public non-custodial Solana wallet creation with browser-held non-extractable P-256 key | [`lib/gateway/users.ts:9`](lib/gateway/users.ts#L9), [`app/api/live/wallet/route.ts`](app/api/live/wallet/route.ts), [`lib/signer/browser.ts`](lib/signer/browser.ts) |
| `GET /v1/gateway/balances` | Real on-chain USDC + stock balances on `/live` and no-leverage checks | [`lib/gateway/balances.ts:6`](lib/gateway/balances.ts#L6), [`app/api/live/wallet/route.ts`](app/api/live/wallet/route.ts) |
| `POST /v1/gateway/orders`, `/execute`, `/status` | Real mainnet buy/sell on `/live` (browser P-256 signed with R13 guard) and liquidation sale | [`lib/gateway/orders.ts:9`](lib/gateway/orders.ts#L9), [`app/api/live/order/prepare/route.ts`](app/api/live/order/prepare/route.ts), [`app/api/live/order/execute/route.ts`](app/api/live/order/execute/route.ts) |

---

## Refusal rules (`R1`–`R13`)

All refusal codes live in [`lib/credit/refusals.ts`](lib/credit/refusals.ts) and use fixed plain-English copy:

- **R1 / R2 / R11 — Pricing paused:** Perp older than 120 s (`R1`), True Markets vs. Hyperliquid perps more than 25 bp apart (`R2`), or open-market fresh sources disagreeing by more than 50 bp (`R11`). New loans and sales pause; repaying always works.
- **R3 / R4 — Over borrowing limit:** Exceeds asset's closed-market (`R3`) or open-market (`R4`) LTV limit.
- **R5 — Fire-sale guard:** Refuses to liquidate collateral if the best venue quote is more than 1.5% under the anchor.
- **R6 — No leverage:** Borrowed USDC cannot buy stocks in Kedge.
- **R7 — Collateral lock:** Pledged shares cannot be sold or moved outside liquidation or repayment.
- **R8 / R9 / R10 — Book, allowlist, and minimum size:** House book short (`R8`), live allowlist/cap (`R9`), or loan below `$0.10` (`R10`).
- **R12 — Earn Pool liquidity:** Refuses a new loan if the two-sided Earn Pool has less available USDC than requested.
- **R13 — Buy Price Guard:** Refuses a stock buy if the venue quote exceeds the live perp-anchored fair price by more than 1.5%.

---

## Grounded AI (`Ask Kedge`)

- [`lib/ai/ask.ts`](lib/ai/ask.ts) runs OpenRouter tool calling (`openai/gpt-4.1-mini`, fallback `anthropic/claude-haiku-4.5`) over read-only tools in [`lib/ai/tools.ts`](lib/ai/tools.ts).
- **Numeric grounding check ([`lib/ai/ground.ts`](lib/ai/ground.ts)):** Every dollar amount, percentage, decimal, or number >= 100 in the reply must appear in a tool output or the user's question. Failed replies retry once, then fall back to raw tool text.
- Tested with 10 recorded live answers and planted bad figures in [`tests/ai/grounding.test.ts`](tests/ai/grounding.test.ts). The AI can draft a loan for `/borrow` but cannot open, repay, trade, or move funds.

---

## Run locally

```bash
npm install
cp .env.example .env.local   # TM_KEY_ID, TM_PRIVATE_KEY_JWK, DATABASE_URL, OPERATOR_SECRET, OPENROUTER_API_KEY
npx drizzle-kit push && npm run dev
```

Verify the engine and types:

```bash
npm test            # 189 unit tests pass (18 integration tests skip without DB + TM key)
npx tsc --noEmit    # strict TypeScript check
npm run build       # Next.js 16 production build
```

Stack: Next.js 16, React 19, TypeScript, Tailwind v4, shadcn/ui, Motion, Drizzle ORM on Neon Postgres, `zod`, `@noble/curves`.

---

## What breaks first at real-world scale

1. **Organization user limit:** True Markets caps this organization at 5 users (`POST /users`). Raising this cap unlocks public non-custodial wallet creation and real-money stock buying on `/markets`.
2. **Regulation and lending capital:** Public retail lending and USDC yield pools require local licensing (e.g., FCCPC digital-lender registration or a licensed credit partner) or a non-custodial on-chain Solana escrow vault.
3. **Quote depth:** Gateway quotes barely move between 1 share and 2,000 shares (~17 bp in our probe), so large institutional liquidations need venue depth checks.
4. **Signing UX:** Passkey (`WebAuthn`) signing is planned next so real users do not rely on browser-local P-256 keys.

---

## Build timeline and repository map

- **v1 (2026-11-28 to 2026-11-29):** Pure credit engine, SPYX anchor, P-256 signer & verifier, True Markets integration, mainnet buy + liquidation sale on Solana.
- **v2 (2026-12-09):** Paper accounts and loans on the same engine, live close ratio `k`, R11 disagreement guard, stress test, grounded Ask Kedge assistant, statements, wallet check.
- **v3 (2026-12-10):** 12-asset 3-tier credit catalog + 2,000+ stock search, `/markets` with Anchored Buy Price Guard (`R13`), partial-pledge loans (**Smart pledge**), two-sided `/earn` USDC liquidity pool (`R12`), live Gateway fiat ramps (`/api/ramps`), public non-custodial Solana wallet onboarding & browser-signed mainnet trading (`/live`), **Kedge Sentinel** Telegram watchtower (`/api/telegram/webhook`), and multi-asset AI tools.
- **Demo script:** [demo/script-v3.md](demo/script-v3.md) (2-minute v3 script) and `demo/out/kedge-demo.mp4` (v1 mainnet cut).

```text
app/            Pages (Home, Markets, Borrow, Earn, Loan, Activity, How, Statements, Wallet, Settings) + API routes
components/     App UI components and shadcn-based kit in components/ds
lib/credit/     Catalog, risk tiers, anchor, limits, interest, liquidation, buy guard, refusals (R1-R13), state machine
lib/paper/      Multi-asset paper ledger, trading, Earn Pool math, stress test, sweep
lib/ai/         Tool-calling loop, read-only multi-asset/pool tools, numeric grounding verifier
lib/gateway/    Typed True Markets client (auth, assets, quotes, orders, balances, transfers, ramps)
lib/price/      Per-asset market data, Hyperliquid cross-check, dynamic close ratio k
lib/signer/     P-256 key derivation, Turnkey stamp, pre-sign order verifier
docs/           Gateway field notes (GATEWAY-NOTES.md) and live screenshots (docs/ui/shots-v4/)
tests/          189 unit tests + 18 integration tests
```

---

Built by Mustapha Fadhlullah, independent security researcher.
