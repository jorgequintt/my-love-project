import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Quaternion, Vector3 } from 'three';
import { bedEntry, bedExitMotion, BED_ENTRY, BED_ENTRY_SECONDS, BED_EXIT_SECONDS } from './bedEntry.ts';
const up = new Vector3(0, 1, 0);
function sample(time, seat = 0, yaw = 0) {
  const anchor = { x: 4, z: -3, yaw };
  const across = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const from = { pos: new Vector3(4, 0, -3).addScaledVector(across, seat ? 1.8 : -1.8), quat: new Quaternion().setFromAxisAngle(up, yaw) };
  const goal = { pos: new Vector3(4, .75, -3).addScaledVector(forward, .95), quat: new Quaternion().setFromAxisAngle(up, yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)) };
  const pose = { bones: { LeftUpperLeg: [-30, 0, 0], Head: [10, 0, 0] } };
  return { ...bedEntry({ time, seat, anchor, ground: 0, from, goal, pose, hipHeight: .95 }), from, goal };
}
test('approach stays upright with neutral legs and no cuddle hand targets', () => {
  for (const seat of [0, 1]) for (const yaw of [0, 1.57, 2.8]) for (const t of [-.3, 0, .4, BED_ENTRY.approach]) {
    const frame = sample(t, seat, yaw);
    assert(new Vector3(0, 1, 0).applyQuaternion(frame.root.quat).distanceTo(up) < 1e-6);
    assert.equal(frame.pose.bones.LeftUpperLeg[0], 0);
    assert.equal(frame.handWeight, 0);
    assert.equal(frame.cuddle, 0);
  }
});
test('sitting precedes reclining; embrace begins only once both bodies are horizontal', () => {
  const seated = sample(BED_ENTRY.approach + BED_ENTRY.sit);
  assert.equal(seated.pose.bones.LeftUpperLeg[0], -88);
  assert.equal(seated.handWeight, 1);
  assert(new Vector3(0, 1, 0).applyQuaternion(seated.root.quat).distanceTo(up) < 1e-6);
  const flat = sample(BED_ENTRY.approach + BED_ENTRY.sit + BED_ENTRY.recline);
  assert(Math.abs(new Vector3(0, 1, 0).applyQuaternion(flat.root.quat).y) < 1e-6);
  assert(Math.abs(flat.cuddle) < 1e-12);
  const settled = sample(BED_ENTRY_SECONDS);
  assert(settled.root.pos.distanceTo(settled.goal.pos) < 1e-6);
  assert(settled.root.quat.angleTo(settled.goal.quat) < 1e-6);
  assert.equal(settled.pose.bones.LeftUpperLeg[0], -30);
});
test('entry is continuous at each stage for either partner and a rotated cabin', () => {
  for (const seat of [0, 1]) for (const yaw of [0, 1.57]) {
    for (const t of [BED_ENTRY.approach, BED_ENTRY.approach + BED_ENTRY.sit, BED_ENTRY_SECONDS - BED_ENTRY.settle, BED_ENTRY_SECONDS]) {
      const before = sample(t - 1e-5, seat, yaw), after = sample(t + 1e-5, seat, yaw);
      assert(before.root.pos.distanceTo(after.root.pos) < .001);
      assert(before.root.quat.angleTo(after.root.quat) < .001);
    }
  }
});

function exit(time, seat = 0, yaw = 0) {
  const settled = sample(BED_ENTRY_SECONDS, seat, yaw);
  const across = new Vector3(Math.cos(yaw), 0, -Math.sin(yaw));
  const forward = new Vector3(Math.sin(yaw), 0, Math.cos(yaw));
  const standing = { pos: new Vector3(4, 0, -3).addScaledVector(across, (seat ? 1 : -1) * 1.675).addScaledVector(forward, .45), quat: new Quaternion().setFromAxisAngle(up, yaw + (seat ? 1 : -1) * Math.PI / 2) };
  const frame = bedExitMotion({ time, seat, anchor: { x: 4, z: -3, yaw }, ground: 0, from: settled.root, pose: settled.pose, standing, hipHeight: .95 });
  return { ...frame, standing, settled };
}
test('getting up starts in the current cuddle and ends upright outside the mattress', () => {
  for (const seat of [0, 1]) for (const yaw of [0, 1.57, 2.8]) {
    const start = exit(0, seat, yaw), end = exit(BED_EXIT_SECONDS, seat, yaw);
    assert(start.root.pos.distanceTo(start.settled.root.pos) < 1e-6);
    assert(start.root.quat.angleTo(start.settled.root.quat) < 1e-6);
    assert(end.root.pos.distanceTo(end.standing.pos) < 1e-6);
    assert(end.root.quat.angleTo(end.standing.quat) < 1e-6);
    assert.equal(end.pose.bones.LeftUpperLeg[0], 0);
    assert.equal(end.pose.hips[1], 0);
  }
});
test('getting up keeps a seated pose until the torso is upright, then unfolds the legs', () => {
  const seatedAt = BED_EXIT_SECONDS * (1 - (BED_ENTRY.approach + BED_ENTRY.sit) / BED_ENTRY_SECONDS);
  const seated = exit(seatedAt);
  assert(new Vector3(0, 1, 0).applyQuaternion(seated.root.quat).distanceTo(up) < 1e-6);
  assert.equal(seated.pose.bones.LeftUpperLeg[0], -88);
  assert.equal(seated.handWeight, 1);
  for (const t of [0.1, seatedAt, 2, BED_EXIT_SECONDS]) {
    const before = exit(t - 1e-5), after = exit(t + 1e-5);
    assert(before.root.pos.distanceTo(after.root.pos) < .001);
    assert(before.root.quat.angleTo(after.root.quat) < .001);
  }
});
