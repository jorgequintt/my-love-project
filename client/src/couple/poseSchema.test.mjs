import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validatePoseLibrary, POSE_IDS } from './poseSchema.mjs';
test('every editor moment round-trips root, bone and IK corrections', () => {
  const doc = { version: 1, poses: Object.fromEntries(POSE_IDS.map(id => [id, [{ root: { position: [.1, -.2, .3], rotation: [0, 0, 0, 1] }, bones: { Head: [0, 0, 0, 1], Hair: [0, 0, 0, 1] }, ik: { LeftHand: { target: [.1, 0, 0], pole: [0, 1, 0] }, RightFoot: { target: [0, .1, 0] } } }, {}]])) };
  assert.deepEqual(validatePoseLibrary(JSON.parse(JSON.stringify(doc))), doc);
});
test('malformed imports cannot replace poses with unknown bones, nonfinite coordinates or invalid rotations', () => {
  for (const patch of [{ bones: { NotABone: [0, 0, 0, 1] } }, { bones: { Head: [0, 0, 0, 0] } }, { root: { position: [Infinity, 0, 0] } }, { root: { position: [6, 0, 0] } }, { ik: { Head: { target: [0, 0, 0] } } }, { ik: { LeftFoot: { target: [0, 0] } } }]) assert.throws(() => validatePoseLibrary({ version: 1, poses: { picnic: [patch, {}] } }));
  assert.throws(() => validatePoseLibrary(JSON.parse('{"version":1,"poses":{"__proto__":[{},{}]}}')));
  assert.throws(() => validatePoseLibrary({ version: 2, poses: {} }));
  assert.throws(() => validatePoseLibrary({ version: 1, poses: { picnic: [{}] } }));
});
