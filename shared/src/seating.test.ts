import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nearbySeating, seatedPair, seatingAnchor, seatingExit } from './seating.ts';
import { benchSpots, standingSpot, nearestFreeSpot } from './benches.ts';
import { clearAt, clearSegment, prepareApproach } from './approach.ts';
import { worldCollision } from './world/world.ts';
import { createCouple, stepCouple } from './simulation.ts';
import { DEFAULT_BODY_PARAMS, IDLE_INPUT } from './protocol.ts';
import type { WorldDoc } from './world/types.ts';

for (const rotation of [0, Math.PI / 2]) test(`all seats have reachable arrivals, including both sofas, chairs and porch (${rotation})`, () => {
  const house = { id: 'home', x: 0, z: 0, r: rotation, s: 1, v: 0 };
  const world = worldCollision({ objects: { cottage: [house] }, ponds: [], walkRadius: 40 } as unknown as WorldDoc);
  const bodies = createCouple({ x: -.5, z: .8 }, { x: 0, z: 1.5 }, 0).bodies;
  for (const bench of new Set(world.seats!.map(s => s.bench))) {
    const seating = nearbySeating(world.seats!, world.seats!.filter(s => s.bench === bench).map(s => ({ pos: s })), 0, bench); assert(seating, `seat ${bench}`);
    const anchor = { ...seatingAnchor(seating), kind: 'sentados' as const, seating };
    const approach = prepareApproach(anchor, bodies, world); assert(approach, `no route for seat ${bench}`);
    approach.paths.forEach((path, i) => {
      assert(clearAt(path.at(-1)!, world), `blocked arrival for ${bench}/${i}`);
      assert.deepEqual({ x: path.at(-1)!.x, z: path.at(-1)!.z }, standingSpot(seating.spots[i]));
      for (let j = 1; j < path.length; j++) assert(clearSegment(path[j - 1], path[j], world));
    });
    const state = createCouple(bodies[0].pos, bodies[1].pos, 0);
    state.together = { ...anchor, approach, startedAt: 1000, variant: 0 };
    stepCouple(state, DEFAULT_BODY_PARAMS, [IDLE_INPUT, IDLE_INPUT], 1 / 60, world, 3000);
    state.bodies.forEach((body, i) => { assert.deepEqual(body.pos, { x: seating.spots[i].x, z: seating.spots[i].z }); assert(clearAt(seatingExit(seating, i as 0 | 1).pos, world)); });
  }
});

test('lap requires two people on the same seat, excludes beds, and preserves swapped sides', () => {
  const spots = benchSpots([{ x: 0, z: 0, r: 1 }, { x: 4, z: 0, r: 0 }]);
  const body = (seat: number | null) => ({ pos: { x: 0, z: 0 }, seat });
  assert.equal(seatedPair(spots, [body(0), body(null)]), null);
  assert.equal(seatedPair(spots, [body(0), body(2)]), null);
  assert.equal(seatedPair(spots, [body(0), body(0)]), null);
  assert.equal(seatedPair(spots.map(s => ({ ...s, lie: true })), [body(0), body(1)]), null);
  const swapped = seatedPair(spots, [body(1), body(0)]); assert(swapped);
  assert.deepEqual(swapped.indices, [1, 0]);
  assert.deepEqual(seatingAnchor(swapped, true), { x: spots[1].x, z: spots[1].z, yaw: spots[1].yaw });
  assert.deepEqual(nearbySeating(spots, [body(1), body(0)], 1, 0)?.indices, [1, 0]);
  assert.equal(nearbySeating(spots, [body(null), { ...body(null), pos: { x: 50, z: 50 } }], 0), null);
  assert.equal(nearbySeating(spots, [body(null), body(null)], 0, 1.5), null);
});

test('sitting together is offered only within two metres of your place; the partner can still walk over', () => {
  const spots = benchSpots([{ x: 0, z: 0, r: 0 }]);
  const bodies = [{ pos: { x: spots[0].x, z: 1.9 } }, { pos: { x: spots[1].x, z: 10 } }];
  assert(nearbySeating(spots, bodies, 0));
  bodies[0].pos.z = 2.1; assert.equal(nearbySeating(spots, bodies, 0), null);
  bodies[0].pos.z = 5; assert.equal(nearbySeating(spots, bodies, 0), null);
});


test('each player sits and stands independently; shoulder and lap require both on the same bench', () => {
  const seats = benchSpots([{ x: 0, z: 0, r: 0 }, { x: 4, z: 0, r: 0 }]);
  const state = createCouple({ x: -.22, z: 1 }, { x: .22, z: 1.5 }, 0);
  const world = { obstacles: [], boundsRadius: null, seats };
  const sitting = [{ ...IDLE_INPUT, seat: 0 }, { ...IDLE_INPUT, seat: 1, cuddle: true }] as const;
  const herStart = { ...state.bodies[1].pos };
  stepCouple(state, DEFAULT_BODY_PARAMS, [sitting[0], IDLE_INPUT], 1 / 60, world);
  assert.equal(state.together ?? null, null);
  assert.deepEqual(state.bodies.map(b => b.seat), [0, null]);
  assert.deepEqual(state.bodies[1].pos, herStart);
  assert.equal(seatedPair(seats, state.bodies), null);
  assert.equal(nearestFreeSpot(seats, state.bodies[1].pos, 0, 0), 1);
  assert.equal(nearestFreeSpot(seats, state.bodies[1].pos, 0, 1), null, 'tapping another bench does not select this one');
  stepCouple(state, DEFAULT_BODY_PARAMS, sitting, 1 / 60, world);
  assert(seatedPair(seats, state.bodies)); assert(state.bodies[1].cuddling);
  stepCouple(state, DEFAULT_BODY_PARAMS, [IDLE_INPUT, sitting[1]], 1 / 60, world);
  assert.deepEqual(state.bodies.map(b => b.seat), [null, 1]);
  assert.equal(state.bodies[1].cuddling, false);
  assert.equal(seatedPair(seats, state.bodies), null);
});

test('sentados juntos, él a la izquierda del banco y ella a su derecha (como en sus piernas), con el banco girado', async () => {
  const { benchSpots } = await import('./benches.ts');
  const { nearbySeating } = await import('./seating.ts');
  for (const r of [0, Math.PI / 2, 2.4]) {
    const spots = benchSpots([{ x: 3, z: -2, r }]);
    const bodies = [{ pos: { x: 3, z: -1 }, seat: null }, { pos: { x: 3.2, z: -1 }, seat: null }];
    const pair = nearbySeating(spots, bodies, 0)!;
    const left = (s: { x: number; z: number }) => s.x * Math.cos(r) - s.z * Math.sin(r);
    assert.ok(left(pair.spots[0]) > left(pair.spots[1]), `con r = ${r}, ella tiene que quedar a la derecha de él`);
  }
});
