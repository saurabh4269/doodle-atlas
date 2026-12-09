# Doodle Atlas

**Tagline:** Draw Italy from memory. Reddit is watching.

## Links

- App listing: https://developers.reddit.com/apps/doodle-atlas
- Subreddit (public demo): https://www.reddit.com/r/DoodleAtlas/
- Demo post (No. 2 Italy, with the crowd map): https://www.reddit.com/r/DoodleAtlas/comments/1yg0r5q/
- Today's post (No. 3 Texas, pinned, posted by the scheduler at 05:31 IST): https://www.reddit.com/r/DoodleAtlas/comments/1ygc8cj/
- Earlier day (No. 1 France): https://www.reddit.com/r/DoodleAtlas/comments/1yg0s83/
- Development subreddit: https://www.reddit.com/r/doodle_atlas_dev/
- Source code: https://github.com/saurabh4269/doodle-atlas
- A new place is posted daily at 00:01 UTC (scheduler, with automatic backups) and pinned, so the subreddit always opens on today's place.

> Story images live in `devpost/` (Steam-style cut-paper headers, real-screen strips and a GIF). Every phone screen in them is a real screenshot of Doodle Atlas (v0.0.17–0.0.21) on r/DoodleAtlas. Upload them in this order when pasting the story into Devpost.

---

## Inspiration

Everyone "knows" what Italy looks like until they're handed a pencil. Then the boot gets fat, the heel vanishes and Sicily drifts toward Greece. We built a daily ritual on that gap, with a payoff only a community can give you: not just *your* Italy, but **Reddit's Italy**.

## What it does

![DRAW FROM MEMORY, spelled in cut-paper letters. One place a day, one try that counts.](devpost/h-draw.png)

One place a day, a country or a US state, with a weekly difficulty curve:
- **Mon–Wed, Fill the gap:** the neighbours are inked in; you draw the missing place in position.
- **Thu–Sat, Blank page:** just the name; only shape and orientation count.
- **Sunday boss:** a notorious outline (Japan, Chile, Norway, Croatia…).

One try counts; after that you can practise as much as you like.

![Three real screens: the Italy feed card with art from Italy's card, drawing Italy in the gap, and Reddit's Italy with the Watch Reddit draw button](devpost/screens-draw.png)

![THE PAPER LIFT, spelled in cut-paper letters. Your shape lifts, the real coast inks in.](devpost/h-lift.png)

Submit, and the server scores your drawing and only then sends back the real outline. Your shape lifts off the page like a cut-paper piece while the real coastline inks itself underneath. Green is overlap, hatching is land you missed, dots are sea you added, and the verdict says where you went wrong ("Right idea, drifted east: the north-west edge went missing.").

![Animated: drawing Italy, the paper lift, a 33% practice reveal with its verdict, then the Italy card earned](devpost/paper-lift.gif)

