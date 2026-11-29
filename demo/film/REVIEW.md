# Kedge demo: review

## Creative calls
- The story is one concrete moment: savings in S&P 500 shares, it's Sunday, you need cash, and selling is the only option. The second problem card says why nobody lends (the market is closed, so the last trade can be two days old). It carries a crop of the live price table captured during the recording: the Ondo SPY token's last trade 44 h 23 min old, next to the perp at 2 s.
- The demo is the live deployed app in preview mode, recorded on Sunday 29 November 2026 at about 07:27 UTC. There are three beats: pricing (zoom on the table, focus on "Used"), the limit and a real server refusal for $900 (R3 text on screen), and borrow and repay. The signature moment is the 1.6x zoom on "You owe" as the loan opens.
- The proof is the recorded mainnet run page (`/run/run-2026-11-28`), with focus on "The sale on Solscan" and "Back to the borrower". The voice says plainly that the preview lends nothing. True Markets Gateway is named once, in the proof.
- Not built: a "before" image of a broker's sell screen (no real source to show), and a stat card (no sourced market-size number).

## Measured
- `hyperframes check`: ok. Contrast is 70/70 pairs passed. The lint ran clean, so the layout and contrast audits ran.
- The story gate is clean. The slop scan is CLEAN (0 hard, 0 soft). Runtime is 111.5 s for 255 words.
- Every spoken number is on screen when it is said: nineteen hundred ($1,900 field), thirty-five percent (35% of your shares), nine hundred ($900 and the refusal text). "Two days" is backed by the 44 h value. "Seconds old" is backed by the perp's 2 s.

## Looked at only
- The beat sheets, the seam strips and the phone sheet. The sound was measured by render.mjs (loudness normalised to -14 LUFS), not heard. There is no music bed (no track in the skill's library), so the film is voice plus click/whoosh effects.

## Round 2 (after the first render's verify)
- The first render failed verify with 4 black spans: near-black typographic cards. Fixes: s02 now carries the SPY holding card (so the first line no longer sits alone for 5 s, which also cleared `dead_stretch`); the images on s02 and s03 reveal at t=0; s03 and s04 enter on a cut instead of a blur (the blur passed through empty ground). After that, the card ground moved from the page ground #0a0c10 to the product's card surface #101317. A planted black frame still fires the detector.
- Final verify: 0 FAIL, 112.2 s, -14.1 LUFS.

## Kept on purpose
- `static picture` 105.7–112.2 s: the end card holds as a poster while the voice reads the link.
- `dead air` 67.0–69.6 s: silence while the viewer reads the server's refusal sentence.
- `dead air` 77.6–79.9 s: a breath between the loan opening and the repay beat. The picture moves (cursor, dip seam).
- `timeline_track_too_dense`: a structural note on the generated captions track. It does not affect the picture.

## Weakest shot
- s03: the price-table crop on the card renders at about 19 px text, which is below the 28 px floor. It is supporting evidence; the same table is shown zoomed in the live demo 15 s later. With more time I would rebuild the card with the table at full width under the lines.
