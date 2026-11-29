# Kedge: film spec

GOAL:    a judge with no context can say what Kedge does, for whom, and what is real, after one viewing.
OUTPUT:  HyperFrames, 1920 x 1080, 30 fps
TIME:    111.5 s x 30 = 3345 frames; no music bed (voice only)
LOOK:    ground #0a0c10, ink #f2f4f6, muted #a7adb4, accent #4bdba0 on one word per card and the end-card rule only;
         display Geist 700, 124 px (title) / 80 px (statement), -3% tracking; body Geist 400-600, 34-42 px;
         medium: the product's own screens (captured), shown flat, 16 px radius, 1 px hairline, shadow 0 30 80 at 45%.
OBJECTS: the product's screens; the live price table (the token's 44 h old trade beside the perp's 2 s price) on the problem card
MOTION:  enter = per-word blur 6 -> 0 px, 0.13 s, 67 ms stagger, no translate; land = dead still; camera = power2.inOut 0.65 s;
         exits 40-50% shorter than entrances; seams: blur, world, dip, iris
SHOTS:
    0.0-  8.8 s  s01-hook       card:title  in: cut  | "This is Kedge. Borrow against your S&P 500 shares, even on a"
    8.5- 19.9 s  s02-problem    card:statement  in: blur  | "Say your savings sit in S&P 500 shares, held as tokens in yo"
   19.6- 31.2 s  s03-why        card:statement  in: blur  | "Why won't anyone lend against them? The stock market is shut"
   30.9- 41.7 s  s04-solution   card:solution  in: blur  | "Kedge prices your shares from S&P 500 futures, which trade a"
   41.7- 55.0 s  s05-price      live product  in: world  | "Here's the live app. Look at how it prices your shares right"
   55.0- 68.3 s  s06-limit      live product  in: dip  | "Say you hold nineteen hundred dollars. While the market's cl"
   68.3- 78.5 s  s07-borrow     live product  in: dip  | "Take the limit and press borrow. Your loan opens, and intere"
   78.5- 87.0 s  s08-repay      live product  in: dip  | "Repay whenever you like. A few seconds cost you a fraction o"
   86.7-103.7 s  s09-proof      live product  in: blur  | "This preview lends nothing. But the hard part is real. On th"
  103.3-111.5 s  s10-close      card:end  in: iris  | "Kedge. Cash on a Sunday, without selling your shares. Try it"
BANNED:  dark void with small floating UI; glow, bloom, orbs, particles; purple/blue gradients, glass cards; cream paper + serif +
         mono caps labels; everything centred; fade-and-slide-up on every element; titles that drift after landing; three
         cards in a row; KPI grids; a title over a dimmed screenshot; drawn browser frames; tilted product UI; the logo
         docked in a corner; the same whoosh on every cut.
QA:      frame 0 (thumbnail: name + product readable); each card mid-scene; each seam -0.2/+0.2 s; the signature zoom;
         the end card at its last second; every caption readable at 360 px wide.
