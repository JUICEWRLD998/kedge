# Kedge demo brief

- **Name:** Kedge
- **One-liner:** Borrow against your S&P 500 shares, even on a Sunday, without selling them.
- **User:** someone whose savings sit in tokenized S&P 500 shares (SPYX) in a True Markets Gateway wallet and who needs cash.
- **Problem:** the only way to get cash is to sell. Nobody can safely lend against stock tokens while NYSE is closed, because the token's last trade can be a day or two old (live on 2026-11-29: Ondo SPY token last pool trade 44 h old; the S&P 500 perp 2 s old; `evidence/anchor-probe-2026-11-28.md` measured 26.1 h vs 2 s).
- **How it works:** when NYSE is closed, Kedge prices SPYX from the live S&P 500 perp times the Friday-close ratio, cross-checked against Hyperliquid. It lends up to 35% closed / 50% open, charges 9% APR by the second, and sells only at the 70% sale line, back to 50% (`lib/credit/params.ts`).
- **Signature moment:** the loan opens and "You owe" ticks up by the second, while the shares stay in the wallet.
- **Demo beats (live preview, deployed app):**
  1. Pricing: "How SPYX is priced" shows the token's last trade about two days old, marked "NYSE closed", and the perp seconds old, "Used".
  2. Limit and refusal: $1,900 holding gives a $665.00 limit (35%). Asking for $900 is refused by the server with R3 and its reason.
  3. Borrow and repay: Max, Borrow $665.00, the loan opens, then Repay, and the shares are released.
- **What is real:** live prices and the server's rule checks on every preview. The recorded run on the builder's own wallet (`/run/run-2026-11-28`): a real SPYX sale order through the Gateway, settled on Solana (Solscan link). Loans are ledger entries; no cash is sent (the preview says "nothing is lent").
- **Sponsor tech:** True Markets Gateway (market data, quotes, orders, Turnkey-signed sale).
- **Event video rules:** DevSpot #91 states no length cap in the intake; 120 s default. "Do not fabricate demo activity" (rules §7): the preview is labelled, the sale is a recorded real run.
- **UNVERIFIED:** none spoken. Ages shown live change minute to minute; the voice says "almost two days" and "seconds", which hold until NYSE opens Monday 14:30 UTC.
