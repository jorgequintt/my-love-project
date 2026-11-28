import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CatmullRomCurve3, Vector3 } from 'three';
import { cabinPaths } from '../../../shared/src/world/cabinPaths.ts';
import { FIRE_AT, FIRE_BENCH } from '../../../shared/src/world/cottage.ts';

test('the rendered trail curves leave space around the fire and log, including the fair branch', () => {
  const house = { id: 'home', x: 0, z: 0, r: 0, s: 1, v: 0 };
  const paths = cabinPaths([
    { id: 'casita-claro', width: 1.6, points: [{ x: -1, z: 6 }, { x: -4, z: 20 }, { x: -3, z: 33 }] },
    { id: 'casita-feria', width: 1.6, points: [{ x: -6, z: 4 }, { x: -20, z: 15 }, { x: -33, z: 31 }] },
  ], [house]);
  for (const path of paths) {
    const curve = new CatmullRomCurve3(path.points.map(p => new Vector3(p.x, 0, p.z)));
    for (let i = 0; i <= 1000; i++) {
      const point = curve.getPoint(i / 1000);
      const edge = path.width / 2 * 1.15; // Include the renderer's irregular edge.
      assert(Math.hypot(point.x - FIRE_AT.x, point.z - FIRE_AT.z) > edge + .6 + .4, `${path.id}: fire clearance`);
      assert(Math.hypot(point.x - FIRE_BENCH.x, point.z - FIRE_BENCH.z) > edge + FIRE_BENCH.half + .4, `${path.id}: log clearance`);
    }
  }
});
