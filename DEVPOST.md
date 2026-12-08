# Doodle Atlas

**Tagline:** Draw today's place from memory, then see what Reddit, all together, thinks it looks like.

## Links

- App listing: https://developers.reddit.com/apps/doodle-atlas
- Subreddit (public demo): https://www.reddit.com/r/DoodleAtlas/
- Demo post (today, #2 Italy, pinned): https://www.reddit.com/r/DoodleAtlas/comments/1yg0r5q/
- Earlier day (#1 France): https://www.reddit.com/r/DoodleAtlas/comments/1yg0s83/
- Development subreddit: https://www.reddit.com/r/doodle_atlas_dev/
- New posts appear daily at 00:01 UTC (scheduler, with automatic backups), pinned, so the subreddit always opens on today's place.

## Screenshots (real Reddit, phone width 390 px)

All taken on the live app in r/DoodleAtlas. The crowd is one drawing because these are the first real plays; the app says so on screen ("The only drawing so far…").

| | | |
|---|---|---|
| ![Feed card](media/390-01-feed-card.png) | ![Drawing](media/390-02-drawing.png) | ![Paper lift](media/390-03-paper-lift.png) |
| ![Reveal](media/390-04-reveal.png) | ![Card earned](media/390-05-card-earned.png) | ![Atlas hand](media/390-06-atlas-hand.png) |
| ![Reddit's Italy](media/390-07-reddits-italy.png) | ![Watch Reddit draw](media/390-08-watch-reddit-draw.png) | |

## Inspiration

Everyone "knows" what Italy looks like until they're handed a pencil. Then the boot gets fat, the heel vanishes and Sicily drifts toward Greece. We wanted a daily ritual built on that gap, with a payoff that only a community can give you: not just *your* Italy, but **Reddit's Italy**, thousands of memories layered into one map.

## What it does

Each day there is one place, a country or a US state, with a weekly difficulty curve:
- **Mon–Wed, Fill the gap:** the neighbours are inked in; you draw the missing place in position.
- **Thu–Sat, Blank page:** just the name; only shape and orientation count.
- **Sunday boss:** a notorious outline (Japan, Chile, Norway, Croatia…).

You draw with a red pencil, lift to close the shape, add islands as extra strokes, and submit. The server scores the drawing and only then sends back the real outline. Your shape lifts off the page like a cut-paper piece while the real outline inks itself underneath; then the overlap shows green, missed land hatched and added sea dotted, with a score and a verdict computed from where you went wrong ("You skipped 2 islands, and the west came up short.").

Next comes **Reddit's Italy**: every player's drawing stacked as a translucent layer, darker where more people drew, with an inked line where at least half of Reddit agrees. Press **Watch Reddit draw** and every stored drawing redraws itself at once, at the speed each pencil really moved, the map darkening layer by layer while a chorus of pencils scratches in stereo. Then you earn the day's **country card**, a gouache collectible with your real score on it, which joins the fanned hand in your **atlas** next to a world map made only of your doodles. There is also a **gallery** with usernames: the sharpest pencils, fresh ink, and a **Hall of Shame** ranked by *Funny* votes (rankings appear once there are 5 drawings). Every day has its own plate number and accent colour, and the result ends with one geographic clue to tomorrow, never the name.

You don't need an account to play. If you log in from the result screen, the drawing you just made (held on the server, so it can't be swapped) is saved to Reddit's map. **Challenge a friend** shares the post through Reddit's share sheet; your friend's feed card then reads "u/you matched 67%. Beat it?".

The feed card changes every day and teases yesterday's crowd map ("Yesterday, 52 of you drew France like this"). Sharing follows Reddit's rules: one pinned prompt per post, and "Comment my score" posts as you, only after a preview.

## How we built it

- **Devvit Web**: React client (inline feed card + expanded game view), Hono server, Redis, scheduler, triggers, menu actions and forms.
- **Geometry pipeline (build time):** Natural Earth 1:50m (public domain) via world-atlas / us-atlas → Web Mercator projection → per-shape framing → Douglas–Peucker simplification → antimeridian unwrapping → neighbour clipping and enclave removal → a compact server-only JSON. The client never receives an outline before submitting.
- **Scoring:** both shapes are rasterised at 128×128 and compared by intersection over union, after normalising centroid and area in the blank-page modes. Only the first submission counts (a race-safe `hSetNX`); the rest is practice.
- **Crowd composite:** up to 400 drawings stacked client-side as multiply-blended acetate layers, with a marching-squares consensus contour.
- **Watch Reddit draw:** each stroke is stored with per-point timing (start, duration and the milliseconds between points, mapped onto the simplified stroke by arc length and validated on the server). The replay interpolates every pencil on one clock and drives up to six panned WebAudio pencil voices from each stroke's live speed.
- **Sound:** WebAudio synthesis only, no audio files: graphite scratch that follows stroke speed, loop-close click and haptic, paper lift and landing, score sweep, sea-wash room tone. Unlocks on the first tap; mute is remembered.
- **Daily engine:** scheduler at 00:01 UTC plus two backup runs and a first-visitor backup, all through one function guarded by a Redis `SET NX` lock, so a day is never missed or doubled.
- **Craft:** a hand-built "Cut-Paper Coast" identity: Fraunces and DM Sans (self-hosted), flat paper stock with square corners, a CSS/SVG cut-paper lift reveal, a 7-colour daily accent rotation, a ghost-pencil first-run demo and pencil mascot, reduced-motion support and mobile-native touch handling. Image-model art: the feed-card coast scene, the pencil mascot sticker and the collectible country-card paintings (FLUX.2-pro). Every number on a card (score, plate number) is rendered in code from real data; the rest of the UI is hand-built.

## Challenges we ran into

- **Making a freehand drawing score fairly.** Raw IoU is honest but harsh, so we kept it honest and made the reveal explain the score visually (overlap, missed, extra) and verbally (the directional verdict).
- **Islands and overseas territories.** France includes French Guiana and Norway includes Svalbard in the source data, so we keep the main landmass plus nearby islands above a per-shape area share. Players can draw islands as extra strokes.
- **Map data edge cases.** Russia's antimeridian crossing smeared across the Scandinavian frames until we unwrapped longitudes. Enclaves (San Marino, the Vatican) would have outlined Italy's gap for free until we removed them.
- **Not leaking the answer.** The answer and the crowd composite (which is effectively a hint) are only served after you've played.
- **Honest small numbers.** On day one the crowd is one drawing. Every caption counts what is really there ("The only drawing so far, redrawn at the speed the pencil really moved") instead of pretending to a crowd.

## Accomplishments that we're proud of

The two-second reveal and the first time you see "Reddit's Italy" appear under your own wobbly line.

## What we learned

Daily games live or die on the second visit. A card for every day you draw, and a replay that gets richer as more people play, gave us reasons to return that don't feel like chores.

## What's next

A weekly "continent tour" theme, attaching a rendered PNG of your drawing to your comment, and community-suggested places.

## Built with

Devvit Web, React, TypeScript, Hono, Redis, Vite, Natural Earth, world-atlas, us-atlas, topojson-client, Canvas 2D.

## Built during the submission period

The repository starts at 2026-12-08 08:28 IST (`05c3ac9`, the Devvit React template) and every feature was built after that, inside the hackathon window; the commit history shows each step.

## AI assistance

Built with an AI coding assistant (Claude, by Anthropic) under the team's direction. See the README for the full disclosure. No AI runs in the app. Image-model art (FLUX.2-pro): the feed card's cut-paper coast scene, the pencil mascot and the country-card paintings. Every number on a card is drawn in code from real data; the UI is hand-built.
