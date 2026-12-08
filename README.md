# Doodle Atlas

**Draw today's place from memory. Then see what Reddit, all together, thinks it looks like.**

A daily Devvit game for Reddit's Game of the Day hackathon. Each day there is one place (a country or a US state) to draw from memory. You get one try that counts, then a two-second reveal: the real outline inks itself over your pencil line, with the overlap tinted and the misses hatched. Then comes the part only Reddit can give you: **everyone's drawings layered into one watercolour map**, with an inked line where at least half of the players agree. That line is "Reddit's Italy".

- App: `doodle-atlas` (internal code name and folder: *mental-map*)
- App listing: https://developers.reddit.com/apps/doodle-atlas
- Subreddit: https://www.reddit.com/r/doodle_atlas_dev/
- Demo post (today, #2 Italy): https://www.reddit.com/r/doodle_atlas_dev/comments/1yfn14l/
- Earlier day (#1 France): https://www.reddit.com/r/doodle_atlas_dev/comments/1yfnxd2/

![Feed card on Reddit](media/1-feed-card-desktop.png)

More real screenshots from Reddit are in `media/`: the reveal, Reddit's Italy, the personal atlas, the comment consent sheet, and phone width (390 px).

## How to play

1. Open today's post and tap **Draw it →**.
2. Draw the outline in one go; lifting your finger closes the shape. Islands? Add more strokes (up to 8). You can Undo or Clear as often as you like before you submit.
3. **Submit.** The server scores your drawing and only then sends the real outline back. There is no way to peek.
4. Read your stamp (overlap %), your percentile and your streak, then tap **See Reddit's Italy** for the crowd map and the gallery.

**Weekly difficulty curve** (by UTC day):

| Days | Mode | What you get |
|---|---|---|
| Mon–Wed | **Fill the gap** | Neighbouring countries or states are drawn in sepia ink. Draw the missing place in position. Scored in place. |
| Thu–Sat | **Blank page** | Just the name. Position and size don't matter; shape and orientation do. |
| Sun | **Sunday boss** | A notorious outline (Japan, Chile, Norway, Greece, Croatia, New Zealand, Maryland, Denmark, Michigan). Blank page. |

## Features

- **Freehand drawing that feels like a pencil**: pointer events with coalesced samples, smoothing and resampling, graphite-grain rendering (three jittered passes) and speed-sensitive line width. The touch surface only claims touches inside the expanded game view, never in the feed.
- **No-peek, server-verified scoring**: the answer outlines live only in the server bundle. The client sends its line; the server rasterises both shapes at 128×128 and returns IoU. In blank modes both shapes are first normalised (centroid and area; orientation kept). Only the **first submission of the day counts**; later ones are clearly labelled practice and never stored.
- **The reveal**: the true outline inks itself on, the overlap tints verdigris, the missed area is red-hatched, a rubber-stamp score lands (with a haptic tick), and a verdict is computed from where your error is ("Recognisable. You lost a chunk of the south."). Fill-the-gap reveals include a real scale bar (km from the geometry).
- **Reddit's map (crowd composite)**: up to 400 drawings rendered client-side into a density field, painted as Prussian-blue watercolour. Marching squares then draw the **consensus outline** where at least 50% of players agree. Layers can be toggled (Reddit / Real / Yours).
- **Gallery and Hall of Shame**: *Sharpest pencils* (top 3), *Hall of Shame* (low scores ranked by 😂 votes, ignoring near-empty scribbles), and *Fresh ink*. Every card shows the username. Reactions 🎯 / 😂 allow one each per player. There is ⚑ Report (auto-hidden at 3 reports) and a **moderator-only Remove**, checked server-side with `reddit.getModerators`.
- **Your Doodle Atlas (retention)**: a parchment world map made only of *your* doodles, each placed where the place really is, scaled to its true size, and tinted by score. It grows by one place a day, next to your streak, count and average.
- **Yesterday panel**: the draw screen and the feed card show yesterday's crowd composite, the sharpest pencil and the top Hall-of-Shame entry.
- **Feed card (inline splash)**: a tiny, scroll-free card with today's name, mode, real player count and average, and yesterday's composite as a teaser. There is no drawing inline (scroll-trap guidance).
- **Comment my score, the allowed way**: the app pins one prompt comment per daily post ("Show us your Italy 👇", distinguished and stickied). **Comment my score** opens a preview sheet. A score-only comment is posted *as the user* as a reply to the pinned comment. With the player's own message it goes top-level. It is never automatic and never combined with another action.
- **Daily engine**: a scheduler cron (`00:01 UTC`) creates the day's post idempotently (`post:{day}`). The day travels in `postData`, so old posts keep their own place. `onAppInstall` posts the first one. Mod menu items: *Post today's Doodle Atlas* and *Post a past Doodle Atlas day* (a form).
- **Logged-out players** can draw and see their reveal without logging in. The result card says *Log in to save it*. Following Reddit's logged-out guide, the server keeps that first logged-out drawing for 2 days under a random claim id (`claim:{id}`); the client holds only the id. After `showLoginPrompt` reloads the page, `/api/claim` saves exactly that drawing as the player's first play. It was made before the answer was shown, and a client can't swap in another drawing.
- **Challenge a friend**: `showShareSheet` shares the post with deeplink data (`{t:'dc', d, s, u}`). Whoever opens the link sees "u/name matched 67%. Beat it?" on the feed card and the draw screen, then "You beat u/name's 67%" (or not) on the result. Share data is treated as untrusted: it is validated, shown only as what the sender says, and ignored on your own link. When fewer than 10 people have drawn, the crowd map offers the same button ("Thin crowd. Challenge a friend to add a drawing").
- **Craft details**: self-hosted OFL fonts (IM Fell English, Alegreya Sans), a CSS/SVG paper grain (no images), a compass rose, plate numbers, the first-run ghost pencil demo, optional synthesised sound (pencil scratch, ink tock, stamp; **off by default**), `prefers-reduced-motion` support, AA contrast, and layouts tested at 360 px and desktop.

## Content

63 hand-ordered days (9 weeks) of countries and US states, then the calendar repeats. Shapes were chosen to be recognisable and fair: politically contested outlines were left out, and countries with many islands were saved for boss days. Tiny islands (< 0.4–3% of a shape's area, set per shape) and overseas territories are dropped from the answer, so nobody is punished for skipping them.

## Devvit features used

Devvit Web (React client + Hono server), inline `default` entry + expanded `game` entry (`requestExpandedMode`), `postData`, Redis (hashes, sorted sets, `hSetNX` for race-safe first plays, `hIncrBy`, TTLs), scheduler cron, `onAppInstall` trigger, moderator menu items and a menu form, `reddit.submitCustomPost`, `submitComment` with `runAs: 'APP'` + `distinguish(true)` for the pinned prompt and `runAs: 'USER'` for player comments, `getModerators`, `getCurrentUsername`, `showLoginPrompt`.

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
src/client/render.ts     pencil, ink-on, hatching, watercolour composite, marching squares
src/client/Panels.tsx    crowd, gallery, atlas, comment sheet
src/client/splash.tsx    the feed card
tools/mock-server.ts     local harness (fake players, for screenshots only; never shipped)
```

**Geometry pipeline**: the data comes from `world-atlas@2` (Natural Earth 1:50m) and `us-atlas@3` (US Census), both ISC-licensed packages of public-domain data. It is projected to Web Mercator and each shape is framed in a 1000-unit square (with a wide margin in fill mode so neighbours give context). Douglas–Peucker simplification, antimeridian unwrapping, neighbour clipping (Sutherland–Hodgman) and enclave removal (so San Marino doesn't outline the answer) run at build time. There are no network calls at runtime.

## What is real

Every number shown in the app comes from Redis: player counts, averages, percentiles, streaks, reactions. Cold starts say so honestly ("You're the first mapmaker today"). The synthetic players in `tools/mock-server.ts` exist only in the local test harness and never ship.

## Development

```
npm install
node tools/build-shapes.mjs      # regenerate shapes (only if the calendar changes)
npm run test:unit                # scoring + calendar tests
npm run build && node --import ./tests/resolve-ts.mjs --experimental-strip-types tools/mock-server.ts [day] [--fresh] [--logged-out]
npm run dev                      # devvit playtest
npm run deploy                   # type-check, lint, upload
```

## AI assistance disclosure

This project was built during the hackathon with an AI coding assistant (Claude, by Anthropic) working under the direction of the team. The assistant wrote most of the code, the design document and these docs; the team set the concept, reviewed the work and made the decisions. No AI runs inside the app, and no AI-generated images are used: all visuals are drawn in code (canvas/SVG), and the outlines are Natural Earth data.

## Licences

Code: BSD-3-Clause (template licence). Map data: Natural Earth (public domain) via world-atlas / us-atlas (ISC). Fonts: IM Fell English and Alegreya Sans (SIL OFL), self-hosted via @fontsource.
