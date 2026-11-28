> **Superseded 2026-11-28** by `UI_V2_PLAN.md`. The draft-gauge direction below was rejected as a concept piece; kept for history.

# Kedge art direction sheet (ui-studio phase 1, 2026-11-28)

Every UI decision in P9 is checked against this page. If the screen and the sheet disagree, the screen is fixed.

## 1. Subject, audience, the one job of each screen

Kedge lends dollars against tokenized S&P 500 shares (SPYX) that stay in the borrower's own True Markets Gateway wallet.
The audience is a Gateway user who needs cash on a Saturday and does not want to sell, plus a hackathon judge who has 60 seconds.

| Route | Its one job |
|---|---|
| `/` Borrow (hero) | Show how much you can borrow against your shares right now, and let you take it in one press |
| `/loan/[id]` Loan | Show what you owe at this second, how far you are from a forced sale, and let you repay |
| `/judges` | Let a judge check every claim in 60 seconds: live anchor, a loan on their own number, the real run |
| `/rules` | Publish every parameter, the collateral rule and each refusal in plain words |
| `/run/[id]` | Show the recorded mainnet run, read-only, with its Solscan links |

## 2. The world

Kedge is a sailing word: you drop a small anchor (the kedge) ahead of the boat and haul the boat forward on its line while the boat stays held.
The vocabulary for this product comes from that world and from lending:

- **Hull draft marks:** the painted numerals on a ship's bow that show how deep it sits. They are tall, condensed and stacked at fixed steps.
- **The waterline:** where the hull meets the water. More load means a deeper waterline.
- **The kedge line and the hold:** a taut line and a fixed point. Something is held in place while something else moves.
- **The lien and the pledge:** a claim on an asset that stays where it is. A clamp or bracket, not a vault.
- **The ledger and the receipt:** one line per event, timestamped. Real orders carry a transaction hash.
- **The market calendar:** NYSE open or closed, weekday or weekend limits, the age of each price.

Verbs: hold, borrow, repay, release, sell. The physics are water settling, a line pulling taut and a clamp snapping shut.

## 3. Concept sentence

**Kedge looks like the draft marks on a hull, with your loan as the waterline: the weekend limit, the weekday limit and the sale line are painted on the side of your shares, so you can see how deep you can borrow and how far you are from a forced sale before you read a word.**

A rival's lending app shows a ring gauge or a progress bar, so this sentence would not describe it. The plan's "health ring" is replaced by the draft gauge, because a ring is the default fintech widget.

## 4. Hero object: the draft gauge

It is a tall column whose full height is the dollar value of your shares at the anchor price. Painted marks sit at fixed steps (0, 10, 20 ... 70%), with the dollar amount beside each.
Three marks are named: **Weekend limit 35%**, **Weekday limit 50%** and **Sale line 70%** (coral). Water fills from the bottom up to your loan. **The waterline is the control**: you drag it to set the amount, or type the amount and the water moves.
On the Loan screen the same gauge is clamped ("held"), and the waterline creeps up as interest accrues, to 6 decimals.
The gauge is the largest object on the first viewport: at least 70% of the viewport height at 1280 and at least 360 px tall at 375.

## 5. Type, palette, depth, drawing

**Type voice.** Draft marks are painted, condensed, heavy numerals. The display face is **Archivo** (variable `wdth` 62 to 125, `wght`), used at its condensed width (75) and 700 to 800 weight for the gauge marks and the money figures. Archivo is a precise grotesk, so money still reads as exact. The text face is **IBM Plex Sans**, an institutional face with tabular figures for sentences, labels and tables. The scale is 13 / 15 / 18 / 24 / 36 / 56 / 96, and the borrow amount is 96 at 1280 (ratio 6.4 : 1 to body). Every changing number is tabular. Labels are sentence case. Nothing is all caps, and no monospace is used for labels.

**Palette (OKLCH, measured on 2026-11-28; contrast against ground)**

| Role | OKLCH | Hex | Job | Contrast on ground |
|---|---|---|---|---|
| ground | 0.175 0.022 250 | #0a121b | the sea at night, flat deep blue-black (SIGNAL DECK) | n/a |
| raised | 0.215 0.024 250 | #121b25 | panels you act on | n/a |
| line | 0.30 0.026 250 | #242e3a | hairlines in the ground's own hue | 1.37 (not text) |
| ink | 0.95 0.010 250 | #eaeff5 | primary text | 16.0 |
| muted | 0.72 0.022 250 | #9ba6b2 | secondary text | 7.5 |
| faint | 0.62 0.022 250 | ~#7f8a96 | tertiary text, 15 px and up only | about 5.0 (to be re-measured) |
| **action** | 0.82 0.13 168 | #5fdfb4 | the ONE thing you press (Borrow, Repay), focus ring | 11.6 |
| water | 0.70 0.11 232 | #4caad7 | money you borrowed (the water) | 7.4 |
| watch | 0.80 0.14 78 | #efb146 | over the limit, getting close | 10.2 |
| sale | 0.68 0.17 28 | #ef675a | the sale line, refusals | 6.2 |

ΔE76 between role hues: action/water 54, action/watch 77, action/sale 102, water/watch 97, water/sale 92 and watch/sale 50. Every pair is at least 20.
Meaning never rides on hue alone: every health state carries a word ("Safe", "Close to the limit", "Sale line") and a position on the gauge.
The action mint appears on at most three things per screen.

