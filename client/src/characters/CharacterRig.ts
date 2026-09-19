import {
  AnimationMixer,
  Box3,
  Group,
  SkeletonHelper,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Material,
  type Mesh,
  type Object3D,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { BodyParams, Side } from '@shared/simulation.ts';
import { resolveHumanoidBones, type HumanoidBoneName, type HumanoidBones } from './bones';
import { solveTwoBoneIK } from './twoBoneIK';

// Ground speed at which the placeholder Walk clip doesn't slide, per meter of character height.
const WALK_CLIP_SPEED_PER_METER = 1.26 / 1.78;
const IK_BLEND_RATE = 8;
const MODE_BLEND_RATE = 5;
const STEP_BLEND_RATE = 10;
const GHOST_FADE = 0.72;

// relaxed: elbow hangs down and back. embrace: elbow low and slightly out, reaching forward to a partner.
// frame: elbow held out to the side and barely below the shoulder — the waltz frame.
export type ArmStyle = 'relaxed' | 'embrace' | 'frame';

// Dance clips hold two units (one per press, alternating sides), so time comes from pulse/step parity.
export type Motion =
  | { mode: 'walk'; speed: number }
  | { mode: 'dance'; barU: number; pulse: number; stepping: boolean; stepIndex: number };

const parity = (n: number) => ((n % 2) + 2) % 2;

type ArmState = { target: Vector3; goal: number; weight: number; style: ArmStyle };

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
  private readonly sway: AnimationAction;
  private readonly step: AnimationAction;
  private readonly walkClipSpeed: number;
  private danceWeight = 0;
  private stepWeight = 0;
  private ghost = 0;
  private readonly materials: Material[] = [];
  private readonly arms: Record<Side, ArmState> = {
    Left: { target: new Vector3(), goal: 0, weight: 0, style: 'relaxed' },
    Right: { target: new Vector3(), goal: 0, weight: 0, style: 'relaxed' },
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
    const action = (name: string, weight: number) => this.mixer.clipAction(findClip(source.animations, name)).play().setEffectiveWeight(weight);
    this.idle = action('Idle', 1);
    this.walk = action('Walk', 0);
    // Dance clips are driven by the song clock, never by elapsed frame time.
    this.sway = action('DanceSway', 0).setEffectiveTimeScale(0);
    this.step = action('DanceStep', 0).setEffectiveTimeScale(0);

    this.skeletonHelper = new SkeletonHelper(model);

    model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.material = (mesh.material as Material).clone();
      this.materials.push(mesh.material as Material);
    });
  }

  // 0 = presente, 1 = fantasma: se desvanece cuando la conexión con esa persona se pierde.
  setGhost(amount: number) {
    if (Math.abs(amount - this.ghost) < 0.005) return;
    const wasTransparent = this.ghost > 0.01;
    this.ghost = amount;
    const transparent = amount > 0.01;
    for (const material of this.materials) {
      material.transparent = transparent;
      material.opacity = 1 - GHOST_FADE * amount;
      material.depthWrite = amount < 0.5;
      if (transparent !== wasTransparent) material.needsUpdate = true;
    }
  }

  bodyParams(maxSpeed: number): BodyParams {
    return { maxSpeed, shoulderOffset: this.shoulderOffset, reach: this.reach };
  }

  boneWorld(name: HumanoidBoneName, out: Vector3) {
    return this.bones[name].getWorldPosition(out);
  }

  shoulderWorld(side: Side, out: Vector3) {
    return this.boneWorld(`${side}UpperArm`, out);
  }

  basis(outForward: Vector3, outLeft: Vector3) {
    outForward.set(0, 0, 1).applyQuaternion(this.root.quaternion);
    outLeft.set(1, 0, 0).applyQuaternion(this.root.quaternion);
  }

  setArmGoal(side: Side, target: Vector3 | null, goal: number, style: ArmStyle = 'relaxed') {
    const arm = this.arms[side];
    if (target) arm.target.copy(target);
    arm.goal = goal;
    arm.style = style;
  }

  animate(motion: Motion, dt: number) {
    const dancing = motion.mode === 'dance';
    this.danceWeight += ((dancing ? 1 : 0) - this.danceWeight) * (1 - Math.exp(-MODE_BLEND_RATE * dt));
    const locomotion = 1 - this.danceWeight;

    const speed = dancing ? 0 : motion.speed;
    const walkBlend = Math.min(speed / (this.walkClipSpeed * 0.5), 1);
    this.walk.setEffectiveWeight(locomotion * walkBlend);
    this.idle.setEffectiveWeight(locomotion * (1 - walkBlend));
    this.walk.timeScale = Math.max(speed / this.walkClipSpeed, 0.5);

    if (dancing) {
      this.stepWeight += ((motion.stepping ? 1 : 0) - this.stepWeight) * (1 - Math.exp(-STEP_BLEND_RATE * dt));
      this.sway.time = ((parity(motion.pulse) + motion.barU) / 2) * this.sway.getClip().duration;
      this.step.time = ((parity(motion.stepIndex) + motion.barU) / 2) * this.step.getClip().duration;
    }
    this.sway.setEffectiveWeight(this.danceWeight * (1 - this.stepWeight));
    this.step.setEffectiveWeight(this.danceWeight * this.stepWeight);

    this.mixer.update(dt);
    this.root.updateMatrixWorld(true);
  }

  applyArmIK(dt: number) {
    const blend = 1 - Math.exp(-IK_BLEND_RATE * dt);
    this.basis(forward, left);

    for (const side of ['Left', 'Right'] as const) {
      const arm = this.arms[side];
      arm.weight += (arm.goal - arm.weight) * blend;
      if (arm.weight < 0.001) continue;

      const outward = side === 'Left' ? 1 : -1;
      const h = this.height;
      this.shoulderWorld(side, shoulder);
      if (arm.style === 'frame') {
        pole.copy(shoulder).addScaledVector(up, -0.1 * h).addScaledVector(left, 0.5 * h * outward);
      } else if (arm.style === 'embrace') {
        pole.copy(shoulder).addScaledVector(up, -0.35 * h).addScaledVector(left, 0.15 * h * outward);
      } else {
        pole.copy(shoulder).addScaledVector(up, -0.3 * h).addScaledVector(forward, -0.25 * h).addScaledVector(left, 0.1 * h * outward);
      }

      const b = this.bones;
      solveTwoBoneIK(b[`${side}UpperArm`], b[`${side}LowerArm`], b[`${side}Hand`], arm.target, pole, arm.weight);
    }
  }
}
