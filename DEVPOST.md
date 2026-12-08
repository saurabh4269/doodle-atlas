# Doodle Atlas

**Tagline:** Draw today's place from memory, then see what Reddit, all together, thinks it looks like.

## Links

- App listing: https://developers.reddit.com/apps/doodle-atlas
- Subreddit: _TBD (r/doodle_atlas_dev)_
- Demo post (today): _TBD_
- Earlier day (archive): _TBD_

## Inspiration

Everyone "knows" what Italy looks like until they're handed a pencil. Then the boot gets fat, the heel vanishes and Sicily drifts toward Greece. We wanted a daily ritual built on that gap, with a payoff that only a community can give you: not just *your* Italy, but **Reddit's Italy**, thousands of memories layered into one map.

## What it does

Each day there is one place, a country or a US state, with a weekly difficulty curve:
- **Mon–Wed, Fill the gap:** the neighbours are inked in; you draw the missing place in position.
- **Thu–Sat, Blank page:** just the name; only shape and orientation count.
- **Sunday boss:** a notorious outline (Japan, Chile, Norway, Croatia…).

You draw with a red pencil, lift to close the shape, add islands as extra strokes, and submit. The server scores the drawing and only then sends back the real outline. It inks itself over your line, the overlap tints green, the misses get hatched, and a rubber-stamp score lands with a verdict computed from where you went wrong ("Recognisable. You lost a chunk of the south.").

Then comes **Reddit's map**: every player's drawing painted as one watercolour wash, with an inked line where at least half of Reddit agrees. After that there is a **gallery** with usernames: the sharpest pencils, fresh ink, and a **Hall of Shame** ranked by 😂 votes. Your own **Doodle Atlas** is a world map made only of your doodles, each placed where the place really is, and it grows by one place a day alongside your streak.

The feed card changes every day and teases yesterday's crowd map ("Yesterday, 52 of you drew France like this"). Sharing follows Reddit's rules: one pinned prompt per post, and "Comment my score" posts as you, only after a preview.

## How we built it

- **Devvit Web**: React client (inline feed card + expanded game view), Hono server, Redis, scheduler, triggers, menu actions and forms.
- **Geometry pipeline (build time):** Natural Earth 1:50m (public domain) via world-atlas / us-atlas → Web Mercator projection → per-shape framing → Douglas–Peucker simplification → antimeridian unwrapping → neighbour clipping and enclave removal → a compact server-only JSON. The client never receives an outline before submitting.
- **Scoring:** both shapes are rasterised at 128×128 and compared by intersection over union, after normalising centroid and area in the blank-page modes. Only the first submission counts (a race-safe `hSetNX`); the rest is practice.
- **Crowd composite:** a client-side density field over up to 400 drawings, painted as watercolour, with a marching-squares consensus contour.
- **Craft:** a hand-built "surveyor's notebook" identity: IM Fell English and Alegreya Sans (self-hosted), CSS/SVG paper grain, compass rose, scale bar computed from real geometry, a graphite-texture pencil, a ghost-pencil first-run demo, optional synthesised sound (off by default), haptics, and reduced-motion support.

## Challenges we ran into

- **Making a freehand drawing score fairly.** Raw IoU is honest but harsh, so we kept it honest and made the reveal explain the score visually (overlap, missed, extra) and verbally (the directional verdict).
- **Islands and overseas territories.** France includes French Guiana and Norway includes Svalbard in the source data, so we keep the main landmass plus nearby islands above a per-shape area share. Players can draw islands as extra strokes.
- **Map data edge cases.** Russia's antimeridian crossing smeared across the Scandinavian frames until we unwrapped longitudes. Enclaves (San Marino, the Vatican) would have outlined Italy's gap for free until we removed them.
- **Not leaking the answer.** The answer and the crowd composite (which is effectively a hint) are only served after you've played.

## Accomplishments that we're proud of

The two-second reveal and the first time you see "Reddit's Italy" bloom in watercolour over your own wobbly line.

## What we learned

Daily games live or die on the second visit. The personal atlas and yesterday's composite gave us reasons to return that don't feel like chores.

## What's next

A weekly "continent tour" theme, attaching a rendered PNG of your drawing to your comment, and community-suggested places.

## Built with

Devvit Web, React, TypeScript, Hono, Redis, Vite, Natural Earth, world-atlas, us-atlas, topojson-client, Canvas 2D.

## AI assistance

Built with an AI coding assistant (Claude, by Anthropic) under the team's direction. See the README for the full disclosure. No AI runs in the app, and no AI-generated images are used.
