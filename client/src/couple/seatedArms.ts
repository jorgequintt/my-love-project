import { Vector3 } from 'three';
import type { CharacterRig } from '../characters/CharacterRig';
import type { Side, CoupleState } from '@shared/simulation.ts';
import type { BenchSpot } from '@shared/benches.ts';
import { seatedPair } from '@shared/seating.ts';
import { authoredPoses, blendCorrection } from './poseLibrary';

const forward = new Vector3(), left = new Vector3(), hips = new Vector3(), target = new Vector3();

/** The original bench posture, shared by individual and together seating. */
export function restSeatedHands(rig: CharacterRig, heldSide?: Side) {
  if (!rig.sitting) return;
  rig.basis(forward, left); rig.boneWorld('Hips', hips);
  for (const side of ['Left', 'Right'] as const) {
    if (side === heldSide) continue;
    target.copy(hips).addScaledVector(forward, .2 * rig.height).addScaledVector(left, (side === 'Left' ? 1 : -1) * .07 * rig.height);
    target.y += .06 * rig.height;
    rig.setArmGoal(side, target, .9, 'relaxed');
  }
}

export function seatedSideToward(rig: CharacterRig, other: CharacterRig) {
  rig.basis(forward, left);
  return (other.root.position.x - rig.root.position.x) * left.x + (other.root.position.z - rig.root.position.z) * left.z >= 0 ? 1 : -1;
}

/** The original seated embrace: his inside arm rests on her far shoulder. */
export function embraceSeatedShoulder(him: CharacterRig, her: CharacterRig) {
  const arm = seatedSideToward(him, her) === 1 ? 'Left' : 'Right';
  const far = seatedSideToward(her, him) === 1 ? 'Right' : 'Left';
  her.basis(forward, left); her.shoulderWorld(far, target);
  target.addScaledVector(forward, -.05 * her.height); target.y -= .02 * her.height;
  him.setArmGoal(arm, target, 1, 'embrace');
}

/** Apply the editor's seated poses to independent seats as well as paired encounters. */
export class SeatedPoseAnimator {
  private shoulder = 0;

  apply(rigs: readonly [CharacterRig, CharacterRig], state: CoupleState, seats: readonly BenchSpot[], dt: number, busy = false) {
    const pair = busy ? null : seatedPair(seats, state.bodies);
    const [him, her] = state.bodies;
    const goal = pair && her.cuddling ? 1 : 0;
    this.shoulder += (goal - this.shoulder) * (1 - Math.exp(-8 * dt));
    if (!pair) this.shoulder = 0;
    if (busy) return;
    rigs.forEach((rig, i) => {
      if (state.bodies[i].seat !== null) restSeatedHands(rig, state.holding ? state.bodies[i].handSide : undefined);
    });
    if (!pair) return;
    if (him.cuddling || her.cuddling) embraceSeatedShoulder(rigs[0], rigs[1]);
    const upright = authoredPoses.poses.sentados, shoulder = authoredPoses.poses['sentados:hombro'];
    if (upright || shoulder) rigs.forEach((rig, i) => rig.setPoseCorrection(blendCorrection(upright?.[i], shoulder?.[i], this.shoulder), 1, pair.spots[0].yaw));
  }
}
