# Doodle Atlas — design

> Draw today's place from memory. Then see what Reddit, all together, thinks it looks like.

This document is the build contract. The original game spec is the floor. **Visual direction is now "Cut-Paper Coast v2" (see the note at the end); sections 1–3 describe the first, superseded notebook look.**

## 0. The feeling we are after

You know roughly what Italy looks like, until someone hands you a pencil. Then the boot gets fat, the heel goes missing and Sicily ends up in Greece. Doodle Atlas turns that gap into a daily ritual. It takes 40 seconds to play and the payoff comes twice: first the private sting of seeing your line against the real coast, then the public relief of seeing that thousands of strangers drew the same fat boot. The crowd composite (everyone's drawings layered as one watercolour wash, with an inked "Reddit's Italy" consensus outline) is the hook. Nobody else can show it to you, and it is different every day.

## 1. Art direction: "the surveyor's notebook"

Not a UI kit. Each screen is a page from a slightly battered 19th-century field atlas that someone has been doodling in.

| Token | Value | Use |
|---|---|---|
| `--paper` | `#F2E7CF` | parchment base (plus an SVG turbulence grain and a vignette, built in CSS with no image) |
| `--paper-deep` | `#E5D3AC` | land fills, card backs |
| `--ink` | `#3B2A1E` | sepia ink: text and neighbour coastlines |
| `--ink-soft` | `#7A5C3E` | secondary text, hairlines |
| `--pencil` | `#C2402A` | the player's red pencil (vermilion) |
| `--wash` | `#2C4F7C` | Prussian-blue watercolour for the crowd |
| `--verdigris` | `#3E7A5A` | overlap / correct |
| `--gilt` | `#B8862B` | stamps, 80%+ scores, streak flame |

- **Type** (self-hosted, OFL, via @fontsource): *IM Fell English* for display, titles, the big score and verdicts (italic). *Alegreya Sans* for body and UI, which is humanist and legible at 13 px. Numbers use Alegreya Sans tabular figures.
- **Details with a job:** a compass rose marks north on the drawing sheet (orientation counts in scoring). A scale bar under the reveal reads "≈ 500 km" from real geometry. Plate numbers ("Plate No. 2") give the daily number. A rubber-stamp score ("73%", slightly rotated, gilt ink) lands on reveal.
- **Motion:** ink draws itself on (stroke-dash animation, ease-out, about 1.2 s). The watercolour blooms (opacity plus blur settling, about 900 ms). The stamp thumps in with a 6° settle and a haptic tick. Everything collapses to fades under `prefers-reduced-motion`.
- **Sound:** off by default; a toggle sits in the corner. WebAudio-synthesised, so nothing is fetched: a pencil scratch (band-passed noise whose gain follows pointer speed), a soft ink "tock" on submit and a stamp thump on the score.
- **Haptics:** `navigator.vibrate(8)` when a stroke closes, and a `[12,40,18]` pattern on the stamp.
- **Contrast:** body ink on paper is about 11:1 and the red pencil on paper about 4.9:1. Buttons are ink-on-paper with an offset "printed" shadow, not rounded SaaS pills.

## 2. Screens, moment by moment

### Feed card (inline `splash`, tiny, no drawing)
`DOODLE ATLAS · No. 2 · 08 DEC`. The big line reads **Draw *Italy* from memory**, with the mode chip under it ("Fill the gap: neighbours shown"). On the left is an empty dotted plate frame with a compass rose (never the answer). On the right is **yesterday's crowd composite** as a small blue watercolour thumbnail: "Yesterday Reddit drew France like this". Below sit the real stats ("212 drew it · average 58%"). The cold start reads "Be the first to draw it today". The button is **Draw it →**, or after playing "You: 73% · See Reddit's Italy →". There is no scrolling and no touch handlers inline. The only interactive element is the button, which calls `requestExpandedMode`.

### Draw (expanded `game`)
- Header strip: plate no., date, the name in display type, mode chip, sound toggle.
- The **sheet** is a square canvas, as big as the viewport allows (360 px phone → 344 px). In **fill** mode the neighbours sit in sepia ink with paper-deep land fill and the target is a blank gap. In **blank / boss** mode there is only a faint graticule and the compass rose.
- **First run:** a ghost pencil traces a looping demo line with the hint "Draw the outline in one go. Lift to close it." It disappears on the first touch. After the first stroke a quieter hint follows: "Islands? Add another stroke. Happy? Submit."
- **Feel:** pointer events with `setPointerCapture`. Input is smoothed (exponential smoothing + 2.5 px resampling). The pencil is rendered as 3 jittered translucent passes, so you see graphite grain, and the width varies with speed (fast = thinner), which reads like pressure. On lift, the gap between end and start fills with a short animated closing line. `touch-action: none` sits on the canvas only, and only in expanded mode; the page itself never traps scroll.
- **Controls** (big, thumb-reachable): Undo · Clear · **Submit** (disabled until there is a closed shape of reasonable size). The stroke cap is 8 per drawing.
- **No peeking:** the client has no outline. `/api/init` returns only the name, the mode and (fill mode) the neighbour geometry.

### Reveal (the wow, about 2.5 s)
1. Your pencil stays put; the sheet dims slightly.
2. The true outline inks itself in sepia over your line (1.2 s). In blank mode it is aligned to your drawing (same centroid and area, as scored). In fill mode it is in its true position.
3. Overlap tints verdigris, the parts you missed get red hatching, and extra parts get a pale red wash.
4. The gilt stamp thumps in: **73%**. Then an italic verdict that is computed, not canned: "Close. You lost a chunk of the south." / "Too wide in the east." / "Cartographer-grade." (from the direction of the missed and extra area).
5. A real-geometry scale bar fades in.

### Result card (one card, under the sheet)
Score stamp, **percentile** ("better than 81% of 212 players"), **streak** (flame + days), a composite thumbnail, the verdict.
Primary: **See Reddit's Italy →**. Secondary row: Comment my score · Your map · Practice again.
For a practice run (not the first play), the card says "Practice — your first 73% stands."

### Crowd composite: "Reddit's Italy"
The full-width sheet holds every player's drawing in Prussian-blue watercolour (each drawing at low alpha, multiply blend, soft blur, paper grain showing through). Over it sits an inked dashed **consensus outline**: where at least half of Reddit agrees there is land. The true outline is a thin sepia line and your own line is a red pencil line (toggle). The caption reads "Based on 212 drawings · Reddit's average 58% · you beat 81%". Under 3 drawings it says "You're one of the first to draw today. The wash fills in as Reddit plays — check back tonight." There is no fake data.

### Gallery and Hall of Shame
Swipe/scroll cards (mini sheets: red drawing over a faint true outline, u/name, score).
- **Sharpest pencils:** top 3.
- **Fresh ink:** a random handful.
- **Hall of Shame:** the lowest scores (≥ 3%, to keep blank scribbles out) ranked by 😂 votes.
Each card has 🎯 and 😂 reactions (one per player per drawing), ⚑ Report, and for moderators **Remove**. A drawing with 3 reports hides itself pending mod review.

### Your Doodle Atlas (retention)
A parchment world with a graticule and a compass, and **only your doodles**, each placed where the place really is, scaled to its true size (with a minimum so Switzerland is visible), and tinted by score (gilt ≥ 80, sepia 50–79, faded red < 50). Tap one to see the date and score. The header reads "You've drawn 14 places · average 63% · 5-day streak". On day one it is one lonely Italy on an empty world, with the line "Your map grows by one place a day." That is the reason to come back.

### Yesterday panel
Shown on the draw screen, below the sheet: yesterday's composite thumbnail, the top drawing and the funniest Hall-of-Shame entry, with links. It is also teased on the feed card.

## 3. Geometry pipeline

- **Data:** Natural Earth 1:50m admin-0 (public domain) via `world-atlas@2` (ISC), and US states via `us-atlas@3` (ISC, from Census cartographic boundaries). Both are dev dependencies; only the derived JSON ships.
- **Build step** `tools/build-shapes.mjs`: for each scheduled shape it keeps the main landmass plus islands ≥ 0.4–3% of its area within reach, which drops overseas territories (French Guiana) and Svalbard. It projects to **Web Mercator** (the projection people grew up with on wall maps), frames it in a 1000-unit square (12% margin for blank mode, 42% for fill so neighbours give context), simplifies with Douglas–Peucker at 1.1 units, quantises to ints, unwraps longitudes at the antimeridian and clips neighbours to the frame. Enclaves (Vatican, San Marino) are removed from the neighbours, since they would outline the gap.
- **Outputs:** `src/server/data/shapes.json` (answers + neighbours, about 400 KB, **server only**) and `src/shared/catalog.gen.ts` (names, kinds, world centroid/area for the personal map; no outlines).
- **Scoring** (`src/shared/geo.ts`, run on the server): rasterise both shapes at 128 cells across the union bounding box with an even-odd scanline per ring OR'd across rings, then IoU = |A∩B| / |A∪B|. *Fill* mode compares in place. *Blank / boss* modes first normalise both shapes (area-weighted centroid → origin, scale → unit area; **orientation kept**). Islands count: draw them as extra strokes. Tiny islands under about 1% of the area are dropped from the answer at build time, so nobody is punished for skipping the Aeolian Islands.
- **Honest numbers:** the score is raw IoU as a percentage. A very good freehand Italy lands around 70%. That is harsh but fair, and it makes 80+ feel earned.
- **Bundle:** the client gets no geometry. The neighbours for the day arrive in `/api/init` (about 10–20 KB). The server bundle carries the 400 KB JSON.

## 4. Data model (Redis, per subreddit)

| Key | Type | Content |
|---|---|---|
| `post:{day}` / `pin:{day}` | string | daily post id / pinned prompt comment id |
| `dr:{day}` | hash | userId → `{u, s, d, t}` username, score×10, drawing (packed ints), time |
| `sc:{day}` | zset | userId → score×10 (first play only) |
| `seq:{day}` | zset | userId → submit time (newest drawings for composite) |
| `sum:{day}` | hash | `n`, `total` |
| `rx:{day}:{owner}` | hash | `lol`, `aim`, `rep` counters; `v:{day}:{voter}` hash dedupes votes |
| `hid:{day}` | hash | owner → `reported`/`removed` |
| `u:{userId}` | hash | streak, best, last, played, total |
| `atlas:{userId}` | hash | day → `{id, s, d}` |
| `comp:{day}` | string | cached composite payload (TTL 60 s) |

Drawings are packed as `x,y,x,y;x,y…` ints in 0–1000 (≤ 96 points per stroke, ≤ 8 strokes), about 0.5 KB each.

## 5. Edge cases

- **Logged out:** they can draw and submit; the server scores it and returns the reveal without saving it. The result card swaps the percentile for "Log in to put your drawing on Reddit's map and start a streak" (`showLoginPrompt`).
- **First player of the day:** the composite shows only their drawing, with the honest cold-start line. The gallery hides empty sections.
- **Practice:** after the first submit, "Practice again" clears the sheet. Practice is scored but never stored, and the reveal is labelled practice.
- **Rude drawings:** a drawing is one closed line, so the risk is limited but real. There is ⚑ report, auto-hide at 3 reports, a mod Remove (checked server side via `reddit.getModerators`), and a mod menu item. Usernames show on every card, so people are accountable.
- **Slow network:** the sheet renders immediately with a "unfolding the map…" state. Submit shows an inked spinner and retries once; on failure the drawing is kept and a retry button appears.
- **Old posts:** each post carries `postData.day`. Old posts are playable as practice-for-the-day; their first play still counts for that day's board but not for the streak.
- **Tiny / degenerate drawings:** the client blocks submit below about 2% of the sheet's area. The server validates point ranges, counts and minimum area too.

## 6. How this serves the judging criteria

- **Delightful UX:** a new input (freehand memory drawing) with a 2-second reveal that makes you laugh at yourself. There are no instruction walls: a ghost pencil and one-line hints teach it.
- **Polish:** a hand-built cartographic identity, real geometry, reduced-motion, sound off by default, 360 px first, no scroll traps, honest cold-start copy.
- **Reddit-y:** the crowd composite *is* the community: the game literally draws "what Reddit thinks". There is a gallery with usernames, reactions, a Hall of Shame and the pinned "Show us your Italy" thread. It is human creativity, with no karma or Snoo theming.
- **Daily content:** a curated 63-day calendar with a weekly curve (fill → blank → Sunday boss). Yesterday's composite and the personal map that grows by one place a day give a reason to come back.


## Cut-Paper Coast v2 (current visual direction)

- Tokens: paper stock #FFF2DA, petrol ink #173F40, pencil-red #AB422D, water #CDE7DF, land #EADBAB. Square corners everywhere. Fraunces (display) and DM Sans (UI).
- Every day gets a plate number and an accent from a 7-colour rotation (`ACCENTS` in `src/shared/day.ts`). The feed illustration is country-neutral and reframed per day.
- Reveal: the player's shape lifts as a cut-paper piece with a layered shadow while the real outline inks underneath (≤1.2 s; reduced motion skips it).
- One result screen: "Your Italy" (overlay, %, verdict) above "Reddit's Italy" (the real density print, banded petrol tones, consensus line only when n ≥ 2), then Challenge a friend, Comment my score and a tomorrow teaser that never names the place.
- Atlas: one plate per day played, empty dashed slots for missed days.
