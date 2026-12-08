# Upvote Grid: a daily flip puzzle that lives in a Reddit post

Every day a new 5×5 grid of upvotes and downvotes drops in the subreddit. Tap a tile to flip it **and** its
neighbours (up, down, left, right). Turn every tile into an orange upvote in as few taps as you can.

## How to play
1. Open today's **Upvote Grid #N** post and press **Play today's grid**.
2. Tap a tile: it and the tiles touching its sides flip (upvote ↔ downvote).
3. Make the whole board orange. **Par** is the fewest taps that can solve today's grid; it's computed exactly, so par is always reachable.
4. Fewer taps rank higher on the daily leaderboard; time breaks ties. Use **Undo** and **Restart** freely; play again to improve your best.
5. Solve every day to grow your 🔥 streak. Grids get harder through the week (Monday easiest, Sunday hardest).
6. Optional: **Brag in the comments** posts your result (e.g. `⬆️ Upvote Grid #8: 5 taps in 0:41, right on par 🎯 (par 5)`)
   from your account, only after you confirm the exact text in a dialog.

## Demo
- App listing: _TBD (developers.reddit.com link)_
- Demo post: _TBD (public test subreddit post)_
- Video: _TBD_

## How it uses Reddit's Developer Platform (Devvit Web)
| Feature | Where |
|---|---|
| Interactive post with inline splash (board preview, solvers, top player) + expanded game view | `src/client/splash.tsx`, `src/client/game.tsx`, `devvit.json` `post.entrypoints` |
| **Scheduler** cron posts a new puzzle daily at 00:05 UTC (idempotent: one post per day) | `src/server/routes/scheduler.ts`, `src/server/core/post.ts` |
| **postData** stores the puzzle day on each post, so old posts keep their own grid and leaderboard | `src/server/core/post.ts`, `src/server/routes/api.ts` |
| **Redis** sorted set leaderboard per day, per-player streaks and best results | `src/server/core/game.ts` |
| **Server-side verification**: the server replays the taps on its own copy of the puzzle before saving a score | `src/server/routes/api.ts` `/api/solve`, `src/shared/puzzle.ts` |
| **User actions** (`runAs: 'USER'`, `SUBMIT_COMMENT`) behind an explicit confirm dialog; never required to play | `/api/share`, confirm modal in `game.tsx` |
| Mod menu item "Post today's Upvote Grid", `onAppInstall` trigger posts the first puzzle | `src/server/routes/menu.ts`, `triggers.ts` |
| Logged-out players can play; a login prompt is offered to save the score | `showLoginPrompt` in `game.tsx` |

## The puzzle
The board is seeded from the UTC date, so everyone gets the same grid. The generator starts from an all-upvote board and
applies 4 to 9 random taps (by weekday), then computes the true minimum (par) by trying all 32 first-row choices and
"chasing" downvotes down the board. Boards that come out too easy for the day are re-rolled. `npm run test:unit` checks 90 days of puzzles.

## Run it
```bash
npm install
npx devvit login        # once
npm run dev             # playtest in your dev subreddit
npm run test:unit && npm run test:types && npm run lint
npm run deploy          # upload a new version
```

## What is real vs mocked
Everything is real: puzzles, leaderboards, streaks and comments are live on Reddit. Nothing is mocked.

## Built during the hackathon
Started 2026-12-08 from the official `reddit/devvit-template-react` (counter example removed). All game logic, server routes,
UI and the scheduler are new.

## AI assistance
Built with Claude Code (Anthropic) as a coding agent for scaffolding, game logic, UI and docs. The team reviewed the design,
the Devvit integration and the demo flow.

## License
BSD-3-Clause (from the template).
