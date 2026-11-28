import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabinPaths, CABIN_FRONT, CABIN_LANDING } from './cabinPaths.ts';
import { FIRE_AT, FIRE_BENCH, toWorld } from './cottage.ts';
import { nearestOnPath } from './terrain.ts';
import type { Item, Path } from './types.ts';

for (const r of [0, Math.PI / 2, 2.7]) for (const s of [.8, 1, 1.3]) test(`the stock trails meet the steps and clear the fire and log (${r}, ${s})`, () => {
  const house: Item = { id: 'home', x: -45, z: 0, r, s, v: 0 };
  const path = (id: string, points: number[][]): Path => ({ id, width: 1.6 * s, points: points.map(([x, z]) => toWorld(house, x, z)) });
  const paths = [path('casita-claro', [[-1, 6], [-4, 20], [-3, 33]]), path('casita-feria', [[-6, 4], [-20, 15], [-33, 31]]), path('norte-nuevo', [[30, 40], [32, 50]])];
  const before = JSON.stringify(paths), next = cabinPaths(paths, [house]);
  assert.deepEqual(next[0].points[0], toWorld(house, CABIN_LANDING.x, CABIN_LANDING.z));
  assert.deepEqual(next[1].points[0], next[0].points[1], 'the fair branch joins the approach outside the porch');
  assert.equal(next[0].taperStart, false, 'the trail keeps its full width at the stone landing');
  assert.deepEqual(next[0].points.slice(2), paths[0].points.slice(1));
  assert.equal(next[2], paths[2], 'the map expansion is untouched');
  assert.equal(JSON.stringify(paths), before);
  assert.deepEqual(cabinPaths(next, [house]), next);
  assert(CABIN_LANDING.z > CABIN_FRONT + .4 && CABIN_LANDING.z < CABIN_FRONT + 1.6);
  const fire = toWorld(house, FIRE_AT.x, FIRE_AT.z);
  for (const trail of next.slice(0, 2)) {
    assert(nearestOnPath(trail.points, fire.x, fire.z).d > trail.width / 2 + 1.1 * s, 'the fire stays beside the trail');
    for (const side of [-1, 1]) {
      const log = toWorld(house, FIRE_BENCH.x + side * FIRE_BENCH.half, FIRE_BENCH.z);
      assert(nearestOnPath(trail.points, log.x, log.z).d > trail.width / 2 + .4 * s, 'the log does not block the trail');
    }
  }
});

test('custom paths and approaches moved away from the stock cabin are preserved', () => {
  const house: Item = { id: 'home', x: 0, z: 0, r: 0, s: 1, v: 0 };
  const paths: Path[] = [{ id: 'custom', width: 2, points: [{ x: 0, z: 6 }, { x: 0, z: 20 }] }, { id: 'casita-claro', width: 2, points: [{ x: 40, z: 6 }, { x: 60, z: 20 }] }];
  assert.deepEqual(cabinPaths(paths, [house]), paths);
});


test('a reversed approach meets the landing at its final point without changing its destination', () => {
  const house: Item = { id: 'home', x: 0, z: 0, r: 0, s: 1, v: 0 };
  const path: Path = { id: 'casita-claro', width: 1.6, points: [{ x: -3, z: 33 }, { x: -4, z: 20 }, { x: -1, z: 6 }] };
  const [next] = cabinPaths([path], [house]);
  assert.deepEqual(next.points.at(-1), CABIN_LANDING);
  assert.deepEqual(next.points[0], path.points[0]);
  assert.equal(next.taperEnd, false);
  assert.deepEqual(cabinPaths([next], [house]), [next]);
});
