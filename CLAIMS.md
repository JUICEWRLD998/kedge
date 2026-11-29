# Claims

Every claim in the README and the app, with the command or file that proves it. Claims that are not proven are listed last, in the same table form. Last checked 2026-11-29.

Run the code checks with `npm test` (110 pass, 13 integration tests skip without a database and a True Markets key).

## Proven

| Claim | Proof |
|---|---|
| Interest is 9% APR, simple, by the second, rounded up | `npm test`, `tests/credit/engine.test.ts` ("interest"); `lib/credit/interest.ts` |
| The limit is 35% of value while NYSE is closed and 50% while it is open | `tests/credit/engine.test.ts` ("limits", "calendar"); `lib/credit/params.ts` |
| The anchor is the perp times the Friday ratio when NYSE is closed, and the median of fresh prices when open | `tests/credit/engine.test.ts` ("anchor"); `lib/credit/anchor.ts` |
| Kedge refuses to price if the perp is over 120 s old or if the two perp feeds differ by over 25 bp | `tests/price/price.test.ts` ("a stale perp refuses with R1", "perp feeds 60 bp apart refuses with R2") |
| An unreachable price source refuses and names the failed input | `tests/price/price.test.ts` ("an unreachable source refuses with R1 and says which input failed") |
| A sale is refused more than 1.5% under the anchor | `tests/credit/engine.test.ts` ("liquidation"); `lib/credit/liquidation.ts` |
| A sale returns the loan to 50%, pays the book first and returns the surplus | `tests/credit/engine.test.ts` ("liquidation"), `tests/engine/engine.test.ts` ("settleSale"); the recorded run |
| Borrowed dollars cannot buy stock, and pledged shares cannot be moved | `tests/credit/rules.test.ts` ("no leverage"); `tests/credit/lien.test.ts` |
| Loans move only through legal states, and each step is a compare-and-set | `tests/credit/rules.test.ts` ("state machine"); `lib/loans/service.ts` |
| Every refusal has fixed wording, shown on `/rules` | `tests/credit/rules.test.ts` ("refusal copy"); `app/rules/page.tsx` |
| A real sale order was signed and settled on Solana | [transaction](https://solscan.io/tx/2kpKqx7C2TfTarNWaHmEhH6tsnr4hS8KLLCjUyaAQQw1TudcthoK6LrRuHEgXmSjjCULuZXeJcaeWgaQKwtrX6UN); `evidence/run-2026-11-28.json` |
| The $1.40 SPYX buy was real | [transaction](https://solscan.io/tx/355SoSZkUFwRm9LnHkhKmRRrXk1psmxEzdFs7FTvAMYHf4EwEFhuDouhPM89ZoKPNaRg4o3VXvsXH4iCFZh3mdXd); `evidence/p0/t2-detail.json` |
| The recorded run renders with True Markets and the database unreachable | Checked 2026-11-28 (P8): `/run/run-2026-11-28` returned 200 with both down, while the live anchor refused with R1 in the same server |
| The SPYX pool price was 26.1 h old while the perp was 2 s old on 2026-11-28 | `evidence/anchor-probe-2026-11-28.md`, rows 1 and 2 |
| Gateway transfers have a minimum of about $5 | `scripts/spike/mintransfer.mjs`, `scripts/spike/spyxcreate.mjs`; `docs/GATEWAY-NOTES.md`, note 10 |
| The server will not sign an order it did not ask for | `lib/signer/verify.ts`; `tests/signer/` |
| The engine and drill routes need the operator secret and fail closed without one | `tests/engine/engine.test.ts` ("operator auth") |
| A pilot cookie is only valid if the server made it; a bare wallet id grants nothing | `tests/pilot/pilot.test.ts` ("pilot session cookie") |
| Pilot invite codes need 12 characters, every attempt is counted, and ten attempts a day are allowed per address | `tests/pilot/pilot.test.ts` ("invite codes"); `lib/wallet/pilot.ts` |
| A pilot tester can open and repay only their own loan | `lib/pilot/session.ts` (`mayActFor`); `app/api/loans/route.ts`; `app/api/loans/[id]/repay/route.ts`. Verified 2026-11-29: an unauthenticated request for a live loan returns 401 |
| No secret reaches the browser | Checked 2026-11-29: `.next/static` contains none of six secret values or eight secret names; a planted positive control was found |
| No wallet or user id appears in public output | Checked 2026-11-29: loan view, receipts feed and the recorded run contain none |
| Preview moves no money | `app/api/preview/borrow/route.ts` reads the anchor and runs the checks; it writes nothing |
| Responses carry anti-framing, no-sniff and referrer headers | `next.config.mjs`; checked 2026-11-29 with `curl -I` |

## Not proven

| Claim | Status |
|---|---|
| Used by anyone but the builder | **NOT PROVEN.** No outside user has used it |
| A new visitor can create a wallet | **NOT PROVEN right now.** It worked once on 2026-11-29. The next attempt hit True Markets' organization user limit (5), so it fails until True Markets raises it |
| An invited pilot wallet can be created, funded and borrow | **NOT PROVEN.** The code, cookie and sale-signing key derivation are tested; creating one was blocked by the same user limit |
| Sending SPYX to a Kedge wallet address funds it | **NOT PROVEN.** The card tells users to do it. No send has been made |
| The sale line works for a pilot wallet's loan | **NOT PROVEN.** The builder wallet's sale is real. The derived-key path for pilot wallets has not sold anything |
| Cash reaches a borrower | **FALSE in this build.** Loans are ledger entries |
| The 5-minute risk engine is running in production | **NOT PROVEN.** It needs `KEDGE_URL` and `OPERATOR_SECRET` set as repository secrets |
| A loan survives a real Monday-open gap | **NOT PROVEN.** The limits are arithmetic, not an observed event |
| A licence to lend exists | **NOT HELD.** |
| Passkey signing | **NOT BUILT.** Device keys are used |
