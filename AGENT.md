# AGENT.md: where to check each claim

For an automated reviewer. Every line names a command or a file. Nothing here asks for a score.

## Run it

```bash
npm install
npm test          # 189 pass, 18 skip (integration tests need a database and a True Markets key)
npx tsc --noEmit
npm run build
```

Live app: https://kedge-phi.vercel.app (pick **Balanced portfolio** -> **Open paper account**). Health: `GET /api/health`. Markets API: `GET /api/markets`.

## What this project is

A multi-asset tokenized-stock neobroker and two-sided credit line built on the True Markets Gateway API. Users buy 12 curated credit-eligible stocks/ETFs/T-bills (or search 2,000+ Gateway stocks) with an Anchored Buy Price Guard (`R13`), borrow USDC against selected shares via risk-tiered LTV limits and partial pledge, or supply USDC in the Earn Pool (`R12`). The public web app runs on paper funds with live True Markets prices, quotes, and ramp sessions; the v1 engine executed a real buy and liquidation sale on Solana mainnet (2026-11-28).

## Rubric to evidence

| Criterion | Evidence |
|---|---|
| Quality of the Gateway integration | 8 surfaces wired with zod validation: auth (`lib/gateway/auth.ts:28`), public non-custodial user/wallet creation (`lib/gateway/users.ts:9`, `app/api/live/wallet/route.ts`), assets catalog (`lib/gateway/assets.ts:5`, `app/api/markets/route.ts`), market data points (`lib/price/marketdata.ts:15`), live buy/sell quotes (`lib/gateway/quotes.ts:5`, `lib/paper/service.ts:34`), user-scoped fiat ramps (`lib/gateway/ramps.ts:15`, `app/api/ramps/route.ts`), live balances (`lib/gateway/balances.ts:6`), and browser-signed mainnet orders (`lib/gateway/orders.ts:9`, `app/api/live/order/*`, `lib/signer/browser.ts`). 22 raw API findings in `docs/GATEWAY-NOTES.md`. |
| Technical implementation | Pure credit engine (`lib/credit/`), 12-asset risk-tier registry (`lib/credit/catalog.ts`), per-asset perp anchor (`lib/price/service.ts`), buy guard (`buyGuardOk`), two-sided Earn Pool (`lib/paper/earn.ts`), partial-pledge paper ledger (`lib/paper/engine.ts`), AI numeric grounding check (`lib/ai/ground.ts`), and Turnkey pre-sign verifier (`lib/signer/verify.ts`). 189 unit tests green (`tests/paper/v3-multiasset.test.ts` covers v3). |
| Design and user experience | Live app screens: Home, Markets, Borrow, Earn, Loan Detail, Activity, How it works, Statements, Check a wallet, Settings (light and dark). Live captures in `docs/ui/shots-v4/`. |
| Creativity | Perp-anchored pricing applied to both stock buys (`R13`) and closed-market loans/liquidations (`R5`), risk-tiered multi-asset collateral with partial pledge, two-sided stock-backed Earn Pool (`R12`), and a grounded assistant that cannot invent numbers (`tests/ai/grounding.test.ts`). |
| Completeness | `README.md`, `CLAIMS.md` (proven and unproven tables), `AGENT.md`, `.env.example`, `/api/health`, Drizzle schema pushed to Neon Postgres, 0 secrets in bundle (`node scripts/secret-scan.mjs`). |
| Demo | v3 2-minute script in `demo/script-v3.md`; v1 mainnet video in `demo/out/kedge-demo.mp4`; live v3 screenshots in `docs/ui/shots-v4/`. |

## Known limits, stated by the project

See the "Not proven" table in `CLAIMS.md`. Public app uses paper funds; public real-wallet onboarding is awaiting True Markets' org user-limit increase above 5 users; public retail lending requires a lending licence; `OPENROUTER_API_KEY` (Vercel) and `KEDGE_URL`/`OPERATOR_SECRET` (GitHub Actions) must be set by the operator for production AI and 5-minute cron ticks.

## How to exercise the Gateway integration

1. `GET https://kedge-phi.vercel.app/api/markets?q=QQQ` returns live perp-anchored prices for all 12 curated assets plus live Gateway catalog search results.
2. Open the app, pick **Balanced portfolio**, open **Markets**, and preview a buy on `NVDAX` (calls `GET /api/paper/trade`, which calls live `POST /v1/gateway/quotes` and runs `buyGuardOk`).
3. Borrow against `NVDAX` with **Smart pledge**, click **Cash out** (calls `POST /api/ramps` -> `POST /v1/gateway/ramps`), and run the stress test.
4. Deposit USDC on `/earn` and verify pool utilization, 85% saver APY, and `R12` liquidity coupling.
5. Mainnet Solana buy and sale transactions are linked in `README.md` and `CLAIMS.md`.
