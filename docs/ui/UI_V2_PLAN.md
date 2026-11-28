# Kedge UI v2 plan (2026-11-28)

Replaces `ART_DIRECTION.md` (the draft-gauge concept, rejected as slop: metaphor object, condensed display numerals,
document-style pages, "For judges" in the product nav). Pipeline: `~/.claude/skills/ui-studio` (rewritten the same day),
rules in its `references/product-ui.md`.

## 1. References (what each teaches, not what to copy)

| Product | Shell and nav | Key number | Panels | Primary action |
|---|---|---|---|---|
| Coinbase Borrow (borrow against BTC) | Top bar, task nav | "Borrow up to $X" at 32 px, 600 | One card: amount, LTV bar, terms list | Full-width button with the amount |
| Robinhood stock page | Slim top bar | Price 36-40 px, delta under it in green or red | Chart full width, stats grid under it, order panel docked right | Docked panel, one button |
| Mercury dashboard | Calm top bar, quiet status | Balance 32 px | Bordered cards, row lists with right-aligned money | Secondary buttons, one primary per card |

Lessons taken: the order panel docks on the right at desktop and moves under the asset header on phones; every figure has a
13 px label above it; one large number per panel; terms are a two-column key/value list; health is a bar with labelled marks.

## 2. System

- Type: **Geist** (one family, 400/500/600) + **Geist Mono** only for tx hashes and ids. `tabular-nums` on all numbers.
  Scale 12 / 13 / 14 / 16 / 20 / 24 / 32 / 40 (key figure).
- Surfaces (OKLCH, hue 255, low chroma): ground 0.155, card 0.185, inset 0.215, hover 0.235; line 0.265, line-strong 0.32.
- Ink 0.965, secondary 0.74, tertiary 0.60 (all measured on the card).
- One accent: emerald `oklch(0.80 0.15 162)` for the primary action, selection and focus. Semantic: positive (same hue,
  used only for price up and Healthy), warning amber 80, negative red 25, info blue 245.
- 4 px grid, cards 12 px radius, buttons and inputs 10 px, badges 6 px. Borders, not shadows. No gradients, glass or glow.

## 3. Information architecture

Shell (all routes):
```
[K] Kedge   Borrow   Loans*   How it works            ( NYSE closed · SPYX $737.12 )  [ Preview ]
------------------------------------------------------------------------------------------------
                                   page
------------------------------------------------------------------------------------------------
Kedge · Built on True Markets Gateway          How it works · For judges · Recorded run · GitHub
```
`*` Loans shows only for the operator session (it is the builder's book). Judges, recorded run and GitHub live in the footer.

Borrow (hero), 1280:
```
Borrow                                                      [ Preview, nothing is lent ]
Get cash against your S&P 500 shares. They stay in your wallet.
+-------------------------------------------------+  +-------------------------------+
| [SPY] S&P 500 tracker  SPYX                     |  | Borrow                        |
| $737.12   +0.42% today                          |  | Amount                 [Max]  |
| ~~~~~~~~~~~~~~ 24 h line chart ~~~~~~~~~~~~~~~~ |  | $ 665.00                      |
| 1D 1W                                           |  | =====o-------------- slider   |
+-------------------------------------------------+  | 0          Limit $665         |
| Your holding        Borrow limit   Sale line    |  |-------------------------------|
| $1,900.00 [edit]    $665.00 (35%)  70% LTV      |  | Loan-to-value        35.0%    |
| 2.5776 SPYX         NYSE closed    9% APR       |  | Interest   9% APR · $0.16/day |
+-------------------------------------------------+  | Sold only if SPYX hits $368   |
| How the price is set (anchor inputs, one line)  |  | Shares         stay in wallet |
+-------------------------------------------------+  | [      Borrow $665.00       ] |
                                                     +-------------------------------+
```
After Borrow the right panel becomes "Your loan": debt (the one ticking figure, 6 decimals), health bar
(Healthy / Near limit / At sale line, marks at the limit and 70%), key/value list, "Repay $X", and an Activity card
appears in the left column.

375: header compact, asset header + price, the Borrow panel, then chart, stats, price note. Primary button full width.

Loan `/loan/[id]`: page header (Loan, short id, status badge), left: stat row (You owe, Collateral, Loan-to-value),
health bar card, Activity table; right: details list and the repay panel (operator only).

How it works `/rules`: page header, three step cards, parameters table, refusals table, Live / Next / Not live list.
For judges `/judges` and recorded run `/run/[id]`: same document components, reached from the footer only.

## 4. Component kit (`components/ui/`)

Button (primary, secondary, ghost; md 44 / sm 36), Card (+ CardHeader), Stat, KeyValue list, AmountField, Slider
(native range, styled), HealthBar, Badge (neutral, live, positive, warning, negative), PriceChart (SVG line,
crosshair readout), Activity list, MarketPill. Every interactive part: hover (gated), focus-visible, active, disabled,
busy.

## 5. Motion

Press scale 0.98 (120 ms). Panel swap borrow to loan: 200 ms opacity + 6 px rise. Debt figure updates in place.
Cash figure counts up once after Borrow (600 ms). No scroll reveals, no decorative loops. Reduced motion: no movement.

## 6. Gate

Screenshots at 320, 375, 768, 1024, 1280, 1440, 1920 per route; `web-design-guidelines` review; `ui-score.mjs`;
journey clicked by text; `product-ui.md` §9 checklist on the Borrow screenshots, three rounds.
