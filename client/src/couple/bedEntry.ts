import { Quaternion, Vector3 } from 'three';
import type { BodyPose } from '../characters/CharacterRig';
import { BED } from '../../../shared/src/world/cottage.ts';

// Separate beats: walk upright, sit, bring the legs onto the mattress, then cuddle.
import { BED_ENTRY, BED_ENTRY_SECONDS, BED_EXIT_SECONDS } from '../../../shared/src/bedMotion.ts';
export { BED_ENTRY, BED_ENTRY_SECONDS, BED_EXIT_SECONDS };
const UP = new Vector3(0, 1, 0);
const smooth = (n: number) => { const u = Math.max(0, Math.min(1, n)); return u < 1e-12 ? 0 : u > 1 - 1e-12 ? 1 : u * u * u * (u * (6 * u - 15) + 10); };
export type BedRoot = { pos: Vector3; quat: Quaternion };

export function blendBedPose(from: BodyPose | null, to: BodyPose | null, amount: number): BodyPose {
  const bones: NonNullable<BodyPose['bones']> = {};
  for (const name of new Set([...Object.keys(from?.bones ?? {}), ...Object.keys(to?.bones ?? {})])) {
    const key = name as keyof typeof bones;
    const a = from?.bones?.[key] ?? [0, 0, 0], b = to?.bones?.[key] ?? [0, 0, 0];
    bones[key] = [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * amount) as [number, number, number];
  }
  const a = from?.hips ?? [0, 0, 0], b = to?.hips ?? [0, 0, 0];
  return { bones, hips: [0, 1, 2].map(i => a[i] + (b[i] - a[i]) * amount) as [number, number, number] };
}

export function bedEntry({ time, anchor, ground, seat, from, goal, pose, hipHeight }: {
  time: number; anchor: { x: number; z: number; yaw: number }; ground: number; seat: number;
  from: BedRoot; goal: BedRoot; pose: BodyPose | null; hipHeight: number;
}) {
  const { approach, sit, recline } = BED_ENTRY;
  const a = smooth(time / approach), s = smooth((time - approach) / sit);
  const r = smooth((time - approach - sit) / recline);
  const c = smooth((time - approach - sit - recline) / BED_ENTRY.settle);
  const sign = seat === 0 ? -1 : 1;
  const forward = new Vector3(Math.sin(anchor.yaw), 0, Math.cos(anchor.yaw));
  const across = new Vector3(Math.cos(anchor.yaw), 0, -Math.sin(anchor.yaw));
  const center = new Vector3(anchor.x, ground, anchor.z);
  const edge = center.clone().addScaledVector(across, sign * (BED.width / 2 + 0.22)).addScaledVector(forward, 0.3);
  const seated = edge.clone().addScaledVector(across, -sign * 0.4);
  const outward = new Quaternion().setFromAxisAngle(UP, anchor.yaw + sign * Math.PI / 2);
  const sitPose: BodyPose = { hips: [0, BED.mattress + 0.09 - hipHeight, 0], bones: {
    LeftUpperLeg: [-88, 0, -3], RightUpperLeg: [-88, 0, 3],
    LeftLowerLeg: [92, 0, 0], RightLowerLeg: [92, 0, 0],
    LeftFoot: [-4, 0, 0], RightFoot: [-4, 0, 0], Spine: [6, 0, 0], Head: [8, 0, 0],
  } };
  let bodyPose = blendBedPose(null, sitPose, s);
  const root: BedRoot = { pos: from.pos.clone().lerp(edge, a).lerp(seated, s), quat: from.quat.clone().slerp(outward, a) };
  // First lie on your own side, face up. Only then turn toward your partner.
  const flat: BedRoot = {
    pos: center.clone().addScaledVector(across, sign * 0.43).addScaledVector(forward, 0.95).addScaledVector(UP, BED.mattress + 0.12),
    quat: new Quaternion().setFromAxisAngle(UP, anchor.yaw).multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2)),
  };
  if (time > approach + sit) {
    bodyPose = blendBedPose(sitPose, null, r);
    // The legs follow the torso, rather than every joint starting and stopping together.
    const legU = Math.max(0, Math.min(1, (time - approach - sit) / recline));
    const left = smooth((legU - 0.035) / 0.965), right = smooth((legU - 0.08) / 0.92);
    bodyPose.bones!.LeftUpperLeg = [-88 * (1 - left), 0, -3 * (1 - left)];
    bodyPose.bones!.LeftLowerLeg = [92 * (1 - left), 0, 0];
    bodyPose.bones!.RightUpperLeg = [-88 * (1 - right), 0, 3 * (1 - right)];
    bodyPose.bones!.RightLowerLeg = [92 * (1 - right), 0, 0];
    bodyPose.bones!.Spine = [6 * (1 - r) + Math.sin(r * Math.PI) * 7, 0, 0];
    const hips = seated.clone().addScaledVector(UP, BED.mattress + 0.09);
    const flatHips = flat.pos.clone().add(new Vector3(0, hipHeight, 0).applyQuaternion(flat.quat));
    root.quat.copy(outward).slerp(flat.quat, r);
    // Rotate about the pelvis, keeping it supported instead of rotating about the feet.
    root.pos.copy(hips).lerp(flatHips, r).addScaledVector(UP, Math.sin(r * Math.PI) * 0.035).sub(new Vector3(0, hipHeight + (bodyPose.hips?.[1] ?? 0), 0).applyQuaternion(root.quat));
  }
  if (time >= approach + sit + recline) {
    root.pos.copy(flat.pos).lerp(goal.pos, c);
    root.quat.copy(flat.quat).slerp(goal.quat, c);
    bodyPose = blendBedPose(null, pose, c);
  }
  // [izquierda, derecha]: la izquierda hacia el lado izquierdo de quien está sentado mirando hacia afuera (al revés,
  // las manos se cruzaban detrás de la espalda: Jorge, 27 nov).
  const hands = [-sign, sign].map(dz => center.clone().addScaledVector(across, sign * (BED.width / 2 - 0.13))
    .addScaledVector(forward, 0.3 + dz * 0.28).addScaledVector(UP, BED.mattress + 0.07));
  const walkSpeed = time >= 0 && time < approach ? from.pos.distanceTo(edge) * 30 * (time / approach) ** 2 * (1 - time / approach) ** 2 / approach : 0;
  return { root, pose: bodyPose, walkSpeed, hands, handWeight: s * (1 - r), cuddle: c, support: r };
}