**Depth model: flat instrument.** Depth comes from tone steps (ground, raised, line), not shadows. The one gradient is the water, which darkens with depth and so encodes it. There is no glass, no blur and no glow.

**Drawing style: diagrammatic plus thick-stroke marks.** The gauge is the product's own data drawn large. The lien clamp is two thick-stroke brackets with round caps that draw on. There are no drawn people, no stock photos and no 3D.

## 6. Motion language

Water settles, marks are painted on, the line pulls taut and the clamp snaps shut. Controls stay crisp and never bounce.

| Object | Behaviour | Token |
|---|---|---|
| Waterline while dragged | follows the pointer, no lag | `spring.snappy` |
| Water after release or typing | rises or falls and settles with a few px of overshoot | `spring.settle` |
| Lien clamp | draws on (`pathLength`), then snaps | `ease.inOut` 320 ms, then `spring.thud` |
| Money | counts to its new value in under 800 ms | `useSpring`, tabular |
| Debt on the Loan screen | ticks every second at 6 decimals | functional |

Living detail: the anchor price ticks when `/api/anchor` refreshes every 5 s, and its age counts up. That is all.

### Signature moment: "Held" (the pledge)

```
Trigger:      press "Borrow $X" with an amount the rules accept
Beats:        t=0      anticipation: the button presses; the waterline grip retracts; the water holds still
              t=120    action: two clamp brackets draw onto the top and the bottom of the share column; a line draws
                       from the waterline across to the cash figure on the right
              t=520    impact: the clamps snap (scale 1.04 -> 1, spring.thud); the column's edge darkens one step:
                       "Held in your wallet"
              t=640    consequence 1: "Cash" counts from $0.00 to $X
              t=760    consequence 2: the first ledger row slides in ("Borrowed $X · Ledger only")
              t=900    consequence 3: the debt starts ticking at 6 decimals
              settles by 1300 ms
Eye path:     the button, then the clamps on the gauge, then the line, then the cash figure, then the ticking debt
End state:    "You borrowed $X. Your 2.6061 SPYX stay in your wallet, held. Repay any time." (aria-live polite)
Variants:     refused, where the waterline shakes (x: 0,-6,5,-3,0), the sale-red refusal sentence appears under the
              button and no clamp is drawn. The refusal has a different shape, not only a different colour.
Reduced:      crossfade straight to the end state: clamps drawn, cash at $X, the row present
Poster frame: t=700, with the clamps shut, the line taut and the cash counting
```

## 7. Three roughs (first viewport at 1280)

```
R1 gauge hard left, numbers right          R2 hull band across the top          R3 centred gauge, numbers flanking
+--------+-------------------------+       +-------------------------------+    +--------+--------+--------+
| |70 sale|  You hold $1,900 SPYX  |       | ===|====|====|====|===  band   |    | limits | GAUGE  | borrow |
| |50 wkdy|                        |       +-------------------------------+    | text   |        | $665   |
| |~~~~~~~|  $665.00   (96 px)     |       |  $665.00     [Borrow]         |    |        |        | button |
| |35 wknd|  9% a year, $0.16/day  |       |  rate, anchor, limits         |    +--------+--------+--------+
| |water  |  [ Borrow $665.00 ]    |       +-------------------------------+
+--------+-------------------------+
```

**Pick R1.** It is asymmetric and the gauge gets the full height, so it is the biggest thing on screen and the eye goes gauge, then amount, then button. A vertical gauge also reads as depth, which a band (R2) does not. R3 is ceremonial and splits the focus three ways. At 375 R1 holds: the gauge stays vertical (about 96 px wide by 380 px tall) beside the amount, so the phone keeps the identity instead of becoming a squeezed form.

## 8. Default check (each line read against `slop-tells.md` and the frontend-design clusters)

| Risk | Decision |
|---|---|
| Near-black with one acid accent (cluster 2) | The ground is lifted toward blue (L 0.175, chroma 0.022), three support hues each have one job, and the mint is limited to the action |
| A ring or donut health gauge (fintech default) | Replaced by the draft gauge |
| A big-number stat row ("$665 / 9% / 35%") | One big number only (the borrow amount). Rate and limits are a sentence and marks on the gauge |
| Mono data labels, ALL-CAPS chips, middle-dot meta | None. "Preview" and "Ledger only" are sentence-case chips, and facts are separate short lines |
| Sticky nav with many links | Wordmark plus Borrow, Rules and Judges, then the mode chip. Loan and Run are reached from the flow |
| Scattered fade-ups | One entrance (the water fills once on load) and one signature moment |
| Three equal cards on Judges | A numbered list (it is a real sequence of checks), with weight varied by importance |
| The rope-and-anchor kitsch of a sailing theme | No anchor clip art. The world shows only in the draft marks, the waterline and the clamp |

## 9. Taste collision

SIGNAL DECK is kept as principle: flat deep blue-black, one mint-teal action accent at hue 168, no glass and no violet. The subject adds a water blue (hue 232, below the violet band) as the "money borrowed" support hue. That is one line of departure, and he can veto it.

## Mode honesty (every screen)

- **Preview** (any visitor): the anchor, the limits and the refusals are live. Nothing is lent. The chip reads "Preview: live prices, nothing lent".
- **Live** (the builder's wallet, server-signed, operator cookie): real holdings, a ledger-only loan, and a real sale on liquidation. The chip reads "Live: builder wallet".
- Ledger-only rows carry "Ledger only. Transfers need $5" wherever they appear.
