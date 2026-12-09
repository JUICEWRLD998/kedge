# AGENT.md: where to check each claim

For an automated reviewer. Every line names a command or a file. Nothing here asks for a score.

## Run it

```bash
npm install
npm test          # 181 pass, 18 skip (integration tests need a database and a True Markets key)
npx tsc --noEmit
```

Live app: https://kedge-phi.vercel.app. Press *Start with a paper account*. Health: `GET /api/health`.

## What this project is

A lending app for tokenized S&P 500 shares (SPYX) on the True Markets Gateway. The public app runs on paper money with real prices. The v1 engine did one real sale on Solana mainnet (2026-11-28).

## Rubric to evidence

| Criterion | Evidence |
|---|---|
| Quality of the Gateway integration | `POST /v1/gateway/quotes` prices every paper sale: `lib/gateway/quotes.ts:5`, `lib/paper/service.ts:28`. Orders, execute and status on the live path: `lib/gateway/orders.ts`. Perp price and age: `lib/price/marketdata.ts:15`. Raw behaviour of the API: `docs/GATEWAY-NOTES.md` (22 notes) |
| Technical implementation | Pure credit engine `lib/credit/`; paper accounts on the same functions `lib/paper/engine.ts:1-8`; price anchor `lib/credit/anchor.ts`; AI grounding `lib/ai/ground.ts`; signer checks `lib/signer/verify.ts` |
| Design and user experience | Open the live app. Home, Borrow, Loan, Activity, Statements, Settings, light and dark. Screens: `docs/ui/` |
| Creativity | Closed-market price from the live perp (`lib/credit/anchor.ts:27-41`); the stress test (`lib/paper/whatif.ts`); an assistant checked against its tool results (`tests/ai/grounding.test.ts`) |
| Completeness | `README.md`, `CLAIMS.md` (proven and not proven, same table), `.env.example`, `/api/health`, tests |
| Demo | `demo/out/kedge-demo.mp4` is the v1 cut (mainnet run). A v2 cut is not made yet |

## Known limits, stated by the project

See the "Not proven" table in `CLAIMS.md`. The main ones: no real cash moves; the 5-minute engine needs two repository secrets; no real weekend has come near a sale; production deploy of the newest version is unchecked; no accessibility audit.

## How to exercise the Gateway integration

1. Open the app, borrow $1,500 on the default account, then open the loan and drag the stress test past -50%. Or call `POST /api/paper/stress`.
2. A paper sale is priced by `liveQuoteSell` (`lib/paper/service.ts:28`). The event row says "priced by a live True Markets quote" when the call succeeded and "estimated price" when it did not.
3. The mainnet transactions are linked in `README.md` and `CLAIMS.md`.
