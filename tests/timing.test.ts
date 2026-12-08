import assert from 'node:assert/strict';
import { test } from 'node:test';
import { pack, packWithTiming, sanitiseTiming, unpack, unpackTiming } from '../src/shared/geo.ts';

const shape = [
  [0, 0, 100, 0, 100, 100, 0, 100],
  [200, 200, 300, 200, 300, 300],
];

test('timing rides along without changing the shape', () => {
  const t = sanitiseTiming([[0, 1200], [1500, 400]], 2);
  const s = packWithTiming(shape, t);
  assert.deepEqual(unpack(s), shape);
  assert.deepEqual(unpackTiming(s), [[0, 1200], [1500, 400]]);
  assert.equal(unpackTiming(pack(shape)), null);
});

test('bad timing is dropped, not trusted', () => {
  assert.equal(sanitiseTiming([[0, 10]], 2), null); // wrong length
  assert.equal(sanitiseTiming([[0, 'x'], [1, 2]], 2), null);
  assert.equal(sanitiseTiming('nope', 2), null);
  const t = sanitiseTiming([[500, 9e9], [100, -5]], 2)!;
  assert.deepEqual(t, [[500, 120000], [500, 1]]); // capped, monotonic, positive
});
