import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { mapShape, scoreDrawing, verdict, sanitise, type Shape } from '../src/shared/geo.ts';
import { puzzleFor } from '../src/shared/day.ts';

const shapes = JSON.parse(fs.readFileSync(new URL('../src/server/data/shapes.json', import.meta.url), 'utf8'));
const italy: Shape = shapes.italy.parts;

test('perfect drawing scores ~100%', () => {
  assert.ok(scoreDrawing(italy, italy, true).iou > 0.99);
});

test('blank mode ignores position and scale but not rotation', () => {
  const moved = mapShape(italy, (x, y) => [x * 0.5 + 100, y * 0.5 + 40]);
  assert.ok(scoreDrawing(moved, italy, false).iou > 0.95);
  assert.ok(scoreDrawing(moved, italy, true).iou < 0.5);
  const flipped = mapShape(italy, (x, y) => [1000 - x, y]);
  assert.ok(scoreDrawing(flipped, italy, false).iou < 0.6);
});

test('a circle is a poor Chile', () => {
  const circle: Shape = [Array.from({ length: 40 }, (_, i) => [500 + 200 * Math.cos(i / 6.366), 500 + 200 * Math.sin(i / 6.366)]).flat().map(Math.round)];
  const r = scoreDrawing(circle, shapes.chile.parts, false);
  assert.ok(r.iou < 0.3, String(r.iou));
  assert.ok(verdict(r).length > 10);
});

test('sanitise rejects junk and tiny shapes', () => {
  assert.equal(sanitise('x'), null);
  assert.equal(sanitise([[1, 2, 3]]), null);
  assert.equal(sanitise([[0, 0, 10, 0, 10, 10]]), null);
  assert.ok(sanitise([[0, 0, 500, 0, 500, 500, 0, 500]]));
});

test('calendar: plate 2 is Italy on Tue 8 Dec, fill mode; Sunday is boss', () => {
  const p = puzzleFor('2026-12-08');
  assert.equal(p.number, 2);
  assert.equal(p.id, 'italy');
  assert.equal(p.mode, 'fill');
  assert.equal(puzzleFor('2026-12-13').mode, 'boss');
  for (let i = 0; i < 70; i++) {
    const d = new Date(Date.UTC(2026, 11, 7 + i));
    const dow = d.getUTCDay();
    const mode = puzzleFor(d.toISOString().slice(0, 10)).mode;
    assert.equal(mode, dow === 0 ? 'boss' : dow >= 4 ? 'blank' : 'fill');
  }
});

test('the verdict names the biggest mistake, not the islands by default', () => {
  const main = [...italy].sort((a, b) => b.length - a.length)[0]!;
  let cx = 0;
  for (let i = 0; i < main.length; i += 2) cx += main[i]!;
  cx /= main.length / 2;
  const eastSpill = mapShape([main], (x, y) => [x > cx ? cx + (x - cx) * 2.4 : x, y]);
  const v1 = verdict(scoreDrawing(eastSpill, italy, true));
  assert.match(v1, /east/);
  assert.doesNotMatch(v1, /^[^.]*\. You skipped/);
  const mainlandOnly = mapShape([main], (x, y) => [x + 25, y]);
  assert.match(verdict(scoreDrawing(mainlandOnly, italy, true)), /skipped both islands/);
});
