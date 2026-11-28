import { test } from 'node:test';
import assert from 'node:assert/strict';
import { approachPath, clearSegment, prepareApproach, sampleApproach } from './approach.ts';
import { BED_AT, cottageWalls, FIRE_BENCH, lapSofa, toWorld } from './world/cottage.ts';
import { createCouple, stepCouple } from './simulation.ts';
import { DEFAULT_BODY_PARAMS, IDLE_INPUT } from './protocol.ts';
const house = { id: 'home', x: 0, z: 0, r: 0, s: 1, v: 0 };
const world = { obstacles: [...cottageWalls(house), { kind: 'box' as const, ...BED_AT, halfWidth: .9, halfDepth: 1.35, angle: 0 }], boundsRadius: null };

test('both routes enter the bedroom through its door and stay clear of real cabin furniture', () => {
  for (const from of [{ x: -2, z: 1 }, { x: 0, z: 7 }]) {
    const route = approachPath(from, { x: BED_AT.x - 1.2, z: BED_AT.z + .3 }, world);
    assert(route && route.length > 2);
    for (let i = 1; i < route.length; i++) assert(clearSegment(route[i - 1], route[i], world), `blocked segment ${i}`);
  }
});
test('a closed barrier rejects the invitation route instead of passing through it', () => {
  const route = approachPath({ x: 0, z: 0 }, { x: 3, z: 0 }, { obstacles: [{ kind: 'box', x: 1.5, z: 0, halfWidth: .2, halfDepth: 20, angle: .15 }], boundsRadius: 10 });
  assert.equal(route, null);
});
test('approach is identical at different frame rates, turns before sitting, and never teleports to the bed during the walk', () => {
  const initial = createCouple({ x: -2, z: 1 }, { x: 0, z: 7 }, 0);
  const anchor = { kind: 'cama' as const, x: BED_AT.x, z: BED_AT.z, yaw: 0 };
  const approach = prepareApproach(anchor, initial.bodies, world); assert(approach);
  const startedAt = 1000 + approach.duration * 1000;
  const run = (fps: number) => {
    const state = structuredClone(initial); state.together = { ...anchor, variant: 0, startedAt, approach };
    for (let tick = 0; tick <= fps * 2; tick++) stepCouple(state, DEFAULT_BODY_PARAMS, [IDLE_INPUT, IDLE_INPUT], 1 / fps, world, 1000 + tick / fps * 1000);
    return state.bodies;
  };
  assert.deepEqual(run(30), run(60));
  const start = sampleApproach(approach, 0, -1), end = sampleApproach(approach, 0, approach.duration);
  assert.deepEqual(start.pos, initial.bodies[0].pos); assert.equal(start.speed, 0); assert.equal(end.speed, 0);
  assert(Math.abs(Math.sin(end.yaw - approach.facing[0])) < 1e-8);
});


test('sofa and campfire arrivals remain outside their seat and fire colliders', () => {
  const bodies = createCouple({ x: -1.5, z: .8 }, { x: -.5, z: 1.5 }, 0).bodies;
  const fire = toWorld(house, FIRE_BENCH.x, FIRE_BENCH.z);
  for (const anchor of [{ kind: 'regazo' as const, ...lapSofa(house) }, { kind: 'fogata' as const, ...fire, yaw: Math.PI }]) {
    const approach = prepareApproach(anchor, bodies, world); assert(approach, `${anchor.kind} unreachable`);
    for (const path of approach.paths) for (let i = 1; i < path.length; i++) assert(clearSegment(path[i - 1], path[i], world));
  }
});
