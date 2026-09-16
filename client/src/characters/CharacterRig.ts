import {
  AnimationMixer,
  Box3,
  Group,
  SkeletonHelper,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Object3D,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { BodyParams, Side } from '../couple/simulation';
import { resolveHumanoidBones, type HumanoidBones } from './bones';
import { solveTwoBoneIK } from './twoBoneIK';

// Ground speed at which the placeholder Walk clip doesn't slide, per meter of character height.
const WALK_CLIP_SPEED_PER_METER = 1.26 / 1.78;
const IK_BLEND_RATE = 8;

type ArmState = { target: Vector3; goal: number; weight: number };

const up = new Vector3(0, 1, 0);
const forward = new Vector3();
const left = new Vector3();
const shoulder = new Vector3();
const pole = new Vector3();

function findClip(clips: AnimationClip[], name: string) {
  const clip = clips.find((c) => c.name === name);
  if (!clip) throw new Error(`Falta la animación "${name}" en el modelo`);
  return clip;
}

export class CharacterRig {
  readonly root = new Group();
  readonly skeletonHelper: SkeletonHelper;
  readonly height: number;
  readonly shoulderOffset: number;
  readonly reach: number;

  private readonly bones: HumanoidBones;
  private readonly mixer: AnimationMixer;
  private readonly idle: AnimationAction;
  private readonly walk: AnimationAction;
  private readonly walkClipSpeed: number;
  private readonly arms: Record<Side, ArmState> = {
    Left: { target: new Vector3(), goal: 0, weight: 0 },
    Right: { target: new Vector3(), goal: 0, weight: 0 },
  };

  constructor(source: { scene: Object3D; animations: AnimationClip[] }) {
    const model = cloneSkinned(source.scene);
    this.root.add(model);
    this.root.updateMatrixWorld(true);

    this.bones = resolveHumanoidBones(model);
    const upperArm = this.bones.LeftUpperArm.getWorldPosition(new Vector3());
    const lowerArm = this.bones.LeftLowerArm.getWorldPosition(new Vector3());
    const hand = this.bones.LeftHand.getWorldPosition(new Vector3());
    const forearmLength = lowerArm.distanceTo(hand);
    this.shoulderOffset = Math.abs(upperArm.x);
    this.reach = upperArm.distanceTo(lowerArm) + forearmLength + forearmLength * 0.3;

    const bounds = new Box3().setFromObject(model);
    this.height = bounds.max.y - bounds.min.y;
    this.walkClipSpeed = WALK_CLIP_SPEED_PER_METER * this.height;

    this.mixer = new AnimationMixer(model);
    this.idle = this.mixer.clipAction(findClip(source.animations, 'Idle')).play();
    this.walk = this.mixer.clipAction(findClip(source.animations, 'Walk')).play();
    this.walk.setEffectiveWeight(0);

    this.skeletonHelper = new SkeletonHelper(model);
  }

  bodyParams(maxSpeed: number): BodyParams {
    return { maxSpeed, shoulderOffset: this.shoulderOffset, reach: this.reach };
  }

  shoulderWorld(side: Side, out: Vector3) {
    return this.bones[`${side}UpperArm`].getWorldPosition(out);
  }

  setArmGoal(side: Side, target: Vector3 | null, goal: number) {
    const arm = this.arms[side];
    if (target) arm.target.copy(target);
    arm.goal = goal;
  }

  animate(speed: number, dt: number) {
    const walkWeight = Math.min(speed / (this.walkClipSpeed * 0.5), 1);
    this.walk.setEffectiveWeight(walkWeight);
    this.idle.setEffectiveWeight(1 - walkWeight);
    this.walk.timeScale = Math.max(speed / this.walkClipSpeed, 0.5);
    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
  }

  applyArmIK(dt: number) {
    const blend = 1 - Math.exp(-IK_BLEND_RATE * dt);
    forward.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    left.set(1, 0, 0).applyQuaternion(this.root.quaternion);

    for (const side of ['Left', 'Right'] as const) {
      const arm = this.arms[side];
      arm.weight += (arm.goal - arm.weight) * blend;
      if (arm.weight < 0.001) continue;

      const outward = side === 'Left' ? 1 : -1;
      this.shoulderWorld(side, shoulder);
      pole
        .copy(shoulder)
        .addScaledVector(up, -0.3 * this.height)
        .addScaledVector(forward, -0.25 * this.height)
        .addScaledVector(left, 0.1 * this.height * outward);

      const b = this.bones;
      solveTwoBoneIK(b[`${side}UpperArm`], b[`${side}LowerArm`], b[`${side}Hand`], arm.target, pole, arm.weight);
    }
  }
}
