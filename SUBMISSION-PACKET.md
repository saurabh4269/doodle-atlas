# Doodle Atlas: Devpost submission packet

Paste-ready fields for the Devpost form. Every number here is real: player counts come from Redis on r/DoodleAtlas; commit, place and version counts come from the repo and `devvit` output. Times are IST (UTC+5:30). The deadline is 2026-12-08 21:00 EST, which is 2026-12-09 07:30 IST.

---

## Project name

Doodle Atlas

## Tagline (≤ 200 characters; this one is 145)

Draw today's country or US state from memory, then see Reddit's version: every drawing stacked like tracing paper, replayed at real pencil speed.

## Links

| Field | Value |
|---|---|
| App listing (developers.reddit.com) | https://developers.reddit.com/apps/doodle-atlas |
| Subreddit | https://www.reddit.com/r/DoodleAtlas/ |
| Demo post (pinned, No. 2 Italy) | https://www.reddit.com/r/DoodleAtlas/comments/1yg0r5q/ |
| Earlier day (No. 1 France, archive plate) | https://www.reddit.com/r/DoodleAtlas/comments/1yg0s83/ |
| Today's post (No. 3 Texas) | TBD: the scheduler posts it at 05:31 IST (00:01 UTC); add the URL after the check |
| Development subreddit | https://www.reddit.com/r/doodle_atlas_dev/ |
| Public repository | TBD (placeholder: not pushed yet) |
| Video | TBD |

## Thumbnail and gallery images (upload order)

1. `games/mental-map/devpost/banner.png`: thumbnail and cover (it is also the r/DoodleAtlas banner)
2. `games/mental-map/devpost/screens-draw.png`
3. `games/mental-map/devpost/paper-lift.gif`
4. `games/mental-map/devpost/screens-atlas.png`
5. `games/mental-map/devpost/screens-daily.png`
6. `games/mental-map/media/390-contact-sheet.png`: every screen at 390 px

## Story ("About the project")

This uses the chosen Steam-style cut-paper section headers. Paste the text below into the story field, then upload each image at its marker. The images, in order:

1. `games/mental-map/devpost/h-draw.png`: DRAW FROM MEMORY, spelled in cut-paper letters. One place a day, one try that counts.
2. `games/mental-map/devpost/screens-draw.png`: Three real screens: the Italy feed card with art from Italy's card, drawing Italy in the gap, and Reddit's Italy with the Watch Reddit draw button
3. `games/mental-map/devpost/h-lift.png`: THE PAPER LIFT, spelled in cut-paper letters. Your shape lifts, the real coast inks in.
4. `games/mental-map/devpost/paper-lift.gif`: Animated: drawing Italy, the paper lift, a 33% practice reveal with its verdict, then the Italy card earned
5. `games/mental-map/devpost/h-crowd.png`: REDDIT'S ITALY, spelled in cut-paper letters. Every drawing, stacked like tracing paper.
6. `games/mental-map/devpost/h-atlas.png`: YOUR ATLAS, spelled in cut-paper letters. One country card for every day you draw.
7. `games/mental-map/devpost/screens-atlas.png`: Three real screens: the France card as the hero of the result with 69%, the atlas as a hand of cards, and an archive plate pointing to today's live plate
8. `games/mental-map/devpost/h-daily.png`: EVERY DAY, spelled in cut-paper letters. Numbered plates, a post at 00:01 UTC, streaks.
9. `games/mental-map/devpost/screens-daily.png`: Three real feed cards at phone width: No. 1 France, No. 2 Italy, No. 3 Texas

---

## Inspiration

Everyone "knows" what Italy looks like until they're handed a pencil. Then the boot gets fat, the heel vanishes and Sicily drifts toward Greece. We built a daily ritual on that gap, with a payoff only a community can give you: not just *your* Italy, but **Reddit's Italy**.

## What it does

**[Image 1: upload `games/mental-map/devpost/h-draw.png` here]**

One place a day, a country or a US state, with a weekly difficulty curve:
- **Mon–Wed, Fill the gap:** the neighbours are inked in; you draw the missing place in position.
- **Thu–Sat, Blank page:** just the name; only shape and orientation count.
- **Sunday boss:** a notorious outline (Japan, Chile, Norway, Croatia…).

One try counts; after that you can practise as much as you like.

**[Image 2: upload `games/mental-map/devpost/screens-draw.png` here]**

**[Image 3: upload `games/mental-map/devpost/h-lift.png` here]**

Submit, and the server scores your drawing and only then sends back the real outline. Your shape lifts off the page like a cut-paper piece while the real coastline inks itself underneath. Green is overlap, hatching is land you missed, dots are sea you added, and the verdict says where you went wrong ("Right idea, drifted east: the north-west edge went missing.").

**[Image 4: upload `games/mental-map/devpost/paper-lift.gif` here]**

**[Image 5: upload `games/mental-map/devpost/h-crowd.png` here]**

Then everyone's drawings stack like tracing paper on top of the real coast, darker where more people drew, with an inked line where at least half of Reddit agrees. Press **▶ Watch Reddit draw** and every stored drawing redraws itself at once, at the speed each pencil really moved, while a chorus of pencils scratches in stereo. A **gallery** shows usernames: the sharpest pencils, fresh ink, and a **Hall of Shame** ranked by *Funny* votes (rankings appear once there are 5 drawings). With only a few drawings, the captions say so ("Your drawing is the first layer — the map sharpens as Reddit draws").

