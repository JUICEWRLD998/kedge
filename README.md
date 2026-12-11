# Kedge

### Keep the shares. Get the cash.

**Buy tokenized US stocks, gold, and Treasury ETFs with live price protection, borrow USDC against your shares without selling them, or earn yield funding stock-backed loans.**

[![Live App](https://img.shields.io/badge/Live_App-kedge--phi.vercel.app-10b981?style=flat-square)](https://kedge-phi.vercel.app)
[![Telegram Bot](https://img.shields.io/badge/Telegram-@kedgesentinel__bot-26A5E4?style=flat-square&logo=telegram&logoColor=white)](https://t.me/kedgesentinel_bot)
[![Tests](https://img.shields.io/badge/Unit_Tests-196_passing-22c55e?style=flat-square)](#run-locally--verify)
[![Built on True Markets](https://img.shields.io/badge/Built_on-True_Markets_Gateway-111827?style=flat-square)](#system-architecture--true-markets-gateway-integration)

> **Quick links:** [**Try the Live App**](https://kedge-phi.vercel.app) (no sign-up needed) · [**Telegram Watchtower**](https://t.me/kedgesentinel_bot) · [**Plain-English Guide (`/how`)**](https://kedge-phi.vercel.app/how) · [**Claims & Proof (`CLAIMS.md`)**](CLAIMS.md) · [**Gateway Field Notes**](docs/GATEWAY-NOTES.md)

![Kedge Home — multi-asset portfolio, live borrowing power, active ticking loan, and Earn Pool balance](docs/ui/shots-v5/02-home.png)

---

## Table of Contents

- [Why Kedge Exists (In Plain English)](#why-kedge-exists-in-plain-english)
- [How Kedge Works — A Quick Real-World Example](#how-kedge-works--a-quick-real-world-example)
- [What You Can Do Inside Kedge](#what-you-can-do-inside-kedge)
- [Try Kedge in 3 Minutes (No Sign-Up Required)](#try-kedge-in-3-minutes-no-sign-up-required)
- [What Is Live Today vs. Paper Sandbox](#what-is-live-today-vs-paper-sandbox)
- [How Kedge Keeps Prices & Loans Safe 24/7](#how-kedge-keeps-prices--loans-safe-247)
- [Multi-Asset Risk Tiers & Safety Rules (`R1`–`R13`)](#multi-asset-risk-tiers--safety-rules-r1r13)
- [System Architecture & True Markets Gateway Integration](#system-architecture--true-markets-gateway-integration)
- [Grounded AI (`Ask Kedge`) & Telegram Watchtower](#grounded-ai-ask-kedge--telegram-watchtower)
- [What's Next (Product & Scale Roadmap)](#whats-next-product--scale-roadmap)
- [Run Locally & Verify](#run-locally--verify)
- [Repository Map & Build History](#repository-map--build-history)

---

## Why Kedge Exists (In Plain English)

Imagine you have been steadily investing in US stocks — S&P 500, Nvidia, Apple, or Gold — and an unexpected expense hits on a Saturday night: rent, an emergency bill, or a time-sensitive opportunity.

Today, your choices are frustrating:

- **Sell your shares:** You lose future upside, potentially trigger a taxable event, and — if Wall Street is closed — sell into a thin weekend token pool where prices can be hours stale and spreads are wide.
- **Take a short-term loan app:** Predatory consumer loan apps commonly charge **20%+ every two weeks** — turning a small cash crunch into a debt trap.
- **Try to borrow on DeFi:** Traditional DeFi lenders like Kamino cannot be reached from True Markets Gateway wallets because Gateway wallets only sign transactions built by True Markets itself.

**Kedge solves this.** Built natively on the True Markets Gateway API, Kedge lets everyday investors buy tokenized US stocks without overpaying on weekends, unlock instant USDC cash against their shares without selling them, and let USDC savers earn sustainable yield by funding those overcollateralized loans.

> **Why the name *Kedge*?** To *kedge* is an old sailing technique: you drop a small anchor ahead of a boat and pull the boat forward on it. With Kedge, your shares stay anchored, the cash moves you forward, and every single price is anchored to a live market.

---

## How Kedge Works — A Quick Real-World Example

Suppose you own **$2,000 of S&P 500 (`SPYX`)** and need **$600** on a Saturday night:

1. **Pledge without selling:** On Kedge, you temporarily lock just the shares needed to back a **$600** loan. You receive $600 USDC immediately — and can cash out to fiat through Coinbase or PayPal ramps.
2. **Fair, transparent interest:** Interest is **9% APR** simple interest calculated by the second — about **$0.15 per day**, or roughly **$4.50 for a full month** (compared to $100+ on short-term loan apps). There are no hidden origination fees and no early repayment penalties.
3. **Repay anytime, keep all your shares:** When you repay **$604.50** next month, every single share unlocks back to you — including any gains the stock market made while your loan was open.
4. **Built-in guardrails if markets drop:** If stock prices fall sharply and a loan reaches its sale line, Kedge never panic-dumps your entire portfolio. It trims only the smallest slice of shares needed to restore safety, blocks fire-sale prices, and warns you ahead of time via Telegram (`@kedgesentinel_bot`).

---

## What You Can Do Inside Kedge

Kedge brings five connected tools together in one clean interface — working seamlessly across desktop and mobile, in both light and dark modes.

### 1. Markets (`/markets`) — Buy US Stocks, Gold & T-Bills Without Weekend Price Traps
Browse **12 curated, credit-eligible assets** (`SPYX`, `GLDX`, `NVDAX`, `AAPLX`, `MSFTX`, `AMZNX`, `GOOGLX`, `METAX`, `TSLAX`, `COINX`, `PLTRX`, `SGOVX`) or search **2,000+ tokenized stocks** directly from the live True Markets catalog. Before any purchase executes, Kedge compares the live venue quote against the 24/7 perpetual fair price and automatically pauses the order if the pool is more than **1.5% overpriced** (**Rule R13**).

### 2. Borrow (`/borrow`) & Live Loan Stress Testing (`/loans/[id]`) — Cash Against Your Shares, 24/7
Pick any eligible stock in your portfolio and choose between:
- **Smart pledge:** Locks only the minimum shares required for your loan, keeping your remaining shares free to trade or back another loan.
- **All free shares:** Pledges your full holding for the lowest Loan-to-Value (LTV) ratio and widest safety cushion.

Once open, your loan ticks by the second. You can add collateral, repay any amount at any time, cash out via live **Coinbase / PayPal fiat ramps**, or drag the interactive **Stress Test** slider to simulate what happens if Monday's market opens down −5%, −20%, or −50%.

| Markets · 12 Curated Assets + 2,000+ Live Search | Borrow · Multi-Asset Credit + Smart Pledge |
|---|---|
| ![Kedge Markets](docs/ui/shots-v5/03-markets.png) | ![Kedge Borrow](docs/ui/shots-v5/04-borrow.png) |

| Live Loan Detail · Ticking Debt + Monday-Open Stress Test | Two-Sided Earn Pool · Live TVL, APY & Stock Backing |
|---|---|
| ![Kedge Loan Detail and Stress Test](docs/ui/shots-v5/05-loan-detail.png) | ![Kedge Earn Pool](docs/ui/shots-v5/06-earn.png) |

### 3. Earn Pool (`/earn`) — Supply USDC to Fund Overcollateralized Stock Loans
Every loan issued in Kedge draws liquidity directly from the **Kedge Earn Pool**. Savers deposit USDC and earn **85% of borrower interest** pro-rata (with 15% accruing to the protocol reserve), backed by overcollateralized stock positions protected by automated 24/7 liquidation lines. If available pool liquidity runs low, new loans pause automatically (**Rule R12**) and bank-run withdrawals above available liquidity are blocked.

### 4. Non-Custodial Live Wallet (`/live`) & Read-Only Wallet Check (`/wallet`)
- **Live Wallet (`/live` & `/login`):** Create a real Solana wallet directly in your browser — no email, no password, and no seed phrase. Kedge generates a hardware-isolated, **non-extractable P-256 key** (`extractable: false`) inside your browser's WebCrypto + IndexedDB store and registers a True Markets Gateway wallet with gas sponsored by True Markets. Your private key never leaves your device, and every real mainnet trade verifies its SHA-256 digest and Rule R13 price guard before your browser signs it.
- **Check a Wallet (`/wallet`):** Paste any public Solana address to scan **all 12 supported tokenized stock mints** (SPL Token & Token-2022) in read-only mode over public Solana RPC and immediately preview its live market value and Kedge borrowing power — zero keys or signatures required.

### 5. Grounded AI (`Ask Kedge`) & 24/7 Telegram Watchtower (`@kedgesentinel_bot`)
- **Ask Kedge:** Built into the top bar on every page, Ask Kedge answers questions about your portfolio, live prices, risk tiers, Earn Pool liquidity, or stress-test scenarios using read-only engine tools — enforced by a strict code-level numeric grounding verifier that blocks hallucinated numbers.
- **Kedge Sentinel (`@kedgesentinel_bot`):** Link your account in one tap from **Settings (`/settings`)** for 5-minute margin alerts when a loan approaches its sale line, plus interactive read-only commands (`/menu`, `/price NVDAX`, `/pool`, `/status`, `/wallet`, `/ask`) — with zero key custody.

| Live Non-Custodial Solana Wallet (`/live`) | Grounded AI Assistant (`Ask Kedge`) |
|---|---|
| ![Kedge Live Wallet](docs/ui/shots-v5/07-live-wallet.png) | ![Ask Kedge Grounded AI](docs/ui/shots-v5/12-ask-kedge.png) |

| Instant Onboarding · Paper Sandbox or Live Wallet | Plain-English Guide & Live Feed Audit (`/how`) |
|---|---|
| ![Kedge Onboarding](docs/ui/shots-v5/01-onboarding.png) | ![How Kedge Works](docs/ui/shots-v5/08-how-it-works.png) |

| Mobile Portfolio Dashboard (390 px) | Mobile Markets & Price Drift (390 px) |
|---|---|
| <img src="docs/ui/shots-v5/13-mobile-home.png" alt="Kedge Mobile Home" width="320" /> | <img src="docs/ui/shots-v5/14-mobile-markets.png" alt="Kedge Mobile Markets" width="320" /> |

---

## Try Kedge in 3 Minutes (No Sign-Up Required)

Whether you are an everyday investor curious how stock-backed credit works, a builder exploring True Markets Gateway, or a hackathon reviewer evaluating the full stack, you can test everything right now at **[https://kedge-phi.vercel.app](https://kedge-phi.vercel.app)**:

| Step | What to Do | What You Will See |
|---|---|---|
| **1** | Pick **$5,000** and **Balanced portfolio** (`SPYX` + `NVDAX` + `GLDX` + cash), then click **Open paper account** | Instant multi-asset portfolio valued live from True Markets & Hyperliquid 24/7 perpetuals — no email or wallet required |
| **2** | Visit **Markets** (`/markets`), filter risk tiers, search `QQQ`, and preview a **Buy** on `NVDAX` | 12 risk-tiered credit assets + live search over 2,000+ Gateway stocks. Every buy quote runs through **Anchored Buy Price Guard (R13)** and **No-Leverage (R6)** |
| **3** | Click **Fund via Ramp** on Markets (or **Cash out** on any open loan) | Live `POST /v1/gateway/ramps` integration generating real Coinbase and PayPal fiat checkout sessions |
| **4** | Open **Borrow** (`/borrow`), switch between `SPYX` (35% closed) and `NVDAX` (25% closed), keep **Smart pledge** on, and open a loan | Asset-specific risk tiers and partial-pledge locking — leftover shares stay free to trade or back a second loan |
| **5** | On your new **Loan** page, drag the **Stress test** slider to **−50%** | Exact `lib/credit` engine simulates LTV, partial liquidation share count, and remaining shares live without mutating state |
| **6** | Open **Earn** (`/earn`) and deposit `$250` USDC | Live TVL, utilization, 85% saver APY, stock collateral backing ratio, and bank-run withdrawal protection |
| **7** | Click **Ask Kedge** in the top bar and ask: *"What is NVDAX's weekend limit and how much liquidity is in Earn?"* | Read-only engine tools verified by `lib/ai/ground.ts` — every returned number matches the live database and market feeds |
| **8** | Visit **How it works** (`/how`), **Check a wallet** (`/wallet`), **Live Wallet** (`/live`), and **[@kedgesentinel_bot](https://t.me/kedgesentinel_bot)** | Plain-English guide with live feed ages, 12-mint Solana RPC scanner, non-custodial mainnet wallet creation, and interactive Telegram companion |

---

## What Is Live Today vs. Paper Sandbox

Kedge is built on radical honesty. Every claim below is mapped to a test, source file, or on-chain transaction in [`CLAIMS.md`](CLAIMS.md) (including what is *not* yet built or proven):

| Component | Current Status | Details |
|---|---|---|
| **Per-asset pricing, close ratio `k`, LTV limits, interest, Earn Pool math & rules `R1`–`R13`** | **Live** | Runs on real True Markets market data and Hyperliquid 24/7 perpetuals |
| **Buy & liquidation quotes in Paper Sandbox** | **Live quotes, paper settlement** | Priced via live `POST /v1/gateway/quotes`; every receipt states whether a live quote or fallback estimate was used |
| **Fiat on-ramp / off-ramp sessions** | **Live Gateway API** | `POST /v1/gateway/ramps` returns live Coinbase & PayPal sessions (paper USDC balances remain simulated) |
| **Real Solana mainnet buy & liquidation sale** | **Settled on Solana mainnet** | Executed by the same engine on 2026-11-28: Buy [tx on Solscan](https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd) · Sale [tx on Solscan](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN) |
| **Non-custodial wallet creation & mainnet stock trading (`/live`)** | **Live** | Browser generates a non-extractable P-256 key (`POST /users`), funds via USDC or ramps, and executes browser-signed mainnet trades with Rule R13 protection (subject to True Markets org user cap) |
| **Read-only Solana wallet check (`/wallet` & Telegram `/wallet`)** | **Live on-chain read** | Scans all 12 curated SPL Token & Token-2022 stock mints over public Solana RPC; zero keys or custody |
| **Ask Kedge AI & `@kedgesentinel_bot` Telegram watchtower** | **Live in production** | Read-only grounded tool calling and interactive Telegram dashboard live today |
| **Public retail borrowing & USDC Earn Pool deposits** | **Paper Sandbox** | Visitors experience the exact lending & pool engine with paper funds; real-money consumer lending and public yield pools require formal lending licensing or regulated partner onboarding |

---

## How Kedge Keeps Prices & Loans Safe 24/7

Lending against tokenized stocks over a weekend has one hard engineering problem: **trustworthy pricing when Wall Street is closed.**

During our Saturday mainnet probe on **2026-11-28** ([`evidence/anchor-probe-2026-11-28.md`](evidence/anchor-probe-2026-11-28.md)):
- The on-chain `SPYX` pool price was **26.1 hours old**, while the live True Markets S&P 500 perpetual was **2 seconds old**.
- Three S&P 500 stock tokens disagreed with each other by **116 basis points (1.16%)**.
- Off-hours single-stock routing (`NVDAon`) quoted up to **68% price impact** on thin weekend liquidity.

If a lender trusts stale token pools, borrowers either get overcharged when buying or wiped out by fire-sale liquidations on Saturday night. Kedge solves this with a **dual-mode anchored price engine** (`lib/credit/anchor.ts` & `lib/price/`):

- **When NYSE is closed (nights, weekends, holidays):** Kedge prices each stock from the live 24/7 True Markets perpetual multiplied by its exact last-close ratio `k` (e.g., `SPYX / S&P 500 ≈ 0.1001`, measured dynamically at each market close — never hardcoded), cross-checked against **Hyperliquid `xyz` perpetuals**. If the perp is older than **120 seconds** (`R1`) or the two perpetual venues disagree by more than **25 bp** (`R2`), new loans and liquidations pause automatically.
- **When NYSE is open:** Kedge uses the stock token's own fresh price, verified by a **3-source open-market quorum** (`perp-implied + primary tracker + secondary trackers`). If a single third-party wrapper drifts, Kedge quarantines the outlier cleanly instead of halting the whole platform — while still halting (`R11`) if primary sources diverge by more than **50 bp**.
- **Repaying always works:** Even when pricing pauses during an oracle anomaly, borrowers can always repay their loan and unlock their shares.

---

## Multi-Asset Risk Tiers & Safety Rules (`R1`–`R13`)

Not all stocks behave the same over a weekend. Kedge enforces explicit, code-driven risk tiers in [`lib/credit/catalog.ts`](lib/credit/catalog.ts):

| Tier | Assets | Max Borrow Limit (Open / Closed) | Sale Line (Liquidation) | Target LTV After Trim | Borrow APR | 24/7 Pricing Anchor |
|---|---|---:|---:|---:|---:|---|
| **Tier 1 · US Treasury** | `SGOVX` | 70% / Open only | 80% | 65% | 7.5% | Spot point (buy & hold 24/7; credit open hours only) |
| **Tier 2 · Indices & Gold** | `SPYX`, `GLDX` | 50% / 35% | 70% | 50% | 9.0% | `SP500` / `GOLD` perps × close ratio `k` |
| **Tier 3 · Blue-Chip Tech** | `NVDAX`, `AAPLX`, `MSFTX`, `AMZNX`, `GOOGLX`, `METAX` | 40% / 25% | 65% | 45% | 10.5% | Single-stock 24/7 perps × close ratio `k` |
| **Tier 3B · High-Beta** | `TSLAX`, `COINX`, `PLTRX` | 30–35% / 20% | 60% | 40% | 11.5–12.0% | Single-stock 24/7 perps × close ratio `k` |
| **Tier 4 · Buy & Hold Only** | 2,000+ other Solana stocks | 0% (Buy & Hold) | — | — | — | Live Gateway catalog; refused for weekend credit |

### Automatic Safety & Refusal Rules (`R1`–`R13`)

Every refusal has fixed, plain-English wording defined once in [`lib/credit/refusals.ts`](lib/credit/refusals.ts) and displayed live on [`/how`](https://kedge-phi.vercel.app/how):

| Category | Codes | What Kedge Enforces |
|---|---|---|
| **Pricing Protection** | `R1`, `R2`, `R11` | Pauses new loans & sales if a perp is stale (`> 120s`, **R1**), True Markets vs. Hyperliquid perps diverge (`> 25 bp`, **R2**), or primary open-market sources disagree (`> 50 bp`, **R11**). Repaying always works. |
| **Borrowing & Collateral Guardrails** | `R3`, `R4`, `R6`, `R7`, `R10` | Blocks loans over closed-market (**R3**) or open-market (**R4**) LTV limits, enforces **No Leverage** so borrowed USDC can never buy more stocks (**R6**), locks pledged shares until repaid or liquidated (**R7**), and enforces a `$0.10` minimum loan (**R10**). |
| **Execution & Pool Liquidity Guards** | `R5`, `R8`, `R9`, `R12`, `R13` | Blocks **fire-sale liquidations** more than 1.5% under fair value (**R5**), blocks **overpriced stock buys** more than 1.5% above fair value (**R13**), pauses new loans if the **Earn Pool** lacks available USDC (**R12**), and guards house book capacity & pilot caps (**R8**, **R9**). |

---

## System Architecture & True Markets Gateway Integration

```mermaid
flowchart LR
    USER["User Browser (Next.js 16 + WebCrypto P-256)"] --> API["Next.js Route Handlers"]
    TG["Telegram (@kedgesentinel_bot)"] --> API
    CRON["GitHub Actions (Every 5 min)"] --> API

    API --> CREDIT["lib/credit (Pure Engine: Tiers, Anchor, LTV, Interest, Liq, R1-R13)"]
    API --> PAPER["lib/paper (Multi-Asset Ledger, Trade, Earn Pool, Stress Test)"]
    API --> AI["lib/ai (Read-Only Tools + Numeric Grounding Guard)"]
    API --> WALLET["lib/wallet (12-Mint Solana RPC Scanner)"]

    CREDIT --> PRICE["lib/price (Per-Asset Close Ratio k + 3-Source Quorum)"]
    PAPER --> GW["lib/gateway (Typed Zod Client + TM-On-Behalf-Of)"]
    API --> GW

    GW --> TM["True Markets Gateway API"]
    PRICE --> TM
    PRICE --> HL["Hyperliquid xyz 24/7 Perps"]
    WALLET --> SOL["Solana Mainnet RPC"]
    PAPER --> DB["Neon Postgres (Drizzle ORM)"]
```

### True Markets Gateway Endpoints Wired (8 Surfaces)

Every user-scoped request sends `TM-On-Behalf-Of` and strictly validates responses with `zod`. See [`docs/GATEWAY-NOTES.md`](docs/GATEWAY-NOTES.md) for **22 field notes** documenting real Gateway behaviors discovered during development.

| Gateway Endpoint | Purpose in Kedge | Implementation |
|---|---|---|
| `POST /v1/auth/api-key/token` | ES256 organization JWT minting, cached and auto-refreshed on 401 | [`lib/gateway/auth.ts`](lib/gateway/auth.ts#L28) |
| `GET /v1/gateway/assets` | Live search across 2,000+ Solana stock listings on `/markets` | [`lib/gateway/assets.ts`](lib/gateway/assets.ts#L5), [`app/api/markets/route.ts`](app/api/markets/route.ts#L14) |
| `GET /v1/defi/market/prices/history/point` | Timestamped perpetual & spot prices for per-asset anchors and close ratios `k` | [`lib/price/marketdata.ts`](lib/price/marketdata.ts#L15), [`lib/price/service.ts`](lib/price/service.ts#L36) |
| `POST /v1/gateway/quotes` | Live buy/sell quotes on `/markets` (Rule R13) and liquidation quotes (Rule R5) | [`lib/gateway/quotes.ts`](lib/gateway/quotes.ts#L5), [`lib/paper/service.ts`](lib/paper/service.ts#L34) |
| `POST /v1/gateway/ramps` | Live Coinbase & PayPal fiat on-ramp and off-ramp sessions | [`lib/gateway/ramps.ts`](lib/gateway/ramps.ts#L15), [`app/api/ramps/route.ts`](app/api/ramps/route.ts#L10) |
| `POST /v1/account/organizations/{org}/users` | Non-custodial Solana wallet creation with browser-held P-256 key | [`lib/gateway/users.ts`](lib/gateway/users.ts#L9), [`app/api/live/wallet/route.ts`](app/api/live/wallet/route.ts), [`lib/signer/browser.ts`](lib/signer/browser.ts) |
| `GET /v1/gateway/balances` | Real on-chain USDC + stock balances on `/live` and no-leverage enforcement | [`lib/gateway/balances.ts`](lib/gateway/balances.ts#L6), [`app/api/live/wallet/route.ts`](app/api/live/wallet/route.ts) |
| `POST /v1/gateway/orders`, `/execute`, `/status` | Browser-signed mainnet buy/sell on `/live` (with R13 check) & mainnet liquidation sale | [`lib/gateway/orders.ts`](lib/gateway/orders.ts#L9), [`app/api/live/order/prepare/route.ts`](app/api/live/order/prepare/route.ts), [`app/api/live/order/execute/route.ts`](app/api/live/order/execute/route.ts) |

---

## Grounded AI (`Ask Kedge`) & Telegram Watchtower

### Ask Kedge — An Assistant That Cannot Make Up Numbers
- Powered by OpenRouter tool calling (`openai/gpt-4.1-mini`, fallback `anthropic/claude-haiku-4.5`) in [`lib/ai/ask.ts`](lib/ai/ask.ts) over **7 strictly read-only tools** in [`lib/ai/tools.ts`](lib/ai/tools.ts): `getAnchor`, `previewLoan`, `stressLoan`, `myLoans`, `getPoolStats`, `explainRefusal`, and `draftLoan`.
- **Numeric Grounding Guard ([`lib/ai/ground.ts`](lib/ai/ground.ts)):** Every dollar amount, percentage, decimal, or number `>= 100` in the assistant's reply must appear verbatim in a tool output or the user's question. If a reply invents a figure, Kedge retries once and otherwise falls back directly to verified tool output.
- Ask Kedge can pre-fill a loan draft on `/borrow`, but **cannot** open loans, trade, repay, or move funds.

### Kedge Sentinel (`@kedgesentinel_bot`) — Non-Custodial 24/7 Watchtower
- Interactive Telegram dashboard with inline buttons, monospace status cards, visual LTV gauges, and **1-tap linking** between Telegram and `/settings` via HMAC-signed tokens.
- Supports `/menu`, `/price <SYMBOL>`, `/pool`, `/status`, `/wallet <SOLANA_ADDR>` (scans all 12 stock mints), and `/ask <question>`.
- Automatically alerts linked borrowers during the 5-minute risk engine tick when a loan approaches its sale line — while holding **zero private keys** and never executing transactions inside chat.

---

## What's Next (Product & Scale Roadmap)

Kedge already proves that 24/7 perp-anchored stock trading, multi-asset stock-backed credit, and two-sided USDC lending work end-to-end on True Markets Gateway. Here is our clear, staged path from today's hybrid build to a production-scale global fintech product:

### Phase 1 · Frictionless Security & Public Mainnet Access (Near-Term)
- **Passkey (`WebAuthn`) signing & cross-device recovery:** Upgrade browser-local IndexedDB P-256 keys to hardware-backed biometric Passkeys (Face ID / Touch ID / Windows Hello) so users can sign seamlessly across phone and laptop without risking browser-storage loss.
- **Full Solana transaction payload decoding before signing:** Extend `lib/signer/verify.ts` and `lib/signer/browser.ts` to decode and assert exact Solana transfer/swap instructions inside unsigned Turnkey payloads (beyond digest, asset, quantity, and price checks).
- **Production True Markets organization quota:** Raise the Gateway organization user limit above 5 users so any investor in a supported jurisdiction can create a real non-custodial wallet and trade tokenized stocks on `/live` immediately.
- **Automated 5-minute production risk ticks:** Activate continuous production cron ticks (`KEDGE_URL` + `OPERATOR_SECRET` secrets in GitHub Actions) for uninterrupted 24/7 Sentinel alerts and live liquidation monitoring.

### Phase 2 · Real-Money Credit Pilot & Regulated Lending
- **On-chain funded lending book (invited beta):** Seed a dedicated USDC lending book above Gateway's ~$5 transfer minimum, converting paper ledger flows into real on-chain USDC disbursements and repayments for an allowlisted beta group.
- **Real Monday-open gap validation:** Observe and publish live weekend-gap performance data across real borrower wallets to validate our risk-tier LTV buffers (`20%–35%` closed-market limits) against live market stress.
- **Licensing & compliant Earn Pool:** Complete digital-lender registration (such as FCCPC registration for a Nigerian retail launch) or partner with a licensed credit issuer to open real-money retail borrowing and compliant USDC saver yield — alongside exploring audited non-custodial Solana escrow vaults for global on-chain liquidity.
- **Depth-aware institutional liquidation routing:** Because Gateway quotes currently flatten across order sizes (~17 bp difference from 1 to 2,000 shares), integrate multi-venue order-book depth checks and TWAP/chunked liquidation execution before scaling to larger credit lines.

### Phase 3 · Embedded Credit & Ecosystem Distribution
- **"Borrow with Kedge" B2B2C SDK for Gateway apps:** Expose Kedge's credit engine and UI widgets as a drop-in SDK so *any* wallet or stock app built on True Markets Gateway can place a **"Borrow"** button right next to **"Sell"**.
- **Broader collateral universe & automated loan health:** Add newly launched 24/7 perp-backed equities and international ETFs to the risk catalog, support automated recurring repayment or dividend sweep toward loan interest, and enable 1-tap collateral top-ups directly from mobile push notifications.

---

## Run Locally & Verify

### Prerequisites
- Node.js 20+
- PostgreSQL database (e.g., [Neon](https://neon.tech))
- True Markets Gateway organization key (optional for running unit tests; required for live Gateway quotes/ramps/orders)

### Setup

```bash
npm install
cp .env.example .env.local
# Fill in TM_KEY_ID, TM_PRIVATE_KEY_JWK, DATABASE_URL, KEDGE_MASTER_SECRET, OPERATOR_SECRET, OPENROUTER_API_KEY
npx drizzle-kit push
npm run dev
```

### Verification Suite

```bash
npm test            # 196 unit tests pass across 18 suites (18 integration tests skip without DB + TM key)
npm run typecheck   # Strict TypeScript check (tsc --noEmit)
npm run build       # Next.js 16 production build
node scripts/secret-scan.mjs  # Confirms zero secrets leak into the client bundle
```

### Tech Stack
**Next.js 16** · **React 19** · **TypeScript** · **Tailwind CSS v4** · **shadcn/ui** · **Motion** · **Drizzle ORM** · **Neon Postgres** · **Zod** · **`@noble/curves`** · **Vitest**

---

## Repository Map & Build History

```text
app/            Pages (Home, Markets, Borrow, Earn, Loan Detail, Live Wallet, Login, Activity, How, Wallet Check, Settings) + API routes
components/     App UI components and shadcn-based design system in components/ds/
lib/credit/     Pure credit engine: 12-asset catalog, risk tiers, anchor, LTV limits, interest, liquidation, buy guard, refusals (R1-R13), state machine
lib/paper/      Multi-asset paper ledger, trading, Earn Pool math, stress-test simulator, sweep
lib/ai/         OpenRouter tool-calling loop, 7 read-only tools, numeric grounding verifier
lib/gateway/    Typed True Markets Gateway client (auth, assets, quotes, orders, balances, ramps, users)
lib/price/      Per-asset market data, Hyperliquid cross-check, dynamic close ratio k, 3-source quorum
lib/signer/     Browser WebCrypto non-extractable P-256 signer, DER/Turnkey stamp builder, pre-sign order verifier
lib/telegram/   Kedge Sentinel interactive Telegram watchtower bot, inline menus, and 1-tap link tokens
lib/wallet/     Read-only public Solana RPC scanner for all 12 supported SPL Token & Token-2022 stock mints
docs/           True Markets Gateway field notes (GATEWAY-NOTES.md) and live UI screenshots (docs/ui/shots-v5/)
evidence/       Recorded mainnet probes, quotes, and 2026-11-28 Solana buy & liquidation settlement artifacts
tests/          196 unit tests + 18 integration tests across 21 test files
```

### Build History
- **v1 (2026-11-28 – 2026-11-29):** Pure credit engine, SPYX perpetual anchor, hand-built P-256 Turnkey stamper & verifier, True Markets Gateway integration, and verified mainnet buy & liquidation sale on Solana.
- **v2 (2026-12-09):** Multi-feature paper accounts running on the exact credit engine, dynamic close ratio `k`, `R11` open-market disagreement guard, Monday-open stress tester, grounded `Ask Kedge` AI assistant, and read-only Solana wallet check.
- **v3 (2026-12-10):** 12-asset 3-tier credit catalog + 2,000+ Gateway stock search, `/markets` with Anchored Buy Price Guard (`R13`), partial-pledge **Smart pledge** loans, two-sided `/earn` USDC liquidity pool (`R12`), live Coinbase/PayPal Gateway ramps, passwordless non-custodial Solana wallet onboarding & browser-signed mainnet trading (`/live`, `/login`), 3-source oracle outlier quorum, 12-mint Solana wallet scanning, plain-English `/how` guide, and the interactive **Kedge Sentinel** Telegram watchtower (`@kedgesentinel_bot`).
- **Demo Materials:** 2-minute v3 script in [`demo/script-v3.md`](demo/script-v3.md) and v1 mainnet video cut in `demo/out/kedge-demo.mp4`.

---

Built by **Mustapha Fadhlullah**, independent security researcher — for the True Markets *"Call for Builders: Build the Next Fintech App"* (DevSpot #91).
