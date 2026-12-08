import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pack, packWithTiming, sanitiseTiming, unpack, unpackTiming } from '../src/shared/geo.ts';

const shape = [
  [0, 0, 100, 0, 100, 100, 0, 100], // 4 points
  [200, 200, 300, 200, 300, 300], // 3 points
];

test('timing rides along without changing the shape', () => {
  const t = sanitiseTiming([[0, 1200], [1500, 400]], shape);
  const s = packWithTiming(shape, t);
  assert.deepEqual(unpack(s), shape);
  assert.deepEqual(unpackTiming(s), [[0, 1200], [1500, 400]]);
  assert.equal(unpackTiming(pack(shape)), null);
});

test('per-point steps are kept when they match the points', () => {
  const t = sanitiseTiming([[0, 900, 300, 300, 300], [1500, 400, 200, 200]], shape)!;
  assert.deepEqual(t, [[0, 900, 300, 300, 300], [1500, 400, 200, 200]]);
  const s = packWithTiming(shape, t);
  assert.deepEqual(unpack(s), shape);
  assert.deepEqual(unpackTiming(s), t);
});

test('per-point steps that do not match fall back to start + duration', () => {
  const t = sanitiseTiming([[0, 900, 300, 300], [1500, 400, 'x', 200]], shape)!;
  assert.deepEqual(t, [[0, 900], [1500, 400]]);
  const capped = sanitiseTiming([[0, 900, 9e9, -4, 1.6], [10, 10]], shape)!;
  assert.deepEqual(capped[0], [0, 900, 5000, 0, 2]);
});

test('bad timing is dropped, not trusted', () => {
  assert.equal(sanitiseTiming([[0, 10]], shape), null); // wrong length
  assert.equal(sanitiseTiming([[0, 'x'], [1, 2]], shape), null);
  assert.equal(sanitiseTiming('nope', shape), null);
  const t = sanitiseTiming([[500, 9e9], [100, -5]], shape)!;
  assert.deepEqual(t, [[500, 120000], [500, 1]]); // capped, monotonic, positive
});
