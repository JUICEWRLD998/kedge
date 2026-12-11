# Claims

Every claim in the README and the app, with the command or file that proves it. Claims that are not proven are listed last, in the same form. Last checked 2026-12-11.

Run the code checks with `npm test`: 196 pass, 18 integration tests skip without a database and a True Markets key.

## Proven

| Claim | Proof |
|---|---|
| Interest is 9% APR, simple, by the second, rounded up | `tests/credit/engine.test.ts` ("interest"); `lib/credit/interest.ts` |
| The limit is 35% while NYSE is closed and 50% while it is open | `tests/credit/engine.test.ts` ("limits", "calendar"); `lib/credit/params.ts` |
| Closed market: the price is the perp times the close ratio. Open: SPYX's own price when fresh, else the median of fresh sources | `tests/credit/engine.test.ts` ("anchor"); `lib/credit/anchor.ts:27` |
| Lending pauses if the perp is over 120 s old (R1), the two perp feeds differ by over 25 bp (R2), or fresh sources disagree while NYSE is open (R11) | `tests/price/price.test.ts`; `tests/credit/engine.test.ts` ("inputs 80 bp apart refuse with R11") |
| The close ratio `k` is measured at each NYSE close, not hardcoded | `lib/price/service.ts:18-27` (cache keyed by the last close); `tests/price/price.test.ts` |
| An unreachable price source refuses and names the failed input | `tests/price/price.test.ts` ("an unreachable source refuses with R1 and says which input failed") |
| A sale is refused more than 1.5% under the anchor | `tests/credit/engine.test.ts` ("liquidation"); `lib/credit/liquidation.ts` |
| A sale returns the loan to 50% and gives back the surplus | `tests/credit/engine.test.ts` ("liquidation"); `tests/paper/engine.test.ts` ("paper liquidation at a shocked price") |
| Paper loans use the same credit functions as live loans | `lib/paper/engine.ts:1-8` imports `lib/credit/{params,interest,ltv,origination,refusals,liquidation,state}`; `tests/paper/engine.test.ts` |
| A paper account opens with $1,000, $5,000 or $25,000 of SPYX at the live price, at most 5 open loans, 20 new accounts per network per day | `lib/paper/service.ts:51,76-86`; `lib/paper/engine.ts:15` |
| A paper sale is priced by a live True Markets sell quote, and falls back to an estimate that the receipt labels | `lib/paper/service.ts:28-47`; receipts show `source` (`gateway-quote` or `estimated`) in `components/app/EventRow.tsx` |
| The stress test uses today's price and the same rules, and writes nothing | `lib/paper/whatif.ts` (`runStress`); `tests/paper/replay.test.ts` |
| Every figure in an AI answer appears in a tool result or the user's question; otherwise the answer is retried once, then replaced by the tools' own text | `lib/ai/ground.ts`, `lib/ai/ask.ts`; `tests/ai/grounding.test.ts` (10 recorded live answers plus planted bad figures), `tests/ai/ask.test.ts` |
| The AI has read-only tools and cannot open, repay or move a loan | `lib/ai/tools.ts` (the tool list; `draftLoan` returns a draft only); `tests/ai/ask.test.ts` ("draftLoan surfaces a draft ... and nothing else") |
| The AI is limited to 40 questions per account and 120 per network per day | `lib/ai/limit.ts` |
| Notifications, monthly statement figures and the CSV are computed from the account's events, exactly | `lib/app/notices.ts`, `lib/app/statement.ts`; `tests/app/p6.test.ts` |
| The wallet check reads all 12 supported Solana stock mints over public RPC and fails visibly when the network does | `lib/wallet/solana.ts` (`catalogBalances`, `spyxBalance`); `tests/wallet/solana.test.ts`; checked live 2026-12-09: an address holding 3.9273 SPYX returned $2,837.68 value and a $993.18 limit |
| The newest build is deployed | Checked 2026-12-09: production `/api/health` returned `sha 9f397fb`, the P6/P7 merge, and `/settings`, `/statements`, `/wallet`, `/how`, `/activity` returned 200 |
| `/api/health` reports the seconds since the last engine tick | `app/api/health/route.ts`; `lib/engine/tick.ts` writes a row per tick |
| No secret is in the built browser bundle | `node scripts/secret-scan.mjs` after `next build`: 25 files, 0 hits, planted control detected (2026-12-09) |
| Borrowed dollars cannot buy stock, and pledged shares cannot be moved (live path) | `tests/credit/rules.test.ts` ("no leverage"); `tests/credit/lien.test.ts` |
| Loans move only through legal states | `tests/credit/rules.test.ts` ("state machine"); `lib/credit/state.ts` |
| Every refusal has fixed wording, shown on `/how` | `tests/credit/rules.test.ts` ("refusal copy"); `app/how/page.tsx` |
| A real sale order was signed and settled on Solana (2026-11-28) | [transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN); `evidence/run-2026-11-28.json` |
| The $1.40 SPYX buy was real | [transaction](https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd); `evidence/p0/t2-detail.json` |
| The SPYX pool price was 26.1 h old while the perp was 2 s old on 2026-11-28 | `evidence/anchor-probe-2026-11-28.md`, rows 1 and 2 |
| Gateway transfers have a minimum of about $5; a quote needs `TM-On-Behalf-Of`; the quote has no id and is not depth-aware | `docs/GATEWAY-NOTES.md` notes 10, 20, 21; `evidence/p0-v2-b-quote-sell.json` |
| The server will not sign an order it did not ask for | `lib/signer/verify.ts`; `tests/signer/` |
| The engine and drill routes need the operator secret and fail closed without one | `tests/engine/engine.test.ts` ("operator auth") |
| Multi-asset 3-tier credit catalog enforces per-asset LTV, APR, partial pledge, and open-only SGOVX | `lib/credit/catalog.ts`; `tests/paper/v3-multiasset.test.ts` |
| Anchored Buy Price Guard (R13) blocks buys >1.5% above the live perp anchor | `lib/credit/catalog.ts` (`buyGuardOk`); `lib/paper/service.ts` (`tradeAsset`); `tests/paper/v3-multiasset.test.ts` |
| Two-sided Earn Pool computes 85% saver APY, blocks loans when short (R12), and prevents bank-run withdrawals | `lib/paper/earn.ts`; `app/api/paper/earn/route.ts`; `tests/paper/v3-multiasset.test.ts` |
| Public non-custodial Live Wallet onboarding creates real Solana wallets via `POST /users` with browser non-extractable P-256 keys (`extractable: false`) and signs real orders locally after SHA-256 digest & R13 guard verification | `lib/signer/browser.ts`; `app/api/live/wallet/route.ts`; `app/api/live/order/prepare/route.ts`; `app/api/live/order/execute/route.ts`; `tests/signer/browser.test.ts` |
| Gateway fiat on/off-ramps wired via `POST /v1/gateway/ramps` (scoped to the user's own Live Wallet when connected) | `lib/gateway/ramps.ts`; `app/api/ramps/route.ts` |
| Kedge Sentinel Telegram bot delivers non-custodial read-only commands (`/price`, `/pool`, `/wallet`, `/status`, `/ask`) and 5-minute risk alerts with zero key custody | `lib/telegram/bot.ts`; `app/api/telegram/webhook/route.ts`; `app/api/engine/tick/route.ts`; `tests/telegram/bot.test.ts` |
| Ask Kedge works live in production with grounded figures | Checked live 2026-12-11 on `https://kedge-phi.vercel.app`: answered NVDAX weekend limit (`25%`) and live Earn Pool liquidity (`$250,400.00` total, `$246,655.54` available) matching tool output exactly (`docs/ui/shots-v5/12-ask-kedge.png`) |
| Responses carry anti-framing, no-sniff and referrer headers | `next.config.mjs`; checked with `curl -I` on 2026-11-29 |

## Not proven

| Claim | Status |
|---|---|
| The 5-minute risk engine is running in production | **NOT PROVEN.** `tick.yml` skips with a warning until `KEDGE_URL` and `OPERATOR_SECRET` are set as repository secrets. Production `/api/health` reported `lastTickAgeS: 58479` on 2026-12-11 |
| Used by anyone but the builder | **NOT PROVEN.** No outside user has used it |
| A loan survives a real Monday-open gap | **NOT PROVEN.** The limits are arithmetic. No real weekend since 2026-08-11 fell more than 0.52% (`evidence/p0-v2.md`) |
| The sale line works for any wallet but the builder's | **NOT PROVEN.** Only the builder's wallet has had a real sale |
| Real cash reaches a borrower | **FALSE.** Paper loans are ledger entries; v1 live loans were ledger entries too |
| The public app lends real money | **NOT BUILT, by design.** No licence to lend is held |
| The AI is right about anything beyond the numbers the tools return | **NOT CLAIMED.** The check covers figures, not advice or reasoning |
| The app works for a screen reader and meets WCAG AA | **NOT TESTED.** No Lighthouse or screen-reader pass has been run |
| Passkey signing | **NOT BUILT.** |
