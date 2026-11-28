import type { RigCorrection, EditableBone, Effector } from '../couple/poseLibrary';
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
  type SkinnedMesh,
} from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import type { BodyParams, Side } from '@shared/simulation.ts';
import { resolveHumanoidBones, type HumanoidBoneName, type HumanoidBones } from './bones';
import { solveTwoBoneIK } from './twoBoneIK';
import { blinker, FACES, FaceEyes, hideModelEyes, OPEN_EYES, type EyeLook } from './faceEyes';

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
  // `body`: lo que la variante del vals agrega encima de la animación (ver DanceBody).
  | { mode: 'dance'; barU: number; pulse: number; stepping: boolean; stepIndex: number; rest?: number; body?: DanceBody };

// Subir en puntas de pie (m), inclinarse de costado (radianes, positivo levanta el lado izquierdo), arquear la espalda
// hacia atrás (radianes) y, si se da, adónde mira la cabeza.
// `hair`: cómo se acomoda la parte de atrás del pelo largo mientras baila (grados [x, y, z]); en el beso manda la del beso.
export type DanceBody = { lift: number; lean: number; arch: number; gaze?: Gaze; hair?: readonly number[] };
export type Gaze = { up: number; turn: number };
// Del tobillo a la punta del pie, en alturas de cuerpo: para estirar el pie lo justo al subir en puntas.
const FOOT_LENGTH = 0.11;

const parity = (n: number) => ((n % 2) + 2) % 2;

// Sentado en un banco (asiento a 46 cm): la cadera queda justo encima de la tabla, los muslos hacia
// adelante y las piernas cayendo hasta el piso. Se mezcla suave sobre lo que hagan las animaciones.
const SIT_HIPS_Y = 0.52;
// Él, sentado, abre las rodillas (grados). *borrador*
export const HIS_SIT_SPREAD = 16;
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
// dedos al tomar otra mano (grados); `fingersDown`: tomada con los dedos hacia abajo (al caminar, con los brazos
// colgando) en vez de hacia arriba (en el baile).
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
  fingersDown: boolean;
  // Hacia dónde apuntan los dedos (en el mundo), si se pide: con la palma hacia arriba (cargando un animalito) ni
  // «arriba» ni «abajo» sirven.
  fingers: Vector3 | null;
  pole: Vector3 | null;
};
// Lo que el editor de poses del baile puede fijar de cada brazo, además del estilo (y, al caminar, los dedos abajo).
export type ArmExtra = { bend?: readonly number[]; hand?: readonly number[]; curl?: number; fingersDown?: boolean; fingers?: Vector3; pole?: Vector3 };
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
  fingersDown: false,
  fingers: null,
  pole: null,
});
// Un beso: grados hacia adelante de espalda, pecho y cabeza; la cabeza además gira (`turn`) y se ladea (`tilt`).
// `hair` (si el modelo tiene pelo largo en su propio hueso): cómo se acomoda la melena, en grados [x, y, z].
/**
 * Una pose de cuerpo entero para las interacciones (client/src/couple/together.ts): rotaciones fijas de cada hueso, en
 * grados [x, y, z] (como sentarse: X positivo inclina hacia adelante la espalda y levanta la pierna hacia adelante; en la
 * rodilla, X positivo la dobla), y cuánto se corre la cadera [x, y, z] (m, en el espacio del esqueleto). Lo que no
 * nombra queda como lo deja la animación.
 */
export type BodyPose = { bones?: Partial<Record<HumanoidBoneName, readonly [number, number, number]>>; hips?: readonly [number, number, number] };

export type KissPose = { spine: number; chest: number; head: number; turn: number; tilt: number; hair?: readonly number[] };

