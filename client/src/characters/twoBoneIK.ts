import { MathUtils, Quaternion, Vector3, type Bone } from 'three';

const root = new Vector3();
const joint = new Vector3();
const end = new Vector3();
const axis = new Vector3();
const bendDirection = new Vector3();
const jointGoal = new Vector3();
const endGoal = new Vector3();
const savedRoot = new Quaternion();
const savedJoint = new Quaternion();
const solved = new Quaternion();

const aimBoneOrigin = new Vector3();
const aimCurrent = new Vector3();
const aimDesired = new Vector3();
const aimDelta = new Quaternion();
const aimWorld = new Quaternion();
const aimParent = new Quaternion();

// Rotates `bone` by the smallest world-space rotation that moves `childWorld` onto the ray towards `goalWorld`.
function aimBone(bone: Bone, childWorld: Vector3, goalWorld: Vector3) {
  bone.getWorldPosition(aimBoneOrigin);
  aimCurrent.subVectors(childWorld, aimBoneOrigin).normalize();
  aimDesired.subVectors(goalWorld, aimBoneOrigin).normalize();
  aimDelta.setFromUnitVectors(aimCurrent, aimDesired);
  bone.getWorldQuaternion(aimWorld).premultiply(aimDelta);
  bone.parent!.getWorldQuaternion(aimParent).invert();
  bone.quaternion.multiplyQuaternions(aimParent, aimWorld);
  bone.updateMatrixWorld(true);
}

/**
 * Analytic two-bone IK applied on top of the current (animated) pose.
 * `pole` is a world point the middle joint bends towards; `weight` blends from the animated pose.
 */
export function solveTwoBoneIK(upper: Bone, lower: Bone, tip: Bone, target: Vector3, pole: Vector3, weight: number) {
  if (weight <= 0) return;

  upper.getWorldPosition(root);
  lower.getWorldPosition(joint);
  tip.getWorldPosition(end);
  const upperLength = root.distanceTo(joint);
  const lowerLength = joint.distanceTo(end);

  axis.subVectors(target, root);
  const distance = MathUtils.clamp(
    axis.length(),
    Math.abs(upperLength - lowerLength) + 1e-4,
    (upperLength + lowerLength) * 0.999,
  );
  axis.normalize();

  bendDirection.subVectors(pole, root);
  bendDirection.addScaledVector(axis, -bendDirection.dot(axis));
  if (bendDirection.lengthSq() < 1e-8) bendDirection.set(0, -1, 0).addScaledVector(axis, axis.y);
  bendDirection.normalize();

  const along = (upperLength * upperLength - lowerLength * lowerLength + distance * distance) / (2 * distance);
  const out = Math.sqrt(Math.max(0, upperLength * upperLength - along * along));
  jointGoal.copy(root).addScaledVector(axis, along).addScaledVector(bendDirection, out);
  endGoal.copy(root).addScaledVector(axis, distance);

  savedRoot.copy(upper.quaternion);
  savedJoint.copy(lower.quaternion);

  aimBone(upper, joint, jointGoal);
  tip.getWorldPosition(end);
  aimBone(lower, end, endGoal);

  if (weight < 1) {
    solved.copy(upper.quaternion);
    upper.quaternion.slerpQuaternions(savedRoot, solved, weight);
    solved.copy(lower.quaternion);
    lower.quaternion.slerpQuaternions(savedJoint, solved, weight);
    upper.updateMatrixWorld(true);
  }
}
