import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CELLS, SIZE, checkSolution, isSolved, minimumMoves, press, puzzleFor, puzzleNumber, type Grid } from '../src/shared/puzzle.ts';

// Light-chasing solver used only to check the generator.
const solve = (grid: Grid): number[] | null => {
  let best: number[] | null = null;
  for (let mask = 0; mask < 1 << SIZE; mask++) {
    let g = grid.slice();
    const moves: number[] = [];
    for (let c = 0; c < SIZE; c++) if (mask & (1 << c)) { g = press(g, c); moves.push(c); }
    for (let r = 1; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++)
        if (!g[(r - 1) * SIZE + c]) { g = press(g, r * SIZE + c); moves.push(r * SIZE + c); }
    if (isSolved(g) && (!best || moves.length < best.length)) best = moves;
  }
  return best;
};

test('puzzle #1 is 2026-12-01', () => {
  assert.equal(puzzleNumber('2026-12-01'), 1);
  assert.equal(puzzleNumber('2026-12-08'), 8);
});

test('90 days of puzzles are deterministic, unsolved and solvable in par', () => {
  const start = Date.UTC(2026, 11, 1);
  for (let d = 0; d < 90; d++) {
    const day = new Date(start + d * 86400000).toISOString().slice(0, 10);
    const p = puzzleFor(day);
    assert.deepEqual(p, puzzleFor(day));
    assert.equal(p.start.length, CELLS);
    assert.ok(!isSolved(p.start), day);
    assert.ok(p.par >= 3, `${day} par ${p.par}`);
    const moves = solve(p.start);
    assert.ok(moves, day);
    assert.equal(moves.length, p.par);
    assert.ok(checkSolution(p, moves));
    assert.equal(minimumMoves(p.start), p.par);
  }
});

test('checkSolution rejects bad input', () => {
  const p = puzzleFor('2026-12-08');
  assert.equal(checkSolution(p, []), false);
  assert.equal(checkSolution(p, [99]), false);
  assert.equal(checkSolution(p, [1.5]), false);
});
