import { test } from 'node:test';
import assert from 'node:assert/strict';
import { foldKeep, KEEP_VERSION, type KeepChange, type KeepThing } from '../keep.ts';
import { benchSpots, standingSpot } from '../benches.ts';
import { approachPath, clearAt } from '../approach.ts';
import { COTTAGE, REAR_BENCH, SIDE_GARDEN, cabinBenches, cottageWalls, toWorld } from './cottage.ts';
import { COTTAGE_GARDEN_KIND, GARDEN_GROW_MS, canReachGarden, gardenKey, gardenPlot, gardenState, inCottageGarden, plantGarden, waterGarden } from './cottageGarden.ts';
import type { Item } from './types.ts';
import { cabinLayout } from './cabinLayout.ts';
import { worldFromGarden } from './world.ts';

const house: Item = { id: 'home', x: 0, z: 0, r: 0, s: 1, v: 0 };
const thing = (fields: KeepThing['fields']): KeepThing => ({ fields, by: 0, at: 1000, createdAt: 1000, createdBy: 0 });
const change = (id: string, at: number, by: 0 | 1, fields: KeepThing['fields']): KeepChange => ({ id, op: 'set', kind: COTTAGE_GARDEN_KIND, key: gardenKey(house, 0), at, by, fields, v: KEEP_VERSION });

test('planting needs water; watering grows flowers over time and blooms persist between visits', () => {
  assert.equal(gardenState(null, 1000).stage, 'empty');
  const fields = plantGarden('rosas', 1000)!;
  assert.equal(gardenState(thing(fields), 1500).stage, 'seeded');
  const watered = waterGarden(thing(fields), 2000)!;
  const saved = thing({ ...fields, ...watered });
  assert.equal(gardenState(saved, 2000).growth, 0);
  assert.equal(gardenState(saved, 2000 + GARDEN_GROW_MS / 2).growth, .5);
  assert.equal(gardenState(saved, 2000 + GARDEN_GROW_MS).stage, 'bloom');
  assert.equal(gardenState(JSON.parse(JSON.stringify(saved)), 2000 + 7 * 86400000).stage, 'bloom');
  assert.equal(waterGarden(saved, 3000), null, 'repeated taps must not restart growth');
});

test('both players see the same result after offline merges; delayed watering cannot undo a newer planting', () => {
  const planted = change('plant', 1000, 0, plantGarden('lavanda', 1000)!);
  const firstWater = change('water-a', 2000, 1, { wateredAt: 2000 });
  const secondWater = change('water-b', 2001, 0, { wateredAt: 2001 });
  const order = [planted, firstWater, secondWater];
  assert.deepEqual(foldKeep(order), foldKeep([...order].reverse()));
  const merged = foldKeep(order).things[COTTAGE_GARDEN_KIND][gardenKey(house, 0)];
  assert.equal(gardenState(merged, 30000).stage, 'bloom');
  const replant = change('new-flowers', 40000, 1, plantGarden('margaritas', 40000)!);
  const next = foldKeep([replant, ...order]).things[COTTAGE_GARDEN_KIND][gardenKey(house, 0)];
  assert.equal(gardenState(next, 50000).stage, 'seeded');
  assert.equal(gardenState(next, 50000).seed, 'margaritas');
  assert.equal(gardenKey({ ...house, x: 50 } as Item, 0), gardenKey(house, 0), 'moving the house keeps its plants');
  assert.notEqual(gardenKey({ id: 'another-home' }, 0), gardenKey(house, 0));
});

test('invalid or empty garden data never grows flowers or produces repeat water changes', () => {
  assert.equal(plantGarden('unknown', 1000), null);
  assert.equal(plantGarden('rosas', NaN), null);
  assert.equal(waterGarden(null, 1000), null);
  assert.equal(gardenState(thing({ seed: 'rosas', plantedAt: 2000, wateredAt: 1000 }), 3000).stage, 'seeded');
  assert.equal(gardenState(thing({ seed: 'rosas', plantedAt: 1000, wateredAt: Infinity }), 3000).growth, 0);
});

for (const r of [0, Math.PI / 2, 2.7]) for (const s of [.8, 1, 1.3]) test(`the garden and rear bench are reachable without walking through furniture (${r}, ${s})`, () => {
  const home = { ...house, x: -45, z: 2, r, s }, world = { obstacles: cottageWalls(home), boundsRadius: null };
  const stand = toWorld(home, SIDE_GARDEN.x - 1.25, 0);
  assert(clearAt(stand, world));
  for (const index of [0, 1, 2]) {
    assert(canReachGarden(home, index, stand));
    assert(!clearAt(gardenPlot(home, index), world), 'raised soil cannot be walked through');
  }
  assert(!canReachGarden(home, 1, toWorld(home, 0, 0)), 'cannot care for plants from inside the house');
  assert(!canReachGarden(home, -1, stand));
  assert(!canReachGarden(home, 3, stand));
  assert(approachPath(toWorld(home, 0, COTTAGE.depth / 2 + COTTAGE.porch + 1), stand, world));
  const rear = benchSpots(cabinBenches(home)).slice(-2);
  for (const spot of rear) assert(clearAt(standingSpot(spot), world), 'each rear seat has a clear exit');
  assert(approachPath(stand, standingSpot(rear[0]), world));
});

test('the garden clearing removes only nearby vegetation and preserves expansion objects', () => {
  const doc = worldFromGarden();
  doc.objects = { cottage: [house], 'tree-round': [
    { ...house, id: 'garden-tree', x: SIDE_GARDEN.x, z: 0 },
    { ...house, id: 'rear-tree', x: REAR_BENCH.x, z: REAR_BENCH.z - .8 },
    { ...house, id: 'rear-corner-tree', x: COTTAGE.width / 2 + .8, z: REAR_BENCH.z - .5 },
    { ...house, id: 'north-tree', x: 100, z: -160 },
  ] };
  const saved = JSON.stringify(doc), next = cabinLayout(doc);
  assert.deepEqual(next.objects['tree-round']!.map(tree => tree.id), ['north-tree']);
  assert.equal(JSON.stringify(doc), saved);
  assert(inCottageGarden(house, { x: SIDE_GARDEN.x, z: 0 }));
  assert.deepEqual(cabinLayout(next), next);
});