// Los dedos, un poco cerrados en reposo; al tomarse de las manos se cierran entre los del otro.
const REST_CURL = 12 * (Math.PI / 180);
const GRIP_CURL = 68 * (Math.PI / 180);
const handEuler = new Euler();
const handTwist = new Quaternion();
const handBase = new Quaternion();
const palm = new Vector3();
const handScratch = new Vector3();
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
  // Los ojos (los dibuja el juego; ver faceEyes.ts). null si el modelo no es ni él ni ella.
  readonly eyes: FaceEyes | null = null;
  private readonly face: 'el' | 'ella' | null = null;
  // Solo para los visores: si se da, los ojos van a esto (igual parpadean) en vez de seguir el momento.
  eyeOverride: EyeLook | null = null;
  private eyeLook: EyeLook = { ...OPEN_EYES };
  private eyeTime = 0;
  private readonly blink = blinker(Math.random() * 3);
  private smileLeft = 0;
  // Dónde está el otro y si van de la mano: así, cada tanto, lo mira de reojo.
  private partner = new Vector3();
  private hasPartner = false;
  private holdingHands = false;
  private glanceAt = 4 + Math.random() * 4;

  readonly hipHeight: number;
  // Eight rest-space corners per supporting bone, built once. No vertex skinning in the phone's frame loop.
  private readonly supportProbes: { bone: Bone; points: Vector3[] }[] = [];
  private readonly supportPoint = new Vector3();
  supportedSurface = 0;

  constructor(source: { scene: Object3D; animations: AnimationClip[] }) {
    const model = cloneSkinned(source.scene);
    this.root.add(model);
    this.root.updateMatrixWorld(true);

    this.bones = resolveHumanoidBones(model);
    this.hipHeight = this.bones.Hips.getWorldPosition(new Vector3()).y;
    const supportBones = new Set<Bone>(['Hips', 'Spine', 'Chest', 'Head', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot'].map(name => this.bones[name as HumanoidBoneName]));
    const inverseBones = new Map([...supportBones].map(bone => [bone, bone.matrixWorld.clone().invert()]));
    const boxes = new Map<Bone, Box3>();
    model.traverse(object => {
      const mesh = object as SkinnedMesh;
      if (!mesh.isSkinnedMesh) return;
      const positions = mesh.geometry.getAttribute('position'), indices = mesh.geometry.getAttribute('skinIndex'), weights = mesh.geometry.getAttribute('skinWeight');
      const point = new Vector3();
      for (let i = 0; i < positions.count; i++) {
        let dominant = 0;
        for (let j = 1; j < 4; j++) if (weights.getComponent(i, j) > weights.getComponent(i, dominant)) dominant = j;
        const bone = mesh.skeleton.bones[indices.getComponent(i, dominant)];
        if (!supportBones.has(bone)) continue;
        mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld);
        point.applyMatrix4(inverseBones.get(bone)!);
        if (!boxes.has(bone)) boxes.set(bone, new Box3());
        boxes.get(bone)!.expandByPoint(point);
      }
    });
    for (const [bone, box] of boxes) {
      const points: Vector3[] = [];
      for (const x of [box.min.x, box.max.x]) for (const y of [box.min.y, box.max.y]) for (const z of [box.min.z, box.max.z]) points.push(new Vector3(x, y, z));
      this.supportProbes.push({ bone, points });
    }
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

    this.face = model.getObjectByName('Ella') ? 'ella' : model.getObjectByName('El') ? 'el' : null;
    if (this.face) {
      hideModelEyes(model, FACES[this.face]);
      this.eyes = new FaceEyes(this.bones.Head, FACES[this.face]);
      this.materials.push(...this.eyes.materials);
    }
  }

  // Una sonrisa con los ojos (los arquitos felices) por unos segundos: al tomarse de la mano.
  smile(seconds: number) {
    this.smileLeft = Math.max(this.smileLeft, seconds);
  }

  // Dónde está el otro (null si no hay), y si van de la mano.
  setPartner(position: Vector3 | null, holding: boolean) {
    this.hasPartner = position !== null;
    if (position) this.partner.copy(position);
    this.holdingHands = holding;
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

  /** Keep the posed torso, head and legs resting on a mattress/blanket, including when rolled onto a side. */
  supportOnSurface(surface: number, weight = 1) {
    this.supportedSurface = surface;
    if (weight <= 0 || this.supportProbes.length === 0) return;
    this.root.updateMatrixWorld(true);
    let lowest = Infinity;
    for (const { bone, points } of this.supportProbes) for (const point of points) lowest = Math.min(lowest, this.supportPoint.copy(point).applyMatrix4(bone.matrixWorld).y);
    for (const side of ['Left', 'Right'] as const) lowest = Math.min(lowest, this.shoulderWorld(side, this.supportPoint).y - this.height * .055);
    this.root.position.y += (surface - lowest) * weight;
    this.root.updateMatrixWorld(true);
  }

  // Achica cuánto llegan las manos a su objetivo (0–1), por ejemplo hasta que el cuerpo esté en su lugar.
  scaleArmGoals(amount: number) {
    for (const side of ['Left', 'Right'] as const) this.arms[side].goal *= amount;
  }

  /** Keep contact relative to the partner while bodies change position. */
  captureArmContacts(anchor: Matrix4) {
    const inverse = anchor.clone().invert();
    return Object.fromEntries((['Left', 'Right'] as const).map(side => {
      const arm = this.arms[side];
      return [side, { target: arm.target.clone().applyMatrix4(inverse), goal: arm.goal, grip: arm.grip.clone(), gripGoal: arm.gripGoal, bend: arm.bendGoal.clone(), hand: arm.handGoal.clone(), curl: arm.curl }];
    })) as Record<Side, { target: Vector3; goal: number; grip: Vector3; gripGoal: number; bend: Vector3; hand: Vector3; curl: number }>;
  }

  blendArmContacts(previous: ReturnType<CharacterRig['captureArmContacts']>, anchor: Group, amount: number) {
    for (const side of ['Left', 'Right'] as const) {
      const arm = this.arms[side], from = previous[side];
      arm.target.lerpVectors(anchor.localToWorld(from.target.clone()), arm.target, amount);
      arm.goal = from.goal + (arm.goal - from.goal) * amount;
      arm.grip.lerpVectors(from.grip, arm.grip, amount).normalize();
      arm.gripGoal = from.gripGoal + (arm.gripGoal - from.gripGoal) * amount;
      arm.bendGoal.lerpVectors(from.bend, arm.bendGoal, amount);
      arm.handGoal.lerpVectors(from.hand, arm.handGoal, amount);
      arm.curl = from.curl + (arm.curl - from.curl) * amount;
    }
  }

  // `grip`: la mano va tomada de otra, con la palma mirando hacia ahí (de palma a palma, dedos arriba y entrelazados).
  // `extra`: el codo, el giro de la mano y los dedos como los dejó el editor de poses (si no, los del estilo).
  /** Dónde están las manos ahora (el medio de las dos), en el mundo: para poner encima lo que se carga. */
  handsMidpoint(out: Vector3) {
    this.bones.LeftHand.getWorldPosition(out);
    this.bones.RightHand.getWorldPosition(handScratch);
    return out.add(handScratch).multiplyScalar(0.5);
  }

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
    arm.fingersDown = extra?.fingersDown === true;
    if (extra?.fingers) (arm.fingers ??= new Vector3()).copy(extra.fingers).normalize();
    else arm.fingers = null;
    if (extra?.pole) (arm.pole ??= new Vector3()).copy(extra.pole);
    else arm.pole = null;
  }

  animate(motion: Motion, dt: number) {
    this.correction = null;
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

    this.restoreClipPose();
    if (this.previewTime !== null && !dancing) this.mixer.setTime(this.previewTime);
    else this.mixer.update(dt);
    if (dancing && motion.body) this.applyDanceBody(motion.body);
    this.applyGaze(dancing ? motion.body?.gaze : undefined, dt);
    this.danceHair = dancing ? motion.body?.hair : undefined;
    this.danceHairWeight += ((this.danceHair ? 1 : 0) - this.danceHairWeight) * (1 - Math.exp(-3 * dt));
    if (this.danceHair) this.lastDanceHair = this.danceHair;
    this.applySit(dt);
    this.applyBodyPose(dt);
    this.applyKiss(dt);
    this.applyEyes(dancing, dt);
    this.root.updateMatrixWorld(true);
  }

  // Los ojos según el momento: abiertos y parpadeando al caminar (de la mano, cada tanto lo mira de reojo);
  // bailando, entrecerrados (ella mira hacia arriba, a él; él hacia abajo); en el beso se cierran a medida que se
  // acercan; y al tomarse de la mano, una sonrisa con los ojos.
  private applyEyes(dancing: boolean, dt: number) {
    if (!this.eyes) return;
    this.eyeTime += dt;
    this.smileLeft = Math.max(0, this.smileLeft - dt);
    let goal: EyeLook;
    if (this.eyeOverride) {
      goal = this.eyeOverride;
    } else {
      goal = { ...OPEN_EYES };
      if (dancing && this.danceWeight > 0.5) {
        goal = this.face === 'ella' ? { ...goal, open: 0.8, gazeY: 0.5, brows: 0.15 } : { ...goal, open: 0.72, gazeY: -0.45, brows: 0.15 };
      } else if (this.hasPartner && this.holdingHands) {
        // Un vistazo de un segundo y medio cada 5 a 9 s.
        if (this.eyeTime > this.glanceAt + 1.5) this.glanceAt = this.eyeTime + 5 + Math.random() * 4;
        if (this.eyeTime > this.glanceAt) {
          const toward = this.partner.clone().sub(this.root.position);
          const left = new Vector3(1, 0, 0).applyQuaternion(this.root.quaternion);
          goal.gazeX = Math.max(-1, Math.min(1, (toward.dot(left) / Math.max(toward.length(), 0.01)) * 1.4));
          goal.brows = 0.25;
        }
      }
      // El beso: se cierran mientras se acercan.
      const closing = Math.min(1, Math.max(0, (this.kissWeight - 0.15) / 0.5));
      goal.open *= 1 - closing * closing * (3 - 2 * closing);
      if (this.smileLeft > 0 && closing === 0) goal = { ...goal, happy: 1 };
    }
    this.closed += (this.closedGoal - this.closed) * (1 - Math.exp(-4 * dt));
    if (this.closed > 0.001) goal = { ...goal, open: goal.open * (1 - this.closed) };
    const k = 1 - Math.exp(-6 * dt);
    const look = this.eyeLook;
    look.open += (goal.open - look.open) * k;
    look.gazeX += (goal.gazeX - look.gazeX) * k;
    look.gazeY += (goal.gazeY - look.gazeY) * k;
    look.brows += (goal.brows - look.brows) * k;
    look.happy = goal.happy;
    // Bailando, parpadean más despacio.
    const blink = look.happy > 0.5 || look.open < 0.3 ? 1 : this.blink(dancing ? this.eyeTime * 0.6 : this.eyeTime);
    this.eyes.set({ ...look, open: look.open * blink });
  }

  // Cuánto abre las rodillas al sentarse (grados): él más abierto (Jorge, 27 nov: «más masculina»).
  sitSpread = 0;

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

  private bodyPose: BodyPose = {};
  private bodyPoseGoal = 0;
  private bodyPoseWeight = 0;
  private bodyPoseRate = 5;
  private closedGoal = 0;
  private closed = 0;

  private correctionYaw = 0;
  private correction: { patch: RigCorrection; weight: number; yaw: number } | null = null;
  /** Editor-only capture. The game does not allocate these per-frame snapshots. */
  capturePoseBaseline = false;
  previewTime: number | null = null;
  poseBaseline: { rootPosition: Vector3; rootQuaternion: Quaternion; hip: Vector3; heading: number; bones: Partial<Record<EditableBone, { rotation: Quaternion; position: Vector3 }>> } | null = null;

  editableBone(name: EditableBone): Bone | null { return name === 'Hair' ? this.hair : this.bones[name]; }
  setPoseCorrection(patch: RigCorrection | undefined, weight = 1, yaw = 0) { this.correctionYaw = yaw; this.correction = patch && weight > 0 ? { patch, weight: Math.min(weight, 1), yaw } : null; }

  private applyCorrection() {
    if (!this.capturePoseBaseline && !this.correction) return;
    this.root.updateMatrixWorld(true);
    const baseline = this.capturePoseBaseline ? {
      rootPosition: this.root.position.clone(), rootQuaternion: this.root.quaternion.clone(), hip: this.boneWorld('Hips', new Vector3()), heading: this.correctionYaw,
      bones: Object.fromEntries((Object.keys(this.bones).concat(this.hair ? ['Hair'] : []) as EditableBone[]).map(name => {
        const bone = this.editableBone(name)!;
        return [name, { rotation: bone.quaternion.clone(), position: this.root.worldToLocal(bone.getWorldPosition(new Vector3())) }];
      })),
    } : null;
    if (baseline) this.poseBaseline = baseline;
    if (!this.correction) return;
    const { patch, weight: w, yaw } = this.correction;
    const effectorPositions: Partial<Record<Effector, Vector3>> = {};
    for (const name of Object.keys(patch.ik ?? {}) as Effector[]) effectorPositions[name] = this.root.worldToLocal(this.boneWorld(name, new Vector3()));
    if (patch.root) {
      const hip = this.boneWorld('Hips', new Vector3());
      const localHip = this.root.worldToLocal(hip.clone());
      if (patch.root.rotation) this.root.quaternion.multiply(new Quaternion().slerp(new Quaternion(...patch.root.rotation), w));
      this.root.position.copy(hip).sub(localHip.applyQuaternion(this.root.quaternion));
      if (patch.root.position) this.root.position.add(new Vector3(...patch.root.position).multiplyScalar(w).applyAxisAngle(up, yaw));
      this.root.updateMatrixWorld(true);
    }
    for (const name of Object.keys(patch.bones ?? {}) as EditableBone[]) {
      const bone = this.editableBone(name);
      if (bone) this.touch(bone).quaternion.multiply(new Quaternion().slerp(new Quaternion(...patch.bones![name]!), w));
    }
    this.root.updateMatrixWorld(true);
    for (const name of Object.keys(patch.ik ?? {}) as Effector[]) {
      const goal = patch.ik![name]!;
      const side = name.startsWith('Left') ? 'Left' : 'Right';
      const hand = name.endsWith('Hand');
      const upper = this.bones[`${side}${hand ? 'UpperArm' : 'UpperLeg'}`];
      const lower = this.bones[`${side}${hand ? 'LowerArm' : 'LowerLeg'}`];
      const target = effectorPositions[name]!.clone().add(new Vector3(...(goal.target ?? [0, 0, 0])).multiplyScalar(w));
      this.root.localToWorld(target);
      const pole = goal.pole ? this.root.localToWorld(new Vector3(...goal.pole)) : lower.getWorldPosition(new Vector3());
      this.touch(upper); this.touch(lower);
      solveTwoBoneIK(upper, lower, this.bones[name], target, pole, w * (goal.weight ?? 1));
    }
    this.root.updateMatrixWorld(true);
  }

  // La pose de una interacción (o null para volver a la animación). `rate`: qué tan rápido entra o sale.
  setBodyPose(pose: BodyPose | null, rate = 5) {
    if (pose) this.bodyPose = pose;
    this.bodyPoseGoal = pose ? 1 : 0;
    this.bodyPoseRate = rate;
  }

  // Ojos cerrados (0–1), por ejemplo abrazados o acostados.
  setEyesClosed(amount: number) {
    this.closedGoal = amount;
  }

  get posed() {
    return this.bodyPoseWeight;
  }

  private applyBodyPose(dt: number) {
    this.bodyPoseWeight += (this.bodyPoseGoal - this.bodyPoseWeight) * (1 - Math.exp(-this.bodyPoseRate * dt));
    const w = this.bodyPoseWeight;
    if (w < 0.001) return;
    const { bones, hips } = this.bodyPose;
    if (bones) {
      for (const name of Object.keys(bones) as HumanoidBoneName[]) {
        const [x, y, z] = bones[name]!;
        sitQuat.setFromEuler(sitEuler.set(x * DEG, y * DEG, z * DEG));
        this.touch(this.bones[name]).quaternion.slerp(sitQuat, w);
      }
    }
    if (hips) {
      const position = this.touch(this.bones.Hips).position;
      position.x += hips[0] * w;
      position.y += hips[1] * w;
      position.z += hips[2] * w;
    }
  }

  private applyKiss(dt: number) {
    // Sigue a `amount` casi al instante (solo suaviza los saltos, como al cambiar de momento en el editor).
    this.kissWeight += (this.kissGoal - this.kissWeight) * (1 - Math.exp(-12 * dt));
    const k = this.kissWeight;
    // El pelo no lo toca ninguna animación: se pone desde el reposo, y sin beso queda como cae.
    const hair = this.kissPose.hair;
    if (this.hair) {
      this.hair.quaternion.identity();
      // Bailando, como quedó para el baile; y en el beso, hacia la del beso.
      const dance = this.lastDanceHair;
      if (this.danceHairWeight > 0.001) this.hair.quaternion.slerp(sitQuat.setFromEuler(sitEuler.set(dance[0] * DEG, dance[1] * DEG, dance[2] * DEG)), this.danceHairWeight);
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
      this.touch(b[bone]).quaternion.slerp(sitQuat, k);
    }
  }

  /**
   * Lo que se pone encima de las animaciones (el vals, sentarse, el beso, los brazos) se pone sobre la pose que dejó la
   * animación en este cuadro, y antes del siguiente se la devuelve. Ojo: el mezclador de three.js solo vuelve a escribir
   * un hueso si su valor animado cambió desde el cuadro anterior (en el vals el pecho, la cabeza y los brazos son fijos;
   * al caminar, la cabeza también). Sin esto, lo puesto encima se quedaba pegado o se acumulaba: la espalda doblada en
   * el vals, los brazos torcidos según lo de antes, la cabeza inclinada del beso al volver a caminar.
   */
  private readonly clipPose = new Map<Object3D, { quaternion: Quaternion; position: Vector3; saved: boolean }>();

  // Antes de tocar un hueso: se anota cómo lo dejó la animación (una vez por cuadro).
  private touch(bone: Object3D) {
    let saved = this.clipPose.get(bone);
    if (!saved) {
      saved = { quaternion: new Quaternion(), position: new Vector3(), saved: false };
      this.clipPose.set(bone, saved);
    }
    if (saved.saved) return bone;
    saved.quaternion.copy(bone.quaternion);
    saved.position.copy(bone.position);
    saved.saved = true;
    return bone;
  }

  private restoreClipPose() {
    for (const [bone, saved] of this.clipPose) {
      if (!saved.saved) continue;
      bone.quaternion.copy(saved.quaternion);
      bone.position.copy(saved.position);
      saved.saved = false;
    }
  }

  // La variante del vals encima de la animación: sube en puntas de pie (la cadera sube y los pies se estiran, así no
  // se hunden en el piso), se inclina hacia donde va y ella arquea la espalda.
  private applyDanceBody({ lift, lean, arch }: DanceBody) {
    const w = this.danceWeight;
    const b = this.bones;
    this.touch(b.Hips).position.y += lift * w;
    const toes = Math.asin(Math.min(1, (lift * w) / (FOOT_LENGTH * this.height)));
    if (toes > 0.001) {
      for (const side of ['Left', 'Right'] as const) this.touch(b[`${side}Foot`]).quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(toes, 0, 0)));
    }
    this.touch(b.Spine).quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(0, 0, lean * w)));
    this.touch(b.Chest).quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(-arch * w, 0, 0)));
    this.touch(b.Head).quaternion.multiply(sitQuat.setFromEuler(sitEuler.set(-arch * 0.6 * w, 0, 0)));
  }

  // Bailando, adónde mira (ella, hacia arriba, a la cara de él): grados hacia arriba y de giro.
  private gazeWeight = 0;
  private danceHair: readonly number[] | undefined;
  private lastDanceHair: readonly number[] = [0, 0, 0];
  private danceHairWeight = 0;
  private gaze: Gaze = { up: 0, turn: 0 };
  private applyGaze(gaze: Gaze | undefined, dt: number) {
    if (gaze) this.gaze = gaze;
    this.gazeWeight += ((gaze ? 1 : 0) - this.gazeWeight) * (1 - Math.exp(-3 * dt));
    if (this.gazeWeight < 0.001) return;
    sitQuat.setFromEuler(sitEuler.set(-this.gaze.up * DEG, this.gaze.turn * DEG, 0));
    this.touch(this.bones.Head).quaternion.slerp(sitQuat, this.gazeWeight);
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
      this.touch(b[bone]).quaternion.slerp(sitQuat, weight);
    };
    for (const side of ['Left', 'Right'] as const) {
      // Las rodillas se abren `sitSpread` grados hacia afuera; las canillas vuelven un poco, para que los pies apoyen.
      const out = (side === 'Left' ? 1 : -1) * this.sitSpread;
      pose(`${side}UpperLeg`, -88, 0, out);
      pose(`${side}LowerLeg`, 92, 0, -out * 0.55);
      pose(`${side}Foot`, -4, 0, 0);
    }
    this.touch(b.Hips).position.y += (SIT_HIPS_Y - b.Hips.position.y) * w;
    const l = this.leanWeight;
    if (l < 0.001) return;
    // Rotar en Z positivo levanta el lado izquierdo: para inclinarse hacia la izquierda va negativo.
    // Se fija la rotación entera (no se suma a la de la animación): no todos los huesos los vuelve a poner
    // el mezclador en cada cuadro, y sumada se acumularía hasta dar vueltas.
    const tilt = -this.leanSide * l;
    this.touch(b.Spine).quaternion.setFromEuler(sitEuler.set(0, 0, tilt * LEAN.spine * DEG));
    this.touch(b.Chest).quaternion.setFromEuler(sitEuler.set(0, 0, tilt * LEAN.chest * DEG));
    this.touch(b.Head).quaternion.setFromEuler(sitEuler.set(4 * l * DEG, this.leanSide * l * LEAN.headTurn * DEG, tilt * LEAN.head * DEG));
  }

  applyArmIK(dt: number) {
    // Los brazos también se devuelven a la animación antes del cuadro siguiente (ver `clipPose`).
    for (const side of ['Left', 'Right'] as const) {
      this.touch(this.bones[`${side}UpperArm`]);
      this.touch(this.bones[`${side}LowerArm`]);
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
      if (arm.pole) pole.copy(arm.pole);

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
    this.applyCorrection();
  }

  /**
   * La mano tomada: la palma hacia la del otro y los dedos hacia arriba (o hacia abajo, al caminar: así el pulgar
   * queda hacia adelante y se toman de palma a palma con los brazos colgando). En reposo (pose T) los dedos de la mano
   * izquierda van por +X del esqueleto y los de la derecha por −X, con la palma hacia −Y y el pulgar hacia +Z.
   */
  private gripRotation(side: Side, arm: ArmState) {
    this.bones[`${side}Hand`].parent!.getWorldQuaternion(parentQuat);
    this.bones.Hips.parent!.getWorldQuaternion(armatureQuat);
    // Todo en la base del esqueleto.
    armatureQuat.invert();
    palm.copy(arm.grip).applyQuaternion(armatureQuat);
    if (arm.fingers) fingerUp.copy(arm.fingers).applyQuaternion(armatureQuat);
    else fingerUp.set(0, arm.fingersDown ? -1 : 1, 0).applyQuaternion(armatureQuat);
    fingerUp.addScaledVector(palm, -fingerUp.dot(palm)).normalize();
    axisX.copy(fingerUp).multiplyScalar(side === 'Left' ? 1 : -1);
    axisY.copy(palm).negate();
    axisZ.crossVectors(axisX, axisY);
    gripQuat.setFromRotationMatrix(basisMatrix.makeBasis(axisX, axisY, axisZ));
    armatureQuat.invert();
    gripQuat.premultiply(armatureQuat).premultiply(parentQuat.invert());
  }
}
