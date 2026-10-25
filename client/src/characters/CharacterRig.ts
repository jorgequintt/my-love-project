import {
  AnimationMixer,
  Box3,
  Euler,
  Matrix4,
  Quaternion,
  Group,
  SkeletonHelper,
  Vector3,
  type AnimationAction,
  type AnimationClip,
  type Bone,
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
  // `rest` (0–1): al terminar el baile del claro se van quedando quietos, de pie, sin mecerse.
  // `body`: lo que la variante del vals agrega encima de la animación: bajar (m), inclinarse de costado (radianes,
  // positivo levanta el lado izquierdo) y arquear la espalda hacia atrás (radianes).
  | { mode: 'dance'; barU: number; pulse: number; stepping: boolean; stepIndex: number; rest?: number; body?: { drop: number; lean: number; arch: number } };

const parity = (n: number) => ((n % 2) + 2) % 2;

// Sentado en un banco (asiento a 46 cm): la cadera queda justo encima de la tabla, los muslos hacia
// adelante y las piernas cayendo hasta el piso. Se mezcla suave sobre lo que hagan las animaciones.
const SIT_HIPS_Y = 0.52;
const SIT_BLEND_RATE = 6;
// Recostarse sobre el hombro del otro: la espalda, el pecho y la cabeza se inclinan hacia su lado.
const LEAN = { spine: 6, chest: 7, head: 16, headTurn: 10 };
const DEG = Math.PI / 180;
const sitEuler = new Euler();
const sitQuat = new Quaternion();

// `bend`: hacia dónde va el codo, en la base del personaje (arriba, adelante, afuera) y en alturas de cuerpo.
// Se suaviza, así cambiar de estilo no hace saltar el codo de un lado al otro.
// `grip`: si la mano está tomada de otra, hacia dónde mira la palma (en el mundo); null si está libre.
// `hand`: giro extra de la mano (grados, [x, y, z] en la base de la mano), ya suavizado; `curl`: cuánto se cierran los
// dedos al tomar otra mano (grados).
type ArmState = {
  target: Vector3;
  goal: number;
  weight: number;
  style: ArmStyle;
  bend: Vector3;
  bendGoal: Vector3;
  grip: Vector3;
  gripGoal: number;
  gripWeight: number;
  hand: Vector3;
  handGoal: Vector3;
  curl: number;
};
// Lo que el editor de poses del baile puede fijar de cada brazo, además del estilo.
export type ArmExtra = { bend?: readonly number[]; hand?: readonly number[]; curl?: number };
const newArm = (): ArmState => ({
  target: new Vector3(),
  goal: 0,
  weight: 0,
  style: 'relaxed',
  bend: BENDS.relaxed.clone(),
  bendGoal: BENDS.relaxed.clone(),
  grip: new Vector3(),
  gripGoal: 0,
  gripWeight: 0,
  hand: new Vector3(),
  handGoal: new Vector3(),
  curl: GRIP_CURL,
});
// Un beso: grados hacia adelante de espalda, pecho y cabeza; la cabeza además gira (`turn`) y se ladea (`tilt`).
// `hair` (si el modelo tiene pelo largo en su propio hueso): cómo se acomoda la melena, en grados [x, y, z].
export type KissPose = { spine: number; chest: number; head: number; turn: number; tilt: number; hair?: readonly number[] };

// Los dedos, un poco cerrados en reposo; al tomarse de las manos se cierran entre los del otro.
const REST_CURL = 12 * (Math.PI / 180);
const GRIP_CURL = 68 * (Math.PI / 180);
const handEuler = new Euler();
const handTwist = new Quaternion();
const handBase = new Quaternion();
const palm = new Vector3();
const gripTarget = new Vector3();
const INTERLACE = 0.008;
const fingerUp = new Vector3();
const axisX = new Vector3();
const axisY = new Vector3();
const axisZ = new Vector3();
const basisMatrix = new Matrix4();
const armatureQuat = new Quaternion();
const parentQuat = new Quaternion();
const gripQuat = new Quaternion();
const curlEuler = new Euler();

const BENDS: Record<ArmStyle, Vector3> = {
  frame: new Vector3(-0.1, 0, 0.5),
  embrace: new Vector3(-0.35, 0, 0.15),
  relaxed: new Vector3(-0.3, -0.25, 0.1),
};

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
  private sitGoal = 0;
  private sitWeight = 0;
  // Hacia qué lado se recuesta (+1 su izquierda, −1 su derecha) y cuánto, ya mezclado.
  private leanSide = 0;
  private leanWeight = 0;
  private readonly materials: Material[] = [];
  private readonly arms: Record<Side, ArmState> = {
    Left: newArm(),
    Right: newArm(),
  };
  // Los dedos, si el modelo los tiene (los de relleno sí: «LeftFingers» y «RightFingers»).
  private readonly fingers: Partial<Record<Side, Bone>> = {};
  // El pelo largo, si cuelga de su propio hueso («Hair»).
  private readonly hair: Bone | null;
  // Menos de 1 hace más lentos los cambios de pose y de brazos: al volver del baile del claro, todo se acomoda despacio.
  blendScale = 1;

  constructor(source: { scene: Object3D; animations: AnimationClip[] }) {
    const model = cloneSkinned(source.scene);
    this.root.add(model);
    this.root.updateMatrixWorld(true);

    this.bones = resolveHumanoidBones(model);
    for (const side of ['Left', 'Right'] as const) {
      const bone = model.getObjectByName(`${side}Fingers`) as Bone | undefined;
      if (bone?.isBone) this.fingers[side] = bone;
    }
    const hair = model.getObjectByName('Hair') as Bone | undefined;
    this.hair = hair?.isBone ? hair : null;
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

  // `grip`: la mano va tomada de otra, con la palma mirando hacia ahí (de palma a palma, dedos arriba y entrelazados).
  // `extra`: el codo, el giro de la mano y los dedos como los dejó el editor de poses (si no, los del estilo).
  setArmGoal(side: Side, target: Vector3 | null, goal: number, style: ArmStyle = 'relaxed', grip: Vector3 | null = null, extra?: ArmExtra) {
    const arm = this.arms[side];
    if (target) arm.target.copy(target);
    arm.goal = goal;
    arm.style = style;
    arm.gripGoal = grip ? 1 : 0;
    if (grip) arm.grip.copy(grip).normalize();
    if (extra?.bend) arm.bendGoal.fromArray(extra.bend);
    else arm.bendGoal.copy(BENDS[style]);
    if (extra?.hand) arm.handGoal.fromArray(extra.hand);
    else arm.handGoal.set(0, 0, 0);
    arm.curl = extra?.curl !== undefined ? extra.curl * (Math.PI / 180) : GRIP_CURL;
  }

  animate(motion: Motion, dt: number) {
    const dancing = motion.mode === 'dance';
    const danceGoal = dancing ? 1 - (motion.rest ?? 0) : 0;
    this.danceWeight += (danceGoal - this.danceWeight) * (1 - Math.exp(-MODE_BLEND_RATE * this.blendScale * dt));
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

    this.undoDanceBody();
    this.undoArmIK();
    this.mixer.update(dt);
    if (dancing && motion.body) this.applyDanceBody(motion.body);
    this.applySit(dt);
    this.applyKiss(dt);
    this.root.updateMatrixWorld(true);
  }

  // Sentarse o pararse; la pose cambia en medio segundo.
  setSitting(sitting: boolean) {
    this.sitGoal = sitting ? 1 : 0;
  }

  // Recostarse hacia un lado (+1 su izquierda, −1 su derecha), o 0 para enderezarse.
  setLean(side: number) {
    if (side !== 0) this.leanSide = side;
    this.leanGoal = side === 0 ? 0 : 1;
  }

  private leanGoal = 0;
  private kissGoal = 0;
  private kissWeight = 0;
  private kissPose: KissPose = { spine: 5, chest: 7, head: 15, turn: 0, tilt: 0 };

  // El beso, mirándose de frente: él se inclina y baja la cara, ella sube la suya. La pose la fija el editor.
  // `amount` (0–1) lo marca quien los acerca, para que acercarse y besarse sean un solo movimiento.
  setKiss(amount: number, pose: KissPose) {
    this.kissGoal = amount;
    this.kissPose = pose;
  }

  // Si el modelo tiene la parte de atrás del pelo en su propio hueso (los de antes no).
  get hasHair() {
    return this.hair !== null;
  }

  get sitting() {
    return this.sitWeight > 0.5;
  }

  private applyKiss(dt: number) {
    // Sigue a `amount` casi al instante (solo suaviza los saltos, como al cambiar de momento en el editor).
    this.kissWeight += (this.kissGoal - this.kissWeight) * (1 - Math.exp(-12 * dt));
    const k = this.kissWeight;
    // El pelo no lo toca ninguna animación: se pone desde el reposo, y sin beso queda como cae.
    const hair = this.kissPose.hair;
    if (this.hair) {
      this.hair.quaternion.identity();
      if (hair && k >= 0.001) this.hair.quaternion.slerp(sitQuat.setFromEuler(sitEuler.set(hair[0] * DEG, hair[1] * DEG, hair[2] * DEG)), k);
    }
    if (k < 0.001) return;
    const b = this.bones;
    // Rotaciones fijas (no sumadas a la animación): ver `applySit`. En X positivo se inclina hacia adelante.
    const p = this.kissPose;
    for (const [bone, x, y, z] of [
      ['Spine', p.spine, 0, 0],
      ['Chest', p.chest, 0, 0],
      ['Head', p.head, p.turn, -p.tilt],
    ] as const) {
      sitQuat.setFromEuler(sitEuler.set(x * DEG, y * DEG, z * DEG));
      b[bone].quaternion.slerp(sitQuat, k);
    }
  }

  // Lo que la variante del vals sumó en el último cuadro, para quitarlo antes del siguiente.
  private readonly danceBody = { drop: 0, lean: 0, arch: 0 };

  // Se suma encima de la animación. Ojo: el mezclador solo vuelve a escribir un hueso si su valor animado cambió
  // (el pecho y la cabeza del vals son fijos), así que lo sumado se quita siempre antes de mezclar (`undoDanceBody`):
  // si no, se acumula cuadro a cuadro hasta doblarla.
  private applyDanceBody({ drop, lean, arch }: { drop: number; lean: number; arch: number }) {
    const w = this.danceWeight;
    const d = this.danceBody;
    d.drop = drop * w;
    d.lean = lean * w;
    d.arch = arch * w;
    this.offsetDanceBody(1);
  }

  private undoDanceBody() {
    const d = this.danceBody;
    if (d.drop === 0 && d.lean === 0 && d.arch === 0) return;
    this.offsetDanceBody(-1);
    d.drop = d.lean = d.arch = 0;
  }

  private offsetDanceBody(sign: 1 | -1) {
    const { drop, lean, arch } = this.danceBody;
    const b = this.bones;
    b.Hips.position.y -= sign * drop;
    b.Spine.quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(0, 0, sign * lean)));
    b.Chest.quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(-sign * arch, 0, 0)));
    b.Head.quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(-sign * arch * 0.6, 0, 0)));
  }

  private applySit(dt: number) {
    const blend = 1 - Math.exp(-SIT_BLEND_RATE * dt);
    this.sitWeight += (this.sitGoal - this.sitWeight) * blend;
    this.leanWeight += (this.leanGoal * this.sitGoal - this.leanWeight) * blend;
    const w = this.sitWeight;
    if (w < 0.001) return;
    const b = this.bones;
    const pose = (bone: HumanoidBoneName, x: number, y = 0, z = 0, weight = w) => {
      sitQuat.setFromEuler(sitEuler.set(x * DEG, y * DEG, z * DEG));
      b[bone].quaternion.slerp(sitQuat, weight);
    };
    for (const side of ['Left', 'Right'] as const) {
      pose(`${side}UpperLeg`, -88, 0, 0);
      pose(`${side}LowerLeg`, 92, 0, 0);
      pose(`${side}Foot`, -4, 0, 0);
    }
    b.Hips.position.y += (SIT_HIPS_Y - b.Hips.position.y) * w;
    const l = this.leanWeight;
    if (l < 0.001) return;
    // Rotar en Z positivo levanta el lado izquierdo: para inclinarse hacia la izquierda va negativo.
    // Se fija la rotación entera (no se suma a la de la animación): no todos los huesos los vuelve a poner
    // el mezclador en cada cuadro, y sumada se acumularía hasta dar vueltas.
    const tilt = -this.leanSide * l;
    b.Spine.quaternion.setFromEuler(sitEuler.set(0, 0, tilt * LEAN.spine * DEG));
    b.Chest.quaternion.setFromEuler(sitEuler.set(0, 0, tilt * LEAN.chest * DEG));
    b.Head.quaternion.setFromEuler(sitEuler.set(4 * l * DEG, this.leanSide * l * LEAN.headTurn * DEG, tilt * LEAN.head * DEG));
  }

  // Los brazos como estaban antes del IK del cuadro anterior (lo que puso la animación). El mezclador solo vuelve a
  // escribir un hueso si su valor animado cambió (en el vals los brazos son fijos): sin esto, el IK arrancaría de su
  // propio resultado anterior y el brazo se iría torciendo sobre sí mismo según lo que hicieron antes del baile.
  private readonly armBase = {
    Left: { upper: new Quaternion(), lower: new Quaternion(), saved: false },
    Right: { upper: new Quaternion(), lower: new Quaternion(), saved: false },
  };

  private undoArmIK() {
    for (const side of ['Left', 'Right'] as const) {
      const base = this.armBase[side];
      if (!base.saved) continue;
      this.bones[`${side}UpperArm`].quaternion.copy(base.upper);
      this.bones[`${side}LowerArm`].quaternion.copy(base.lower);
      base.saved = false;
    }
  }

  applyArmIK(dt: number) {
    for (const side of ['Left', 'Right'] as const) {
      const base = this.armBase[side];
      base.upper.copy(this.bones[`${side}UpperArm`].quaternion);
      base.lower.copy(this.bones[`${side}LowerArm`].quaternion);
      base.saved = true;
    }
    const blend = 1 - Math.exp(-IK_BLEND_RATE * this.blendScale * dt);
    this.basis(forward, left);

    for (const side of ['Left', 'Right'] as const) {
      const arm = this.arms[side];
      arm.weight += (arm.goal - arm.weight) * blend;
      arm.gripWeight += (arm.gripGoal * arm.goal - arm.gripWeight) * blend;
      const fingers = this.fingers[side];
      if (fingers) {
        const curl = REST_CURL + (arm.curl - REST_CURL) * arm.gripWeight;
        fingers.quaternion.setFromEuler(curlEuler.set(0, 0, (side === 'Left' ? -1 : 1) * curl));
      }
      if (arm.weight < 0.001) {
        this.bones[`${side}Hand`].quaternion.identity();
        continue;
      }

      const outward = side === 'Left' ? 1 : -1;
      const h = this.height;
      this.shoulderWorld(side, shoulder);
      // Un brazo que recién se suma toma su estilo de una vez; uno que ya está puesto lo cambia despacio.
      arm.bend.lerp(arm.bendGoal, arm.weight < 0.05 ? 1 : blend * 0.5);
      arm.hand.lerp(arm.handGoal, arm.weight < 0.05 ? 1 : blend);
      pole
        .copy(shoulder)
        .addScaledVector(up, arm.bend.x * h)
        .addScaledVector(forward, arm.bend.y * h)
        .addScaledVector(left, arm.bend.z * h * outward);

      const b = this.bones;
      // Tomadas, cada mano se corre medio dedo hacia un costado (la otra, hacia el otro): los dedos se intercalan.
      gripTarget.copy(arm.target);
      if (arm.gripWeight > 0.001) gripTarget.addScaledVector(palm.crossVectors(up, arm.grip), INTERLACE * arm.gripWeight);
      solveTwoBoneIK(b[`${side}UpperArm`], b[`${side}LowerArm`], b[`${side}Hand`], gripTarget, pole, arm.weight);
      // La mano: tomada (de palma a palma) o como venga del antebrazo, más el giro del editor. Desde el reposo, no
      // desde el cuadro anterior: las animaciones no tocan la mano, y sumado se quedaría torcida al soltarse.
      if (arm.gripWeight > 0.001) this.gripRotation(side, arm);
      else gripQuat.identity();
      handBase.identity().slerp(gripQuat, arm.gripWeight);
      const d = Math.PI / 180;
      handBase.multiply(handTwist.setFromEuler(handEuler.set(arm.hand.x * d, arm.hand.y * d, arm.hand.z * d)));
      b[`${side}Hand`].quaternion.identity().slerp(handBase, arm.weight);
    }
  }

  /**
   * La mano tomada: la palma hacia la del otro y los dedos hacia arriba. En reposo (pose T) los dedos de la mano
   * izquierda van por +X del esqueleto y los de la derecha por −X, con la palma hacia −Y y el pulgar hacia +Z.
   */
  private gripRotation(side: Side, arm: ArmState) {
    this.bones[`${side}Hand`].parent!.getWorldQuaternion(parentQuat);
    this.bones.Hips.parent!.getWorldQuaternion(armatureQuat);
    // Todo en la base del esqueleto.
    armatureQuat.invert();
    palm.copy(arm.grip).applyQuaternion(armatureQuat);
    fingerUp.set(0, 1, 0).applyQuaternion(armatureQuat);
    fingerUp.addScaledVector(palm, -fingerUp.dot(palm)).normalize();
    axisX.copy(fingerUp).multiplyScalar(side === 'Left' ? 1 : -1);
    axisY.copy(palm).negate();
    axisZ.crossVectors(axisX, axisY);
    gripQuat.setFromRotationMatrix(basisMatrix.makeBasis(axisX, axisY, axisZ));
    armatureQuat.invert();
    gripQuat.premultiply(armatureQuat).premultiply(parentQuat.invert());
  }
}
