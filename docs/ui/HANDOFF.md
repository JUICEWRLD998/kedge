# UI hand-off (P9), 2026-11-28

## The idea

**Concept:** Kedge looks like a ship's draft marks, so the loan reads as how deep your shares sit in the water, not as a form.

**Hero object:** the draft gauge (`components/gauge/DraftGauge.tsx`). A hull column whose height is the shares' value. Painted
numerals 10 to 70 mark the loan as a share of that value. The weekend limit (35%), the weekday limit (50%) and the sale line
(70%) are named marks with their dollar amounts. The waterline is the control: drag it, or use the arrow keys.

**Signature moment, "Held":** press Borrow. Two lien clamps draw onto the hull from the centre and land with a thud spring. A line
pulls taut from the waterline to the cash. The cash counts up, and the debt starts ticking to six decimals. Filmstrip:
`shots/filmstrip2.png` (animation from about 830 to 1,900 ms after the press; the first ~830 ms is the server check).

## Routes

| Route | Job | ui-score (round 7) |
|---|---|---|
| `/` Borrow | Try a loan on your own number, then repay | 84, 0 auto-fail, 1 minor tell |
| `/loan/[id]` | One loan: live debt, or the sale split and receipts | 78, 0 auto-fail, 1 minor tell |
| `/rules` | Every constant and every refusal, printed from the code | 78, 0 auto-fail, 1 minor tell |
| `/judges` | Seven steps: live anchor inputs, pool gap, try it, the run, LIVE/NEXT/NOT LIVE, what breaks first, why not Kamino | 86, passes |
| `/run/run-2026-11-28` | The recorded mainnet run, readable with True Markets down | 86, passes |

The planted controls passed on every round. The minor tell on every route is `missing-hover-state`, and it is the scorer's blind
spot, not the page: it does not read rules inside `@media (hover: hover)`. Hover was checked in the browser instead (nav link:
transparent, then the raised surface). The lower totals on Borrow, Rules and Loan also include a 0/4 from `eyebrowGeometry`,
which reads the gauge's painted numerals as eyebrows.

## Measured

- Contrast: 38/38 text pairs at AA on Borrow (worst 5.19:1) and 71/71 on For judges. Ink 16:1, muted 7.5:1, action 11.6:1 on the ground.
- Role hues at least ΔE 50 apart (water, watch, sale, action), from the art direction sheet.
- No horizontal scroll at 320, 375, 414, 768, 1024, 1280, 1440 or 1920 on any route (`document.documentElement.scrollWidth`).
- Keyboard: skip link first, then the nav, the holding field, the waterline slider, the amount and Borrow, each with a visible 2px ring
  or a 3px action-colour underline.
- Journey clicked in the browser: Borrow ends in "You owe" with the clamps shut, and Repay ends in "You repaid" and "Borrow again".
  An over-limit amount shakes the gauge and shows R3. With reduced motion, the clamps reach the same end state (opacity 1, no clip).
- A price move at the limit, tested with a planted 422: the page offers the new limit ("Borrow $664.99") instead of a dead end.

## Open

- The scorer's hover blind spot is recorded in `ui-studio/references/instrument-traps.md`, not fixed in the scorer.
- The phone action bar holds the refusal text. A two-line refusal makes the bar taller than the page's 132 px bottom padding,
  so the last line of the price note can sit under the bar until the refusal clears. Not seen in a screenshot.
- 200% browser zoom was not tested separately. The 320 px pass covers the same reflow.

Screenshots: `docs/ui/shots/` (Borrow at all eight widths, each other route at 375 and 1280).