export const PICNIC_ENTRY_SECONDS = 2.4;

/** Sit on the blanket before reclining. All rotations pivot about the supported pelvis. */
export function picnicEntry({ time, from, goal, pose, hipHeight, surface }: {
  time: number; from: BedRoot; goal: BedRoot; pose: BodyPose | null; hipHeight: number; surface: number;
}) {
  const a = smooth(time / .5), s = smooth((time - .5) / .55), r = smooth((time - 1.05) / .85), c = smooth((time - 1.9) / .5);
  const headward = new Vector3(0, 1, 0).applyQuaternion(goal.quat);
  const upright = new Quaternion().setFromAxisAngle(UP, Math.atan2(-headward.x, -headward.z));
  const flatQuat = upright.clone().multiply(new Quaternion().setFromAxisAngle(new Vector3(1, 0, 0), -Math.PI / 2));
  const finalHip = goal.pos.clone().add(new Vector3(0, hipHeight, 0).applyQuaternion(goal.quat));
  const sitHip = finalHip.clone().addScaledVector(headward, -.16); sitHip.y = surface + .17;
  const sitPose: BodyPose = { hips: [0, surface + .17 - hipHeight, 0], bones: {
    LeftUpperLeg: [-86, 0, -3], RightUpperLeg: [-86, 0, 3], LeftLowerLeg: [8, 0, 0], RightLowerLeg: [10, 0, 0], Spine: [10, 0, 0], Chest: [4, 0, 0], Head: [8, 0, 0],
  } };
  let bodyPose = blendBedPose(null, sitPose, s);
  const root = { pos: from.pos.clone().lerp(new Vector3(sitHip.x, from.pos.y, sitHip.z), a), quat: from.quat.clone().slerp(upright, a) };
  if (time > 1.05) {
    bodyPose = blendBedPose(sitPose, null, r);
    root.quat.copy(upright).slerp(flatQuat, r);
    const hip = sitHip.clone().lerp(finalHip, r);
    root.pos.copy(hip).sub(new Vector3(0, hipHeight + (bodyPose.hips?.[1] ?? 0), 0).applyQuaternion(root.quat));
  }
  if (time >= 1.9) {
    bodyPose = blendBedPose(null, pose, c);
    root.quat.copy(flatQuat).slerp(goal.quat, c);
    root.pos.copy(finalHip).sub(new Vector3(0, hipHeight, 0).applyQuaternion(root.quat));
  }
  const across = new Vector3(1, 0, 0).applyQuaternion(upright);
  // [izquierda, derecha]: +x del cuerpo es su izquierda.
  const hands = [1, -1].map(sign => sitHip.clone().addScaledVector(headward, .2).addScaledVector(across, sign * .28).setY(surface + .05));
  return { root, pose: bodyPose, support: 1, cuddle: c, hands, handWeight: s * (1 - r) };
}

/** Reverse the same supported path, ending upright at the room's safe exit position. */
export function bedExitMotion({ time, anchor, ground, seat, from, pose, standing, hipHeight }: {
  time: number; anchor: { x: number; z: number; yaw: number }; ground: number; seat: number;
  from: BedRoot; pose: BodyPose | null; standing: BedRoot; hipHeight: number;
}) {
  const u = Math.max(0, Math.min(1, time / BED_EXIT_SECONDS));
  const frame = bedEntry({ time: (1 - u) * BED_ENTRY_SECONDS, anchor, ground, seat, from: standing, goal: from, pose, hipHeight });
  frame.walkSpeed *= BED_ENTRY_SECONDS / BED_EXIT_SECONDS;
  return frame;
}
