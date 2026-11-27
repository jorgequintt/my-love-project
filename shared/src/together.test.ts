import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createCouple, stepCouple } from './simulation.ts';
import { DEFAULT_BODY_PARAMS, IDLE_INPUT } from './protocol.ts';
import { HOLD_GAP } from './dance.ts';
import { arrangement, isProposedTogether, isTogetherEnabled } from './together.ts';
import { danceKissNear, DANCE_KISS_SECONDS } from './danceEnding.ts';

test('carrying has exactly the normal joystick speed and acceleration, including running and diagonals', () => {
  for (const move of [{ x: .3, z: 0 }, { x: .8, z: .1 }, { x: 1, z: 0 }, { x: 1, z: 1 }, { x: 0, z: 0 }]) {
    const normal = createCouple({ x: 0, z: 0 }, { x: 100, z: 100 }, 0);
    const carrying = createCouple({ x: 0, z: 0 }, { x: .5, z: 0 }, 0);
    carrying.together = { kind: 'cargar', x: 0, z: 0, yaw: 0, startedAt: 0, variant: 0 };
    const inputs = [{ ...IDLE_INPUT, move }, IDLE_INPUT] as const;
    for (let frame = 0; frame < 120; frame++) {
      stepCouple(normal, DEFAULT_BODY_PARAMS, inputs, 1 / 60);
      stepCouple(carrying, DEFAULT_BODY_PARAMS, inputs, 1 / 60);
      assert.deepEqual(carrying.bodies[0].pos, normal.bodies[0].pos);
      assert.deepEqual(carrying.bodies[0].vel, normal.bodies[0].vel);
    }
  }
});
test('two-hand hold is a proposed action with the dance ending spacing and facing', () => {
  assert(isProposedTogether('manos'));
  const together = { kind: 'manos' as const, x: 3, z: 2, yaw: 1.2, startedAt: 0, variant: 0 };
  const a = arrangement(together, 0), b = arrangement(together, 1);
  assert(Math.abs(Math.hypot(a.pos.x - b.pos.x, a.pos.z - b.pos.z) - HOLD_GAP) < 1e-12);
  assert.equal(b.yaw - a.yaw, Math.PI);
});
test('farolitos are disabled while the other couple actions stay enabled', () => {
  assert.equal(isTogetherEnabled('farolitos'), false);
  for (const kind of ['beso', 'manos', 'abrazo', 'cargar', 'cama', 'fogata'] as const) assert(isTogetherEnabled(kind));
});
test('the shared dance kiss reaches contact, holds it and releases without a discontinuity', () => {
  assert.equal(danceKissNear(-.3), 0);
  assert.equal(danceKissNear(2), 1);
  assert.equal(danceKissNear(4.5), 1);
  assert.equal(danceKissNear(DANCE_KISS_SECONDS), 0);
  for (const t of [0, 1.5, 4.5, 6]) assert(Math.abs(danceKissNear(t - .00001) - danceKissNear(t + .00001)) < .001);
});