![REDDIT'S ITALY, spelled in cut-paper letters. Every drawing, stacked like tracing paper.](devpost/h-crowd.png)

Then everyone's drawings stack like tracing paper on top of the real coast, darker where more people drew, with an inked line where at least half of Reddit agrees. Press **▶ Watch Reddit draw** and every stored drawing redraws itself at once, at the speed each pencil really moved, while a chorus of pencils scratches in stereo. A **gallery** shows usernames: the sharpest pencils, fresh ink, and a **Hall of Shame** ranked by *Funny* votes (rankings appear once there are 5 drawings). With only a few drawings, the captions say so ("Your drawing is the first layer — the map sharpens as Reddit draws").

![YOUR ATLAS, spelled in cut-paper letters. One country card for every day you draw.](devpost/h-atlas.png)

Every day you draw earns that place's collectible **country card**, with your real score and the plate number printed by the app. The card is the hero of the result screen, and it joins the fanned hand in your **atlas**.

![Three real screens: the France card as the hero of the result with 69%, the atlas as a hand of cards, and an archive plate pointing to today's live plate](devpost/screens-atlas.png)

![EVERY DAY, spelled in cut-paper letters. Numbered plates, a post at 00:01 UTC, streaks.](devpost/h-daily.png)

Every day is a numbered plate with its own accent colour and its own card art on the feed card. The feed card also carries yesterday's crowd drawing, and the result ends with one geographic clue to tomorrow, never the name. Archive plates still earn a card (not a streak day) and point you to today's live plate.

![Three real feed cards at phone width: No. 1 France, No. 2 Italy, No. 3 Texas](devpost/screens-daily.png)

You don't need an account to play. If you log in from the result screen, the drawing you just made (held on the server, so it can't be swapped) is saved to Reddit's map. **Challenge a friend** shares the post through Reddit's share sheet; your friend's feed card then reads "u/you matched 67%. Beat it?". "Comment my score" posts as you, only after a preview.

## How we built it

- **Devvit Web**: React client (inline feed card + expanded game view), Hono server, Redis, scheduler, triggers, menu actions and forms.
- **Geometry pipeline (build time):** Natural Earth 1:50m (public domain) via world-atlas / us-atlas → Web Mercator → per-shape framing → Douglas–Peucker simplification → antimeridian unwrapping → neighbour clipping and enclave removal → a compact server-only JSON. The client never receives an outline before submitting.
- **Scoring:** both shapes are rasterised at 128×128 and compared by intersection over union, after normalising centroid and area in the blank-page modes. Only the first submission counts (a race-safe `hSetNX`); the rest is practice.
- **Crowd composite:** up to 400 drawings stacked client-side as multiply-blended acetate layers over the faint real coast, with a marching-squares consensus contour.
- **Watch Reddit draw:** each stroke is stored with per-point timing (start, duration and the milliseconds between points, mapped onto the simplified stroke by arc length and validated on the server). The replay moves every pencil on one clock and drives up to six panned WebAudio pencil voices from each stroke's live speed.
- **Sound:** WebAudio synthesis only, no audio files: graphite scratch that follows stroke speed, loop-close click and haptic, paper lift and landing, score sweep, sea-wash room tone. Mute is remembered.
- **Daily engine:** scheduler at 00:01 UTC plus two backup runs and a first-visitor backup, all through one function guarded by a Redis `SET NX` lock, so a day is never missed or doubled. Today's post is pinned and yesterday's unpinned.
- **Craft:** a hand-built "Cut-Paper Coast" identity: Fraunces and DM Sans (self-hosted), flat paper stock, a CSS/SVG cut-paper lift, a 7-colour daily accent rotation, a ghost-pencil first-run demo and a pencil mascot, reduced-motion support and touch handling.

## Challenges we ran into

- **Fair scores for wobbly lines.** Raw IoU is honest but harsh, so we kept it honest and made the reveal explain the score in pictures (overlap, missed, extra) and words (the directional verdict).
- **Islands and overseas territories.** France includes French Guiana and Norway includes Svalbard in the source data, so we keep the main landmass plus nearby islands above a per-shape area share. Players draw islands as extra strokes.
- **Map data edge cases.** Russia's antimeridian crossing smeared across the Scandinavian frames until we unwrapped longitudes. San Marino and the Vatican would have outlined Italy's gap for free until we removed enclaves.
- **Not leaking the answer.** The answer and the crowd composite (effectively a hint) are only served after you've played. The feed card art is a close crop of the day's card painting, so it never shows the outline.
- **Honest small numbers.** On day one the crowd is one drawing. Every caption counts what is really there instead of pretending to a crowd.

## Accomplishments that we're proud of

The two-second reveal, the card that pops out of it, and the first time "Reddit's Italy" appears under your own wobbly line.

## What we learned

Daily games live or die on the second visit. A card for every day you draw, and a replay that gets richer as more people play, give you reasons to come back that don't feel like chores.

## What's next

A weekly continent tour, a rendered PNG of your drawing in your comment, and community-suggested places.

## Built with

Devvit Web, React, TypeScript, Hono, Redis, Vite, Natural Earth, world-atlas, us-atlas, topojson-client, Canvas 2D, WebAudio.

## Built during the submission period

The repository starts at 2026-12-08 08:28 IST (`7da64d0`, the Devvit React template), and every feature was built after that, inside the hackathon window. The commit history shows each step.

## AI assistance

Built with an AI coding assistant (Claude, by Anthropic) under the team's direction; see the README for the full disclosure. No AI runs in the app. Image-model art (FLUX.2-pro): the original cut-paper coast scene, the pencil mascot and the country-card paintings. Every number on a card (score, plate number) is drawn in code from real data, and the UI is hand-built. The Devpost section headers are cut-paper letters set in Fraunces by a script (`devpost/tools/build.py`), not generated images.

## Screenshots (real Reddit, phone width 390 px)

| | | |
|---|---|---|
| ![Feed card](media/390-01-feed-card.png) | ![Drawing](media/390-02-drawing.png) | ![Paper lift](media/390-03-paper-lift.png) |
| ![Reveal](media/390-04-reveal.png) | ![Card earned](media/390-05-card-earned.png) | ![Atlas hand](media/390-06-atlas-hand.png) |
| ![Reddit's Italy](media/390-07-reddits-italy.png) | ![Watch Reddit draw](media/390-08-watch-reddit-draw.png) | |

A full contact sheet of the final state at 390 px is in `media/390-contact-sheet.png`.
