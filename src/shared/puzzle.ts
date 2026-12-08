// Upvote Grid puzzle logic, shared by client and server so the server can
// re-check every solve the client submits.

export const SIZE = 5;
export const CELLS = SIZE * SIZE;

/** Puzzle #1 is 2026-12-01 (UTC). */
const EPOCH_UTC = Date.UTC(2026, 11, 1);
const DAY_MS = 24 * 60 * 60 * 1000;

/** true = upvote (solved state), false = downvote */
export type Grid = boolean[];

export const dayKeyFor = (date: Date): string => date.toISOString().slice(0, 10);

export const todayKey = (): string => dayKeyFor(new Date());

export const isDayKey = (value: unknown): value is string =>
  typeof value === 'string' && /^\d{4}-\d{2}-\d{2}$/.test(value);

export const puzzleNumber = (dayKey: string): number =>
  Math.floor((Date.parse(`${dayKey}T00:00:00Z`) - EPOCH_UTC) / DAY_MS) + 1;

export const prettyDay = (dayKey: string): string =>
  new Date(`${dayKey}T00:00:00Z`).toLocaleDateString('en-US', {
    month: 'short',
    day: 'numeric',
    timeZone: 'UTC',
  });

const hashString = (s: string): number => {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 16777619);
  }
  return h >>> 0;
};

const mulberry32 = (seed: number) => {
  let a = seed;
  return () => {
    a = (a + 0x6d2b79f5) | 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
};

export const neighbours = (i: number): number[] => {
  const r = Math.floor(i / SIZE);
  const c = i % SIZE;
  const out = [i];
  if (r > 0) out.push(i - SIZE);
  if (r < SIZE - 1) out.push(i + SIZE);
  if (c > 0) out.push(i - 1);
  if (c < SIZE - 1) out.push(i + 1);
  return out;
};

export const press = (grid: Grid, i: number): Grid => {
  const next = grid.slice();
  for (const n of neighbours(i)) next[n] = !next[n];
  return next;
};

export const isSolved = (grid: Grid): boolean => grid.every(Boolean);

/**
 * Fewest taps that solve the grid. On a 5x5 board the first row of taps
 * decides every other tap ("chasing" each downvote down a row), so trying all
 * 32 first-row choices finds every solution.
 */
export const minimumMoves = (grid: Grid): number => {
  let best = Infinity;
  for (let mask = 0; mask < 1 << SIZE; mask++) {
    let g = grid.slice();
    let count = 0;
    for (let c = 0; c < SIZE; c++) {
      if (mask & (1 << c)) {
        g = press(g, c);
        count++;
      }
    }
    for (let r = 1; r < SIZE; r++) {
      for (let c = 0; c < SIZE; c++) {
        if (!g[(r - 1) * SIZE + c]) {
          g = press(g, r * SIZE + c);
          count++;
        }
      }
    }
    if (isSolved(g)) best = Math.min(best, count);
  }
  return best;
};

export type Puzzle = {
  dayKey: string;
  number: number;
  start: Grid;
  par: number;
};

/** Harder later in the week: Monday 4 scramble taps up to Sunday 9. */
const scrambleTaps = (dayKey: string): number => {
  const weekday = new Date(`${dayKey}T00:00:00Z`).getUTCDay(); // 0 = Sunday
  return [9, 4, 5, 6, 7, 8, 8][weekday] ?? 6;
};

export const puzzleFor = (dayKey: string): Puzzle => {
  const rand = mulberry32(hashString(`upvote-grid:${dayKey}`));
  const taps = scrambleTaps(dayKey);
  for (let attempt = 0; attempt < 50; attempt++) {
    const chosen = new Set<number>();
    while (chosen.size < taps) chosen.add(Math.floor(rand() * CELLS));
    let grid: Grid = new Array<boolean>(CELLS).fill(true);
    for (const i of chosen) grid = press(grid, i);
    const par = minimumMoves(grid);
    // Skip boards that are too easy for the day.
    if (par >= Math.max(3, taps - 2)) {
      return { dayKey, number: puzzleNumber(dayKey), start: grid, par };
    }
  }
  // Fallback: still deterministic, just less picky.
  let grid: Grid = new Array<boolean>(CELLS).fill(true);
  for (const i of [0, 6, 12, 18, 24].slice(0, taps)) grid = press(grid, i);
  return { dayKey, number: puzzleNumber(dayKey), start: grid, par: minimumMoves(grid) };
};

/** Replays a list of taps and says whether they solve the puzzle. */
export const checkSolution = (puzzle: Puzzle, moves: number[]): boolean => {
  let g = puzzle.start;
  for (const m of moves) {
    if (!Number.isInteger(m) || m < 0 || m >= CELLS) return false;
    g = press(g, m);
  }
  return isSolved(g);
};

export const gridEmoji = (grid: Grid): string => {
  const rows: string[] = [];
  for (let r = 0; r < SIZE; r++) {
    rows.push(
      grid
        .slice(r * SIZE, r * SIZE + SIZE)
        .map((up) => (up ? '🟧' : '🟦'))
        .join('')
    );
  }
  return rows.join('\n');
};

export const formatTime = (seconds: number): string => {
  const m = Math.floor(seconds / 60);
  const s = seconds % 60;
  return `${m}:${s.toString().padStart(2, '0')}`;
};

/** The exact comment text posted by "Brag in the comments" (also shown in the confirm dialog). */
export const shareLine = (number: number, par: number, moves: number, seconds: number): string => {
  const delta = moves - par;
  const verdict = delta === 0 ? 'right on par 🎯' : delta < 0 ? 'under par?!' : `${delta} over par`;
  return `⬆️ Upvote Grid #${number}: ${moves} taps in ${formatTime(seconds)}, ${verdict} (par ${par})`;
};