**[Image 6: upload `games/mental-map/devpost/h-atlas.png` here]**

Every day you draw earns that place's collectible **country card**, with your real score and the plate number printed by the app. The card is the hero of the result screen, and it joins the fanned hand in your **atlas**.

**[Image 7: upload `games/mental-map/devpost/screens-atlas.png` here]**

**[Image 8: upload `games/mental-map/devpost/h-daily.png` here]**

Every day is a numbered plate with its own accent colour and its own card art on the feed card. The feed card also carries yesterday's crowd drawing, and the result ends with one geographic clue to tomorrow, never the name. Archive plates still earn a card (not a streak day) and point you to today's live plate.

**[Image 9: upload `games/mental-map/devpost/screens-daily.png` here]**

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

---

## Built with (tags)

devvit, reddit, react, typescript, hono, redis, vite, natural-earth, world-atlas, us-atlas, topojson, canvas, webaudio, css

## Built during the submission period

The submission period ran from 11 Nov 2026 12:00 PST to 8 Dec 2026 18:00 PST. The repository's first commit is `7da64d0` on 08 Dec 08:28 IST (8 Dec 2026), scaffolded from Reddit's Devvit React template. All of the game was written after that, in 45 commits up to `d5698a1` on 09 Dec 00:50 IST, and shipped as versions 0.0.1 to 0.0.21. The full history is in the repo. The milestones (IST):

| When | Commit | What |
|---|---|---|
| 08 Dec 08:28 | `7da64d0` | Scaffold mental-map from the React Devvit template (via upvote-grid) |
| 08 Dec 08:35 | `3b9011e` | Geometry pipeline: 63 Natural Earth shapes, framing, neighbours, schedule |
| 08 Dec 08:51 | `bcd234d` | Full loop: draw, server-scored reveal, crowd composite, gallery, atlas, comments, feed card, mock harness |
| 08 Dec 09:00 | `696a9c1` | Registered doodle-atlas |
| 08 Dec 20:13 | `5eececd` | Save logged-out drawings across login (server-held claim), Challenge a friend share + deeplink banner |
| 08 Dec 20:48 | `7f80279` | Cut-Paper Coast v2 redesign: one-screen result, cut-paper lift, daily plates |
| 08 Dec 21:32 | `d51c110` | Capture per-stroke timing for the 'Watch Reddit draw' replay |
| 08 Dec 21:53 | `cd11712` | Country card of the day: gouache card art, real score/plate strip, fanned atlas hand, mascot |
| 08 Dec 22:01 | `902430c` | Senses pass: shared sound engine, per-point stroke timing, Watch Reddit draw |
| 08 Dec 22:14 | `c5edf69` | Daily-post safety net, Watch Reddit draw entry points, engine parity |
| 08 Dec 22:37 | `3888371` | Judge round 2: card-art feed cover, coast under crowd map, archive links and copy, compact feed header/yesterday row |
| 08 Dec 23:01 | `407aead` | Final Devpost story: cut-paper section headers, real v0.0.17 screen strips, GIF; 390 contact sheet; community banner and… |
| 08 Dec 23:20 | `7b03e04` | Judge round 3: official card and score always lead the hub (practice is a secondary row), practice personal-best note, s… |
| 09 Dec 00:03 | `ee11652` | Judge round 3 notes: Watch pill sits below the map, plain map legend, short thin-crowd ask, gallery label matches the pa… |
| 09 Dec 00:36 | `b1624ea` | Judge round 4: verdict names the biggest mistake (islands only when they are), practice gain stamp, empty frames on a th… |

The sound engine (`src/client/senses.ts`, `sfx.ts`) is shared with the team's other hackathon entries and was also written during the submission period.

## AI-assistance disclosure

This project was built during the hackathon with an AI coding assistant (Claude, by Anthropic) working under the team's direction. The assistant wrote most of the code, the design document and these docs. The team set the concept, reviewed the work and made the decisions. No AI runs inside the app, and the sound is synthesised in code.

Image-model art (FLUX.2-pro): the cut-paper coast scene on the feed card, the pencil mascot sticker and the collectible country-card paintings. The score and plate number on each card are drawn in code from real data. The UI is hand-built in code (canvas, SVG, CSS), and every outline is Natural Earth data. The Devpost section headers are cut-paper letters set in Fraunces by a script (`devpost/tools/build.py`), not generated images.

## Real numbers, for reference

- 63 hand-ordered days (9 weeks) of countries and US states. A new one is posted daily at 00:01 UTC.
- Players so far: one drawing each on No. 1 France (69%) and No. 2 Italy (32%), both by the team's test account. The app shows these counts honestly ("Yours is the first drawing").
- 10 unit tests (scoring, verdicts, calendar).
- Four rounds of cold-judge review. The last one scored 9/9/9/9 (UX, polish, Reddit-native, daily fit).

## Optional: Developer Platform feedback

Survey: https://forms.gle/dW45UgK6SctevE756. Our notes are in `feedback/mental-map.md`.
