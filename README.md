# Doodle Atlas

**Draw Italy from memory. Reddit is watching.**

A daily Devvit game for Reddit's Game of the Day hackathon. Each day there is one place (a country or a US state) to draw from memory. You get one try that counts, then the reveal: your shape lifts off the page like a cut-paper piece and the real outline inks itself underneath. Then comes the part only Reddit can give you: **everyone's drawings stacked as translucent layers**, darker where more people drew, with an inked line where at least half agree. That is "Reddit's Italy", and you can **watch Reddit draw it**: every stored drawing redrawn at once, at the speed each pencil really moved. Each day you play earns that day's collectible country card for your atlas.

- App: `doodle-atlas`
- App listing: https://developers.reddit.com/apps/doodle-atlas
- Subreddit (public demo): https://www.reddit.com/r/DoodleAtlas/
- Demo post (#2 Italy, with the crowd map): https://www.reddit.com/r/DoodleAtlas/comments/1yg0r5q/
- Today's post (#3 Texas, pinned, posted automatically by the scheduler): https://www.reddit.com/r/DoodleAtlas/comments/1ygc8cj/
- Earlier day (#1 France): https://www.reddit.com/r/DoodleAtlas/comments/1yg0s83/
- Source code: https://github.com/saurabh4269/doodle-atlas
- Development subreddit: https://www.reddit.com/r/doodle_atlas_dev/

Real screenshots from r/DoodleAtlas at phone width (390 px). The numbers are from the first real play there, so the crowd is one drawing:

| | | | |
|---|---|---|---|
| ![Feed card](media/390-01-feed-card.png) | ![Drawing](media/390-02-drawing.png) | ![Paper lift](media/390-03-paper-lift.png) | ![Reveal](media/390-04-reveal.png) |
| ![Card earned](media/390-05-card-earned.png) | ![Atlas hand](media/390-06-atlas-hand.png) | ![Reddit's Italy](media/390-07-reddits-italy.png) | ![Watch Reddit draw](media/390-08-watch-reddit-draw.png) |

Older screenshots of the first version (desktop) are also in `media/`.

## How to play

1. Open today's post and tap **Draw it →**.
2. Draw the outline in one go; lifting your finger closes the shape. Islands? Add more strokes (up to 8). You can Undo or Clear as often as you like before you submit.
3. **Submit.** The server scores your drawing and only then sends the real outline back. There is no way to peek.
4. The result is four tap-through cards (or *Skip to summary*): **Your Italy** (your line over the real one, overlap %, a verdict naming what went wrong), **Reddit's Italy** (the crowd, with *Watch Reddit draw*), **Your move** (Challenge a friend or Comment my score), and **your country card** dropping into your atlas with a one-line clue to tomorrow. Then a compact summary with Practice again.

**Weekly difficulty curve** (by UTC day):

| Days | Mode | What you get |
|---|---|---|
| Mon–Wed | **Fill the gap** | Neighbouring countries or states are drawn as land. Draw the missing place in position. Scored in place. |
| Thu–Sat | **Blank page** | Just the name. Position and size don't matter; shape and orientation do. |
| Sun | **Sunday boss** | A notorious outline (Japan, Chile, Norway, Greece, Croatia, New Zealand, Maryland, Denmark, Michigan). Blank page. |

## Features

- **Freehand drawing that feels like a pencil**: pointer events with coalesced samples, smoothing and resampling, a clean pencil-red stroke with a live endpoint dot. The touch surface only claims touches inside the expanded game view, never in the feed.
- **No-peek, server-verified scoring**: the answer outlines live only in the server bundle. The client sends its line; the server rasterises both shapes at 128×128 and returns IoU. In blank modes both shapes are first normalised (centroid and area; orientation kept). Only the **first submission of the day counts**; later ones are clearly labelled practice and never stored.
- **The reveal ("lift")**: your drawing lifts off the sheet as a cut-paper piece with a soft layered shadow while the true outline inks itself underneath (CSS/SVG, 1.1 s, skipped under `prefers-reduced-motion`). Then the overlay shows overlap in green, missed land hatched and added sea dotted (legend: your pencil, real coast, missed, added), with a verdict that names your single biggest mistake, computed from where the missed and added areas lie ("Right idea, drifted east: the north-west edge went missing. And both islands are missing."). Skipped islands lead only when they are the biggest miss. A practice that beats your official score gets a red "+N on your official" stamp.
- **Reddit's map (crowd composite)**: up to 400 drawings stacked client-side as translucent acetate layers (multiply), so overlap visibly darkens ("Darker ink means more people drew here"). Marching squares draw the **consensus outline** where at least 50% agree. A plain key under the map names each line: Crowd, Half agree, Real coast (dotted) and Yours · N%. Small crowds are labelled as such ("1 drawing so far. Every new one adds a layer.").
- **Watch Reddit draw**: every stroke is stored with per-point timing (`[start, duration, ms between points…]`, validated server-side). The replay redraws every drawing at once at its real pencil speed (sped up only if long), each finished loop dropping in as another layer, with up to six panned pencil voices following their own strokes. Drawings stored before timing existed replay at an even pace, and the caption says so. It is on the Reddit's-map card, the crowd map, and the feed card ("▶ Watch Reddit draw (1)").
- **Country card of the day**: each day you play earns that place's gouache card; your real score and the plate number are drawn on it in code. Your atlas shows them as a fanned hand, one per day played. Places without painted art get a paper frame around your own cut-paper drawing.
- **Gallery and Hall of Shame**: *Sharpest pencils* (top 3), *Hall of Shame* (low scores ranked by *Funny* votes, ignoring near-empty scribbles), and *Fresh ink*. Every card shows the username. Reactions *Spot on* / *Funny* allow one each per player. Until 5 people have drawn, the wall shows empty numbered frames ("#2 · Your friend here?") above a Challenge button. There is Report (auto-hidden at 3 reports) and a **moderator-only Remove**, checked server-side with `reddit.getModerators`.
- **Your atlas (retention)**: your hand of country cards, then a world map made only of *your* doodles, each placed where the place really is and scaled to its true size. Streak, count and average sit alongside.
- **Yesterday**: the draw screen and the feed card show *Reddit's France* (yesterday's crowd print) only when real drawings exist for it. Otherwise the slot is simply absent.
- **Every day looks new**: each day has a plate number and an accent colour from a 7-colour rotation that tints the feed card, the illustration is reframed per day, and the result ends with one arguable geographic clue to tomorrow, never the name ("A US state in the South, about 2,300 km end to end.").
- **Feed card (inline splash)**: a tiny, scroll-free card with today's name, mode, real player count and average, and yesterday's crowd print when one exists. There is no drawing inline (scroll-trap guidance).
- **Comment my score, the allowed way**: the app pins one prompt comment per daily post ("Show us your Italy 👇", distinguished and stickied). **Comment my score** opens a preview sheet. A score-only comment is posted *as the user* as a reply to the pinned comment. With the player's own message it goes top-level. It is never automatic and never combined with another action.
- **Daily engine**: a scheduler cron (`00:01 UTC`, with backup runs at 00:16 and 01:01) creates the day's post and pins it; the first visitor of a new UTC day is a further backup. All paths share one function guarded by a Redis `SET NX` lock, so there is never a duplicate. The day travels in `postData`, so old posts keep their own place. `onAppInstall` posts the first one. Mod menu items: *Post today's Doodle Atlas* (opens the existing post if there is one) and *Post a past Doodle Atlas day* (a form).
- **Logged-out players** can draw and see their reveal without logging in. The result card says *Log in to save it*. Following Reddit's logged-out guide, the server keeps that first logged-out drawing for 2 days under a random claim id (`claim:{id}`); the client holds only the id. After `showLoginPrompt` reloads the page, `/api/claim` saves exactly that drawing as the player's first play. It was made before the answer was shown, and a client can't swap in another drawing.
- **Challenge a friend**: `showShareSheet` shares the post with deeplink data (`{t:'dc', d, s, u}`). Whoever opens the link sees "u/name matched 67%. Beat it?" on the feed card and the draw screen, then "You beat u/name's 67%" (or not) on the result. Share data is treated as untrusted: it is validated, shown only as what the sender says, and ignored on your own link. When fewer than 10 people have drawn, the crowd map offers the same button ("Thin crowd: challenge a friend →").
- **Visual direction, "Cut-Paper Coast"**: flat paper stock, petrol ink and pencil-red, square corners, self-hosted OFL fonts (Fraunces, DM Sans), one illustrated coast scene on the feed card only, plate numbers, the first-run ghost pencil demo and pencil mascot, synthesised sound (WebAudio, no files: a graphite scratch that follows stroke speed, a loop-close click with haptic, the paper-lift rustle and landing tap, a score sweep and chord, a sea-wash room tone that ducks while you draw; it unlocks on the first tap and the mute toggle is remembered), `prefers-reduced-motion` support, AA contrast, safe-area insets, no tap highlight or hover on touch, a confirm sheet before the drawing that counts, and layouts tested at 390 px and desktop.

## Content

63 hand-ordered days (9 weeks) of countries and US states, then the calendar repeats. Shapes were chosen to be recognisable and fair: politically contested outlines were left out, and countries with many islands were saved for boss days. Tiny islands (< 0.4–3% of a shape's area, set per shape) and overseas territories are dropped from the answer, so nobody is punished for skipping them.

## Devvit features used

Devvit Web (React client + Hono server), inline `default` entry + expanded `game` entry (`requestExpandedMode`), `postData`, Redis (hashes, sorted sets, `hSetNX` for race-safe first plays, `hIncrBy`, TTLs), scheduler cron (plus backup runs), `onAppInstall` trigger, Redis `SET NX` lock, moderator menu items and a menu form, `reddit.submitCustomPost`, `submitComment` with `runAs: 'APP'` + `distinguish(true)` for the pinned prompt and `runAs: 'USER'` for player comments, `getModerators`, `getCurrentUsername`, `showLoginPrompt`.

## Architecture

```
tools/build-shapes.mjs   Natural Earth -> projected, framed, simplified shapes (build time)
tools/schedule.mjs       the 63-day calendar
src/server/data/shapes.json   answers + neighbours (server only, ~400 KB)
src/shared/catalog.gen.ts     names, kinds, world placement, km scale (no outlines)
src/shared/geo.ts        rasterise, IoU, normalise, verdict, sanitise (shared, unit-tested)
src/shared/day.ts        UTC day keys, plate numbers, weekly modes
src/server/routes/api.ts init, card, submit, crowd, gallery, react, report, remove, atlas, comment
src/server/core/game.ts  Redis model (see DESIGN.md §4)
src/client/Sheet.tsx     drawing surface + reveal timeline
src/client/render.ts     pencil, overlap (missed hatch, added dots), acetate crowd composite, marching squares
src/client/Result.tsx    story cards (your map, Reddit's map, your move, card + tomorrow) and the summary hub
src/client/replay.ts     Watch Reddit draw: timed tracks, one clock, acetate layers, pencil chorus
src/client/cards.tsx     country cards (art + real score strip, paper-frame fallback), fanned atlas hand, mascot
src/client/senses.ts, sfx.ts   WebAudio sound + haptics engine and the Doodle Atlas preset (copied from the shared engine)
src/client/Panels.tsx    crowd map, gallery, atlas, comment sheet
src/client/splash.tsx    the feed card
tools/mock-server.ts     local harness (fake players, for screenshots only; never shipped)
```

**Geometry pipeline**: the data comes from `world-atlas@2` (Natural Earth 1:50m) and `us-atlas@3` (US Census), both ISC-licensed packages of public-domain data. It is projected to Web Mercator and each shape is framed in a 1000-unit square (with a wide margin in fill mode so neighbours give context). Douglas–Peucker simplification, antimeridian unwrapping, neighbour clipping (Sutherland–Hodgman) and enclave removal (so San Marino doesn't outline the answer) run at build time. There are no network calls at runtime.

## What is real

Every number shown in the app comes from Redis: player counts, averages, percentiles, streaks, reactions. Cold starts say so honestly ("You're the first mapmaker today"). The synthetic players in `tools/mock-server.ts` exist only in the local test harness and never ship.

## Development

From a fresh clone you need Node 24+ and a Reddit account. No API keys or `.env` file are needed: the app uses only Devvit's built-in Redis, scheduler and Reddit API.

1. `npm install`, then `npm run test:unit` (scoring and calendar tests; runs offline).
2. Try it locally without Reddit: `npm run build`, then start the mock server (below) and open http://localhost:5183. Its players are fake and exist only locally.
3. To run it on Reddit: `npx devvit login`, then change `name` in `devvit.json` to an app name you own and `dev.subreddit` to a test subreddit you moderate. `npm run dev` starts a playtest there. `npm run deploy` uploads a version; `npx devvit install <subreddit>` installs it, and the first day's post appears on install.

The shapes in `src/server/data/shapes.json` are committed, so `tools/build-shapes.mjs` is only needed if you change the calendar.

```
npm install
node tools/build-shapes.mjs      # regenerate shapes (only if the calendar changes)
npm run test:unit                # scoring + calendar tests
npm run build && node --import ./tests/resolve-ts.mjs --experimental-strip-types tools/mock-server.ts [day] [--fresh] [--logged-out]
npm run dev                      # devvit playtest
npm run deploy                   # type-check, lint, upload
```

## Daily posts: how they appear, and the fallback

- **Normal path:** the scheduler task `daily-post` (cron `1 0 * * *`, i.e. 00:01 UTC) calls `createDailyPostIfMissing()`. It creates the day's post once (`post:{day}` in Redis), pins the app's prompt comment, puts the post in sticky slot 1 and unpins yesterday's.
- **Automatic backups:** the same function runs again at 00:16 and 01:01 UTC (`daily-post-backup`, `daily-post-late`) and when the first player of a new UTC day opens any Doodle Atlas post. A Redis `SET NX` lock (`lock:post:{day}`) stops two of them racing into a duplicate.
- **If no post has appeared anyway:** a moderator opens the subreddit's ⋯ menu and picks **Post today's Doodle Atlas**. It runs the same idempotent path and opens the existing post if there already is one.
- **A missed earlier day:** use the ⋯ menu → **Post a past Doodle Atlas day** and pick the date. Past days are posted as archive plates (the card says *archive*); they don't take the sticky slot, and their counts start from the real plays on that post.
- **Check:** `npx devvit logs <subreddit>` shows `daily-post: created t3_…` or `already existed`.

## Built during the submission period

The first commit is 2026-12-08 08:28 IST (`7da64d0`, scaffolded from the Devvit React template), inside the hackathon window (2026-11-11 to 2026-12-08). Everything else (the geometry pipeline, scoring, the daily engine, the reveal, the crowd composite, the replay, the cards, the sound) was written after that; the commit history shows each step. Code shared with the team's other entries (the sound engine in `src/client/senses.ts` and `sfx.ts`) was also written during the hackathon.

## AI assistance disclosure

This project was built during the hackathon with an AI coding assistant (Claude, by Anthropic) working under the direction of the team. The assistant wrote most of the code, the design document and these docs; the team set the concept, reviewed the work and made the decisions. No AI runs inside the app; the sound is synthesised in code. Image-model art (FLUX.2-pro): the cut-paper coast scene on the feed card (`src/client/assets/cut-paper.webp`), the pencil mascot sticker (`assets/mascot.webp`) and the collectible country-card paintings (`assets/cards/*.webp`; prompts in the project's `explore/flux-round6/NOTES.md`). The score and plate number on each card are drawn in code from real data, covering the painted placeholder slots; the UI is hand-built in code (canvas/SVG/CSS), and every outline is Natural Earth data.

## Licences

Code: BSD-3-Clause (template licence). Map data: Natural Earth (public domain) via world-atlas / us-atlas (ISC). Fonts: Fraunces and DM Sans (SIL OFL), self-hosted via @fontsource-variable.
