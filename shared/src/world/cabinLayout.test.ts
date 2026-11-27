import { benchSpots, standingSpot } from '../benches.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { cabinLayout } from './cabinLayout.ts';
import { cabinBenches, BED, BED_AT, BEDROOM, COTTAGE, bedExit, cottageRoom, cottageWalls, insideRoom, toWorld } from './cottage.ts';
import { worldFromGarden } from './world.ts';
import type { Item } from './types.ts';

const house: Item = { id: 'home', x: -45, z: 2, r: 1.57, s: 1, v: 0 };
test('old stock beds relocate on both phones without modifying the saved document; applying twice is safe', () => {
  const original = worldFromGarden();
  original.objects = { cottage: [house], bed: [{ ...house, id: 'bed', ...toWorld(house, 3.35, -2.59) }] };
  const before = JSON.stringify(original);
  const next = cabinLayout(original);
  assert.deepEqual(next.objects.bed![0], { ...original.objects.bed![0], ...toWorld(house, BED_AT.x, BED_AT.z) });
  assert.equal(JSON.stringify(original), before);
  assert.deepEqual(cabinLayout(next), next);
});

test('a custom bed and objects outside the expanded clearing stay where their owner put them', () => {
  const original = worldFromGarden();
  const custom = { ...house, id: 'custom', ...toWorld(house, -2, 2) };
  const tree = { ...house, id: 'tree', x: 60, z: 60 };
  original.objects = { cottage: [house], bed: [custom], 'tree-pine': [house, tree] };
  const next = cabinLayout(original);
  assert.deepEqual(next.objects.bed, [custom]);
  assert.deepEqual(next.objects['tree-pine'], [tree]);
});

test('both bed exits are inside the bedroom and clear the bed and walls, at different rotations and scales', () => {
  for (const r of [0, Math.PI / 2, 2.7]) for (const s of [0.8, 1, 1.3]) {
    const home = { ...house, r, s };
    const bed = { ...home, id: 'bed', ...toWorld(home, BED_AT.x, BED_AT.z) };
    for (const seat of [0, 1] as const) {
      const exit = bedExit(bed, seat);
      assert(insideRoom(cottageRoom(home), exit.x, exit.z, 0.22));
      const localX = BED_AT.x + (seat === 0 ? -1 : 1) * (BED.width / 2 + 0.5);
      assert(localX > BEDROOM.fromX + 0.22 / s);
      assert(localX < COTTAGE.width / 2 - COTTAGE.wall - 0.22 / s);
      assert(Math.hypot(exit.x - bed.x, exit.z - bed.z) > BED.width / 2 * s + 0.22);
      for (const wall of cottageWalls(home)) {
        if (wall.kind !== 'box') continue;
        const dx = exit.x - wall.x, dz = exit.z - wall.z;
        const x = dx * Math.cos(r) - dz * Math.sin(r);
        const z = dx * Math.sin(r) + dz * Math.cos(r);
        assert(Math.abs(x) > wall.halfWidth + 0.22 || Math.abs(z) > wall.halfDepth + 0.22);
      }
    }
  }
});

test('breakfast benches let both people get up beside the table, rather than into it', () => {
  const home = { ...house, x: 0, z: 0, r: 0 };
  const spots = benchSpots(cabinBenches(home)).slice(4, 8);
  assert.equal(spots.length, 4);
  for (const spot of spots) {
    const exit = standingSpot(spot);
    assert(Math.abs(exit.x - 4) > 0.83 + 0.22);
    assert(insideRoom(cottageRoom(home), exit.x, exit.z, 0.22));
  }
});
