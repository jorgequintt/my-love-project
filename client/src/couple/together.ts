import { restSeatedHands, embraceSeatedShoulder } from './seatedArms';
import { SEAT_ENTRY_SECONDS, SEAT_SHOULDER } from '@shared/seating.ts';
import { sampleApproach } from '@shared/approach.ts';
import { authoredPoses, poseId, blendCorrection, samplePoseTimeline, type PairCorrection } from './poseLibrary';
import { DANCE_KISS, danceKissNear } from '@shared/danceEnding.ts';
import { HOLD_GAP, partnerPoses, type Figure } from '@shared/dance.ts';
import { danceBody, updateDanceArmGoals } from './danceArms';
import { bedEntry, bedExitMotion, blendBedPose, picnicEntry, PICNIC_ENTRY_SECONDS, BED_ENTRY_SECONDS } from './bedEntry';
import { PICNIC_SPREAD_S, spreadArms, spreadPose, spreadRoot } from './picnicSpread';
import { biteLift } from './picnicFood';
import { Matrix4, Quaternion, Vector3 } from 'three';
import type { Together, TogetherKind } from '@shared/together.ts';
import { obstaclesNear, type World } from '@shared/simulation.ts';
import { FACE_GAP, FIRE_SEAT_SIDE, LAP_AHEAD, PICNIC_LIE, PICNIC_MEAL, PICNIC_SIDE, isStandingTogether, arrangement } from '@shared/together.ts';
import { BED_VARIANT_SECONDS } from '@shared/bedMotion.ts';
import { BED, bedExit, FIRE_AT, FIRE_BENCH } from '@shared/world/cottage.ts';
import type { BodyPose, CharacterRig } from '../characters/CharacterRig';
import { dancePose } from './dancePose';

/**
 * Las poses de las interacciones (docs/juntos.md, JU-10 a JU-16). El servidor dice cuál y desde cuándo; aquí se pone a
 * cada uno en su lugar (la raíz: dónde y cómo está acostado o en brazos), la pose del cuerpo, los ojos y adónde van las
 * manos (sobre el cuerpo del otro). Se entra y se sale de a poco desde donde estaba cada uno.
 *
 * Los números son *borrador*: se ajustan mirando el taller (?modelos=juntos) desde varios ángulos (JU-14).
 */
type Rigs = readonly [CharacterRig, CharacterRig];
type Root = { pos: Vector3; quat: Quaternion };
type Frame = {
  roots: [Root, Root];
  poses: [BodyPose | null, BodyPose | null];
  closed: [number, number];
  kiss: number;
  dance?: Figure;
  // Sentados (la fogata) y hacia dónde se recuesta cada uno (+1 su izquierda).
  sit?: [boolean, boolean];
  lean?: [number, number];
  // Las manos: se llama después de animar a los dos (para apoyarlas donde quedó el cuerpo del otro).
  arms: (rigs: Rigs, weight?: number) => void;
};

// Cuánto tarda en acomodarse al empezar y al terminar (s).
// De picnic, cuánto tardan en acostarse en la manta (s): más despacio que la secuencia de bedEntry (Jorge, 27 nov).
const PICNIC_LIE_SLOW = 1.6;
export const PICNIC_LIE_S = PICNIC_ENTRY_SECONDS * PICNIC_LIE_SLOW;
// Después de extender la manta se sientan (s); y pasar de sentados a acostados (o al revés), despacio (s).
export const PICNIC_SIT_S = 1.9;
const PICNIC_VARIANT_S = 2.2;
export const ENTER_S: Record<TogetherKind, number> = { manos: 0.9, beso: 0.9, abrazo: 0.8, picnic: PICNIC_SPREAD_S + PICNIC_SIT_S, cargar: 0.7, tumbar: 0.45, cama: BED_ENTRY_SECONDS, fogata: 1.25, farolitos: 0.8, regazo: 1.1, sentados: SEAT_ENTRY_SECONDS };
const EXIT_S = 1.6;
// Al bajarla: cae rápido y de pie (s).
const DROP_S = 0.45;

const UP = new Vector3(0, 1, 0);
// El sentido de `grip` en setArmGoal: hacia dónde mira la palma (se prueba en el taller).
export const PALM = { sign: -1 };
const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};
const yawQuat = (yaw: number, out = new Quaternion()) => out.setFromAxisAngle(UP, yaw);
const newRoot = (): Root => ({ pos: new Vector3(), quat: new Quaternion() });

const scratch = { a: new Vector3(), b: new Vector3(), c: new Vector3(), d: new Vector3(), f: new Vector3(), l: new Vector3(), q: new Quaternion(), m: new Matrix4() };

/** Lo que dura la interacción, en el teléfono: entra, se sostiene, y al terminar vuelve a la animación de siempre. */
export class TogetherAnimator {
  private active: Together | null = null;
  private approaching = false;
  private contacts: [ReturnType<CharacterRig['captureArmContacts']>, ReturnType<CharacterRig['captureArmContacts']>] | null = null;
  private contactBlend = 1;
  private readonly lastArmRoots = [new Matrix4(), new Matrix4()];
  private contactChain = false;
  private readonly from: [Root, Root] = [newRoot(), newRoot()];
  private readonly last: [Root, Root] = [newRoot(), newRoot()];
  private exiting = -1;
  private frame: Frame | null = null;
  // Cuándo (s desde el inicio) cambiaron de posición por última vez.
  private variantAt = 0;
  private resting = false;
  private ground = 0;
  private outroCorrection: PairCorrection | undefined;
  private outroYaw = 0;
  private outroKind: TogetherKind | null = null;
  // Segundos desde que empezó la de ahora (para las manos).
  private activeTime = 0;
  private previousCorrection: PairCorrection | undefined;
  private previousPoses: Frame['poses'] | null = null;
  private picnicOutro: { roots: [Root, Root]; poses: Frame['poses']; ground: number; frame: Frame; meal?: boolean } | null = null;
  private tackleOutro: { roots: [Root, Root]; poses: Frame['poses']; ground: number; frame: Frame } | null = null;
  private bedOutro: { at: number; roots: [Root, Root]; poses: Frame['poses']; ground: number } | null = null;
  private bedSupport: (ReturnType<typeof bedEntry> | ReturnType<typeof picnicEntry> | null)[] = [null, null];

  get busy() {
    return this.approaching || this.active !== null || this.exiting >= 0;
  }

  /**
   * Antes de animar: pone las raíces y las poses. `t`: segundos desde que empezó (según el servidor; negativo antes).
   * `ground`: la altura del piso en el ancla. Con `together` null, termina de soltarlos si venía de una.
   */
  apply(rigs: Rigs, together: Together | null, t: number, ground: number, dt: number) {
    this.approaching = !!together?.approach && t < 0;
    if (this.approaching && together?.approach) {
      this.active = null; this.exiting = -1; this.contacts = null;
      this.picnicOutro = null; this.tackleOutro = null; this.bedOutro = null; this.bedSupport = [null, null];
      this.frame = null; this.resting = true;
      rigs.forEach((rig, i) => {
        const sample = sampleApproach(together.approach!, i as 0 | 1, t + together.approach!.duration);
        // The simulation already chose ground height at this point along the route.
        rig.root.position.x = sample.pos.x; rig.root.position.z = sample.pos.z; rig.root.rotation.set(0, sample.yaw, 0);
        rig.setBodyPose(null, 16); rig.setSitting(false); rig.setLean(0); rig.setEyesClosed(0); rig.setKiss(0, i === 0 ? dancePose.kiss.el : dancePose.kiss.ella);
        rig.animate({ mode: 'walk', speed: sample.speed }, dt);
        this.last[i].pos.copy(rig.root.position); this.last[i].quat.copy(rig.root.quaternion);
      });
      return;
    }
    if (together && this.active && together.kind === this.active.kind && together.startedAt === this.active.startedAt && together.variant !== this.active.variant) {
      // Cambian de posición (la cama): desde la de antes, de a poco.
      for (const i of [0, 1]) {
        this.from[i].pos.copy(this.last[i].pos);
        this.from[i].quat.copy(this.last[i].quat);
      }
      this.contacts = rigs.map((rig, i) => rig.captureArmContacts(this.lastArmRoots[1 - i])) as NonNullable<typeof this.contacts>;
      this.previousCorrection = structuredClone(authoredPoses.poses[poseId(this.active)]);
      this.previousPoses = this.frame?.poses ?? null;
      this.variantAt = t;
    }
    if (together && (!this.active || together.kind !== this.active.kind || together.startedAt !== this.active.startedAt)) {
      this.contactChain = !!this.active && (isStandingTogether(this.active.kind) && isStandingTogether(together.kind) || ['sentados', 'fogata', 'regazo'].includes(this.active.kind) && ['sentados', 'regazo'].includes(together.kind));
      const oldPoses = this.contactChain ? this.frame?.poses ?? null : null;
      const oldCorrection = this.contactChain && this.active ? structuredClone(authoredPoses.poses[poseId(this.active)]) : undefined;
      this.contacts = this.contactChain ? rigs.map((rig, i) => rig.captureArmContacts(this.lastArmRoots[1 - i])) as NonNullable<typeof this.contacts> : null;
      this.variantAt = 0;
      // Empieza: desde donde está cada uno.
      rigs.forEach((rig, i) => {
        this.from[i].pos.copy(this.resting || this.contactChain ? this.last[i].pos : rig.root.position);
        this.from[i].quat.copy(this.resting || this.contactChain ? this.last[i].quat : rig.root.quaternion);
      });
      this.previousPoses = oldPoses;
      this.previousCorrection = oldCorrection;
      this.picnicOutro = null;
      this.tackleOutro = null;
      this.active = { ...together };
      this.exiting = -1;
    }
    if (together?.kind === 'cama' && together.gettingUpAt !== undefined) {
      this.applyBedExit(rigs, together, t, ground, dt);
      return;
    }
    if (!together && this.active?.gettingUpAt !== undefined) {
      // The server releases movement only after the supported exit has finished.
      this.active = null;
      this.bedOutro = null;
      this.bedSupport = [null, null];
      this.frame = null;
      this.exiting = -1;
      rigs.forEach(rig => { rig.setBodyPose(null, 14); rig.setEyesClosed(0); });
    }
    if (together) { this.active = { ...together }; this.ground = ground; this.activeTime = t; }
    if (!together && this.active) {
      this.outroCorrection = samplePoseTimeline(authoredPoses, poseId(this.active), this.activeTime) ?? authoredPoses.poses[poseId(this.active)]; this.outroYaw = this.active.yaw; this.outroKind = this.active.kind;
      if (this.active.kind === 'tumbar' && this.frame) {
        this.tackleOutro = { roots: this.last.map(root => ({ pos: root.pos.clone(), quat: root.quat.clone() })) as [Root, Root], poses: this.frame.poses, ground: this.ground, frame: this.frame };
      }
      if (this.active.kind === 'picnic' && this.frame && this.bedSupport.every(entry => entry === null)) {
        this.picnicOutro = { roots: this.last.map(root => ({ pos: root.pos.clone(), quat: root.quat.clone() })) as [Root, Root], poses: this.frame.poses, ground: this.ground, frame: this.frame, meal: this.active.variant !== PICNIC_LIE };
      }
      this.active = null;
      this.exiting = 0;
      rigs.forEach((rig, i) => {
        rig.setBodyPose(null, this.outroKind === 'cargar' ? 16 : 3.5);
        rig.setEyesClosed(0);
        rig.setKiss(0, i === 0 ? dancePose.kiss.el : dancePose.kiss.ella);
      });
    }
    if (this.exiting >= 0) {
      // Se sueltan: de la última pose a donde los pone la simulación (ya puesto en las raíces).
      this.exiting += dt;
      if (this.tackleOutro) {
        this.applyTackleOutro(rigs, dt);
        return;
      }
      if (this.picnicOutro?.meal) {
        this.applyMealOutro(rigs, dt);
        return;
      }
      if (this.picnicOutro) {
        const outro = this.picnicOutro;
        rigs.forEach((rig, i) => {
          const entry = picnicEntry({ time: Math.max(0, 1 - this.exiting / 2.1) * PICNIC_ENTRY_SECONDS, from: { pos: rig.root.position, quat: rig.root.quaternion }, goal: outro.roots[i], pose: outro.poses[i], hipHeight: rig.hipHeight, surface: outro.ground + .015 });
          rig.root.position.copy(entry.root.pos); rig.root.quaternion.copy(entry.root.quat);
          rig.setBodyPose(entry.pose, 18); rig.animate({ mode: 'walk', speed: 0 }, dt);
          rig.supportOnSurface(outro.ground + .015, entry.support);
          this.last[i].pos.copy(rig.root.position);
          this.last[i].quat.copy(rig.root.quaternion);
          this.bedSupport[i] = entry;
          rig.setPoseCorrection(this.outroCorrection?.[i], entry.cuddle, this.outroYaw);
        });
        this.frame = outro.frame;
        if (this.exiting >= 2.1) { this.exiting = -1; this.picnicOutro = null; this.frame = null; this.bedSupport = [null, null]; rigs.forEach(rig => rig.setBodyPose(null, 18)); }
        return;
      }
      const drop = this.outroKind === 'cargar';
      const exitS = drop ? DROP_S : EXIT_S;
      const k = smooth(this.exiting / exitS);
      rigs.forEach((rig, i) => {
        if (drop && i === 1) {
          // Ella cae de pie donde la bajó: se endereza enseguida y baja como cae una (más rápido al final).
          const fall = Math.min(this.exiting / DROP_S, 1);
          const y = rig.root.position.y;
          rig.root.position.lerpVectors(this.last[i].pos, rig.root.position, k);
          rig.root.position.y = this.last[i].pos.y + (y - this.last[i].pos.y) * fall * fall;
          rig.root.quaternion.slerpQuaternions(this.last[i].quat, rig.root.quaternion, smooth(this.exiting / (DROP_S * 0.6)));
        } else if (!drop) {
          // (Él, al bajarla, ya iba con su raíz de siempre: sigue caminando sin tirón.)
          rig.root.position.lerpVectors(this.last[i].pos, rig.root.position, k);
          rig.root.quaternion.slerpQuaternions(this.last[i].quat, rig.root.quaternion, k);
        }
        rig.setPoseCorrection(this.outroCorrection?.[i], 1 - k, this.outroYaw);
      });
      if (this.exiting >= exitS) this.exiting = -1;
      this.frame = null;
      return;
    }
    const active = this.active;
    if (!active) {
      rigs.forEach((rig, i) => {
        this.last[i].pos.copy(rig.root.position);
        this.last[i].quat.copy(rig.root.quaternion);
      });
      rigs[0].setKiss(0, dancePose.kiss.el);
      rigs[1].setKiss(0, dancePose.kiss.ella);
      this.resting = true;
      return;
    }
    // Cargándola, él camina: su raíz es la de la simulación.
    const frame = framesFor(active, rigs, Math.max(t, 0), ground);
    this.frame = frame;
    const enter = smooth((t - this.variantAt) / (this.previousPoses ? (this.contactChain ? .7 : active.kind === 'picnic' ? PICNIC_VARIANT_S : BED_VARIANT_SECONDS) : ENTER_S[active.kind]));
    this.contactBlend = enter;
    if (this.previousPoses && enter < 1) {
      frame.poses = frame.poses.map((pose, i) => blendPose(this.previousPoses![i], pose, enter)) as Frame['poses'];
    }
    const timedCorrection = samplePoseTimeline(authoredPoses, poseId(active), t);
    rigs.forEach((rig, i) => {
      const goal = frame.roots[i];
      rig.root.position.lerpVectors(this.from[i].pos, goal.pos, enter);
      rig.root.quaternion.slerpQuaternions(this.from[i].quat, goal.quat, enter);
      if (this.previousPoses) {
        const hips = new Vector3(0, rig.hipHeight, 0);
        const fromHip = hips.clone().applyQuaternion(this.from[i].quat).add(this.from[i].pos);
        const toHip = hips.clone().applyQuaternion(goal.quat).add(goal.pos);
        rig.root.position.copy(fromHip).lerp(toHip, enter).sub(hips.applyQuaternion(rig.root.quaternion));
      }
      let walking = 0;
      if (active.approach && (active.kind === 'fogata' || active.kind === 'sentados') && t < ENTER_S[active.kind]) {
        const move = smooth(t / .5), sitAt = .45;
        const seated = smooth((t - sitAt) / .6);
        rig.root.position.lerpVectors(this.from[i].pos, goal.pos, move);
        rig.root.position.y = this.from[i].pos.y + (goal.pos.y - this.from[i].pos.y) * seated;
        rig.root.quaternion.slerpQuaternions(this.from[i].quat, goal.quat, move);
        frame.sit = frame.sit ?? [false, false]; frame.sit[i] = t > sitAt;
        if (frame.lean) frame.lean[i] *= seated;
        frame.poses[i] = blendPose(null, frame.poses[i], seated);
        walking = t < .5 ? 1 : 0;
      }
      if (active.kind === 'cama' && !this.previousPoses && t < BED_ENTRY_SECONDS) {
        const entry = bedEntry({ time: t, anchor: active, ground, seat: i, from: this.from[i], goal, pose: frame.poses[i], hipHeight: rig.hipHeight });
        rig.root.position.copy(entry.root.pos);
        rig.root.quaternion.copy(entry.root.quat);
        frame.poses[i] = entry.pose;
        frame.closed[i] *= entry.cuddle;
        walking = entry.walkSpeed;
        this.bedSupport[i] = entry;
      } else if (active.kind === 'picnic' && t < PICNIC_SPREAD_S) {
        // Primero extienden la manta juntos (picnicSpread.ts): caminan a su lado y la sostienen.
        const stand = spreadRoot(active, i, ground);
        const arrive = smooth(t / 0.6);
        rig.root.position.lerpVectors(this.from[i].pos, stand.pos, arrive);
        rig.root.quaternion.slerpQuaternions(this.from[i].quat, stand.quat, arrive);
        frame.poses[i] = spreadPose(t);
        frame.closed[i] = 0;
        walking = t < 0.6 ? 1.2 : 0;
        this.bedSupport[i] = null;
      } else if (active.kind === 'picnic' && active.variant !== PICNIC_LIE && t < PICNIC_SPREAD_S + PICNIC_SIT_S) {
        // Se sientan en la manta: caminan a su lugar mirando hacia los pies de la manta y bajan.
        const u = t - PICNIC_SPREAD_S;
        const stand = spreadRoot(active, i, ground);
        const seat = mealSeat(active, i, ground, rig.hipHeight);
        const walk = smooth(u / 0.7);
        rig.root.position.lerpVectors(stand.pos, seat.root.pos, walk);
        rig.root.quaternion.slerpQuaternions(stand.quat, seat.root.quat, walk);
        frame.poses[i] = blendBedPose(null, frame.poses[i], smooth((u - 0.55) / 1.25));
        walking = u < 0.7 ? 1.1 : 0;
        this.bedSupport[i] = null;
      } else if (active.kind === 'picnic' && active.variant === PICNIC_LIE && t < PICNIC_SPREAD_S + PICNIC_LIE_S) {
        // (Si empezara ya acostado, como en el estudio de poses: la secuencia de siempre, hasta acostarse.)
        const entry = picnicEntry({ time: (t - PICNIC_SPREAD_S) / PICNIC_LIE_SLOW, from: spreadRoot(active, i, ground), goal, pose: frame.poses[i], hipHeight: rig.hipHeight, surface: ground + .015 });
        walking = t - PICNIC_SPREAD_S < 0.5 ? 1.2 : 0;
        rig.root.position.copy(entry.root.pos);
        rig.root.quaternion.copy(entry.root.quat);
        frame.poses[i] = entry.pose;
        frame.closed[i] *= entry.cuddle;
        this.bedSupport[i] = entry;
      } else this.bedSupport[i] = null;
      rig.setBodyPose(frame.poses[i], ['cama', 'picnic'].includes(active.kind) ? 18 : 4);
      rig.setEyesClosed(frame.closed[i]);
      rig.setSitting(frame.sit?.[i] ?? false);
      rig.setLean(frame.lean?.[i] ?? 0);
      if (frame.dance) {
        rig.setKiss(frame.kiss, i === 0 ? dancePose.kiss.el : dancePose.kiss.ella);
        rig.animate({ mode: 'dance', barU: 0, pulse: 0, stepping: false, stepIndex: 0, rest: 1, body: danceBody(frame.dance, i) }, dt);
      } else if (active.kind === 'sentados' || active.kind === 'regazo' || active.approach && active.kind === 'fogata') {
        rig.animate({ mode: 'walk', speed: walking }, dt);
      } else if (active.kind === 'cama' || active.kind === 'picnic') {
        rig.animate({ mode: 'walk', speed: walking }, dt);
        // Sentados en la manta, la altura de la cadera la da la pose (con los pies o la falda apoyándose, la cola quedaba
        // en el aire: Jorge, 27 nov).
        const seated = active.kind === 'picnic' && active.variant !== PICNIC_LIE && t > PICNIC_SPREAD_S + PICNIC_SIT_S * 0.5;
        rig.supportOnSurface(ground + (active.kind === 'cama' ? BED.mattress + .08 : .015), seated ? 0 : this.bedSupport[i]?.support ?? 1);
      }
      this.last[i].pos.copy(rig.root.position);
      this.last[i].quat.copy(rig.root.quaternion);
      const patch = authoredPoses.poses[poseId(active)]?.[i];
      const blended = this.previousPoses && enter < 1 ? blendCorrection(this.previousCorrection?.[i], patch, enter) : patch;
      const weight = this.bedSupport[i]?.cuddle ?? (active.kind === 'beso' ? frame.kiss : this.previousPoses ? 1 : enter);
      const yaw = active.kind === 'cargar' ? Math.atan2(rigs[0].root.matrixWorld.elements[8], rigs[0].root.matrixWorld.elements[10]) : active.yaw;
      rig.setPoseCorrection(timedCorrection?.[i] ?? blended, timedCorrection ? 1 : weight, yaw);
    });
    rigs[0].setKiss(frame.kiss, dancePose.kiss.el);
    rigs[1].setKiss(frame.kiss, dancePose.kiss.ella);
  }

  /**
   * Levantarse después de que ella lo tumba: ella se incorpora de encima de él (doblando las rodillas) y queda de pie a
   * su lado; un momento después él se sienta en el pasto y se para (el picnic al revés). Hasta donde los dejó la
   * simulación (shared/together.ts, `tackleExit`).
   */
  private applyTackleOutro(rigs: Rigs, dt: number) {
    const outro = this.tackleOutro!;
    const e = this.exiting;
    // Él.
    const him = rigs[0];
    const u0 = Math.min(Math.max(e - TACKLE_EXIT.himDelay, 0) / TACKLE_EXIT.him, 1);
    const entry = picnicEntry({ time: (1 - u0) * PICNIC_ENTRY_SECONDS, from: { pos: him.root.position, quat: him.root.quaternion }, goal: outro.roots[0], pose: outro.poses[0], hipHeight: him.hipHeight, surface: outro.ground + .015 });
    him.root.position.copy(entry.root.pos);
    him.root.quaternion.copy(entry.root.quat);
    him.setBodyPose(entry.pose, 18);
    him.animate({ mode: 'walk', speed: 0 }, dt);
    him.supportOnSurface(outro.ground + .015, entry.support);
    him.setPoseCorrection(this.outroCorrection?.[0], entry.cuddle, this.outroYaw);
    this.bedSupport[0] = entry;
    this.bedSupport[1] = null;
    // Ella: de la cadera acostada a la de pie, con un arco hacia arriba, enderezándose y con las rodillas dobladas al medio.
    const her = rigs[1];
    const u1 = smooth(Math.min(e / TACKLE_EXIT.her, 1));
    const hip = new Vector3(0, her.hipHeight, 0);
    const lyingHip = hip.clone().applyQuaternion(outro.roots[1].quat).add(outro.roots[1].pos);
    const standingHip = hip.clone().add(her.root.position);
    const quat = outro.roots[1].quat.clone().slerp(her.root.quaternion, u1);
    const at = lyingHip.lerp(standingHip, u1).addScaledVector(UP, Math.sin(Math.PI * u1) * 0.12);
    her.root.quaternion.copy(quat);
    her.root.position.copy(at).sub(hip.applyQuaternion(quat));
    const k = Math.sin(Math.PI * u1);
    her.setBodyPose(u1 < 1 ? { bones: { Spine: [14 * k, 0, 0], LeftUpperLeg: [-55 * k, 0, 0], RightUpperLeg: [-35 * k, 0, 0], LeftLowerLeg: [75 * k, 0, 0], RightLowerLeg: [55 * k, 0, 0] } } : null, 20);
    her.setEyesClosed(0);
    her.setPoseCorrection(this.outroCorrection?.[1], 1 - u1, this.outroYaw);
    rigs.forEach((rig, i) => {
      this.last[i].pos.copy(rig.root.position);
      this.last[i].quat.copy(rig.root.quaternion);
    });
    this.frame = outro.frame;
    if (e >= TACKLE_EXIT.himDelay + TACKLE_EXIT.him) {
      this.exiting = -1;
      this.tackleOutro = null;
      this.frame = null;
      this.bedSupport = [null, null];
      rigs.forEach(rig => rig.setBodyPose(null, 18));
    }
  }

  /** Levantarse de comer sentados en la manta: recogen las piernas, se paran y van a donde los deja la simulación. */
  private applyMealOutro(rigs: Rigs, dt: number) {
    const outro = this.picnicOutro!;
    const u = this.exiting / MEAL_STAND_S;
    const rise = smooth(u / 0.75);
    const move = smooth((u - 0.25) / 0.75);
    rigs.forEach((rig, i) => {
      rig.root.position.lerpVectors(outro.roots[i].pos, rig.root.position, move);
      rig.root.quaternion.slerpQuaternions(outro.roots[i].quat, rig.root.quaternion, move);
      rig.setBodyPose(blendBedPose(outro.poses[i], null, rise), 30);
      rig.animate({ mode: 'walk', speed: move > 0 && move < 1 ? 0.8 : 0 }, dt);
      rig.supportOnSurface(outro.ground + .015, 1);
      rig.setPoseCorrection(this.outroCorrection?.[i], 1 - rise, this.outroYaw);
      this.last[i].pos.copy(rig.root.position);
      this.last[i].quat.copy(rig.root.quaternion);
    });
    this.frame = null;
    this.bedSupport = [null, null];
    if (u >= 1) {
      this.exiting = -1;
      this.picnicOutro = null;
      rigs.forEach((rig) => rig.setBodyPose(null, 18));
    }
  }

  private applyBedExit(rigs: Rigs, together: Together, t: number, ground: number, dt: number) {
    const final = framesFor(together, rigs, Math.max(t, 0), ground);
    if (!this.bedOutro || this.bedOutro.at !== together.gettingUpAt) {
      const previous = this.frame;
      this.bedOutro = {
        at: together.gettingUpAt!, ground,
        roots: [0, 1].map(i => ({ pos: (previous ? this.last[i].pos : final.roots[i].pos).clone(), quat: (previous ? this.last[i].quat : final.roots[i].quat).clone() })) as [Root, Root],
        poses: previous?.poses ?? final.poses,
      };
    }
    this.active = { ...together };
    const outro = this.bedOutro;
    const elapsed = t - (outro.at - together.startedAt) / 1000;
    const bed = { id: 'bed-exit', x: together.x, z: together.z, r: together.yaw, s: 1, v: 0 };
    rigs.forEach((rig, i) => {
      const exit = bedExit(bed, i as 0 | 1);
      const standing: Root = { pos: new Vector3(exit.x, outro.ground, exit.z), quat: yawQuat(together.yaw + (i === 0 ? -1 : 1) * Math.PI / 2) };
      const entry = bedExitMotion({ time: elapsed, anchor: together, ground: outro.ground, seat: i, from: outro.roots[i], pose: outro.poses[i], standing, hipHeight: rig.hipHeight });
      rig.root.position.copy(entry.root.pos);
      rig.root.quaternion.copy(entry.root.quat);
      rig.setSitting(false);
      rig.setLean(0);
      rig.setBodyPose(entry.pose, 14);
      rig.setEyesClosed(entry.cuddle * final.closed[i]);
      rig.animate({ mode: 'walk', speed: entry.walkSpeed }, dt);
      rig.supportOnSurface(outro.ground + BED.mattress + .08, entry.support);
      this.last[i].pos.copy(entry.root.pos);
      this.last[i].quat.copy(entry.root.quat);
      this.bedSupport[i] = entry;
      final.poses[i] = entry.pose;
      rig.setPoseCorrection(authoredPoses.poses[poseId(together)]?.[i], entry.cuddle, together.yaw);
    });
    this.frame = final;
  }

  /** Después de animar a los dos: las manos sobre el otro. Devuelve si las manos son de la interacción. */
  arms(rigs: Rigs) {
    if (this.approaching) { rigs.forEach(rig => { rig.setArmGoal('Left', null, 0); rig.setArmGoal('Right', null, 0); }); return true; }
    fireSticks.active = false;
    lanternHands.active = false;
    picnicHands.active = false;
    if (this.active?.kind === 'picnic' && this.frame && this.activeTime < PICNIC_SPREAD_S) {
      spreadArms(rigs, this.active, this.activeTime, this.ground);
      // Las manos a la manta cuando ya llegaron a su lado.
      rigs.forEach((rig) => rig.scaleArmGoals(smooth((this.activeTime - 0.4) / 0.35)));
      return true;
    }
    if (!this.frame) {
      if (this.exiting >= 0) rigs.forEach((rig) => (['Left', 'Right'] as const).forEach((side) => rig.setArmGoal(side, null, 0)));
      return this.exiting >= 0;
    }
    if ((['cama', 'picnic'].includes(this.active?.kind ?? '') || this.picnicOutro || this.tackleOutro) && this.bedSupport.some(Boolean)) {
      rigs.forEach((rig, i) => {
        const entry = this.bedSupport[i];
        for (const [j, side] of (['Left', 'Right'] as const).entries()) {
          restingHand(rig, side, entry?.hands[j] ?? new Vector3(), entry?.handWeight ?? 0);
        }
      });
      // Cuddle hand targets begin only after both bodies are lying on the mattress.
      const cuddle = Math.min(...this.bedSupport.map(entry => entry?.cuddle ?? 0));
      if (cuddle > 0) this.frame.arms(rigs, cuddle);
    } else {
      this.frame.arms(rigs);
      // Primero se acomodan los cuerpos y después van las manos (Jorge, 27 nov: «las manos se colocan primero y luego se
      // desplazan los personajes»): de la mitad de la entrada al final. (Cambiando de posición en la cama, no.)
      if (this.active && this.variantAt === 0 && !this.contacts) {
        const enter = ENTER_S[this.active.kind];
        rigs.forEach((rig) => rig.scaleArmGoals(smooth((this.activeTime - enter * 0.5) / (enter * 0.5))));
      } else if (this.active?.kind === 'picnic') {
        // Sentándose a comer: las manos cuando ya están sentados.
        rigs.forEach((rig) => rig.scaleArmGoals(smooth((this.activeTime - this.variantAt - PICNIC_VARIANT_S * 0.7) / 0.4)));
      }
    }
    if (this.contacts && this.contactBlend < 1) rigs.forEach((rig, i) => rig.blendArmContacts(this.contacts![i], rigs[1 - i].root, this.contactBlend));
    rigs.forEach((rig, i) => { rig.root.updateWorldMatrix(true, false); this.lastArmRoots[i].copy(rig.root.matrixWorld); });
    return true;
  }
}

const blendPose = blendBedPose;

function framesFor(t: Together, rigs: Rigs, time: number, ground: number): Frame {
  switch (t.kind) {
    case 'abrazo':
      return hug(t, rigs, time, ground);
    case 'manos':
      return danceEndingFrame(t, ground, 0);
    case 'beso':
      return kiss(t, rigs, time, ground);
    case 'picnic':
      return picnic(t, rigs, time, ground);
    case 'cargar':
      return carry(rigs, time);
    case 'tumbar':
      return tackle(t, rigs, time, ground);
    case 'cama':
      return inBed(t, rigs, time, ground);
    case 'fogata':
      return byTheFire(t, ground);
    case 'farolitos':
      return withLanterns(t, ground);
    case 'sentados':
      return sittingTogether(t, ground);
    case 'regazo':
      return onTheLap(t, ground);
    default:
      return hug(t, rigs, time, ground);
  }
}

// --- De pie, de frente ---------------------------------------------------------------------------------------------

function facing(t: Together, gap: number, side: number, ground: number, sway = 0): [Root, Root] {
  const f = scratch.f.set(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = scratch.l.set(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const el = newRoot();
  const ella = newRoot();
  el.pos.set(t.x, ground, t.z).addScaledVector(f, -gap / 2);
  ella.pos.set(t.x, ground, t.z).addScaledVector(f, gap / 2).addScaledVector(l, side);
  // Mecerse juntos: los dos giran un poco alrededor del medio.
  const center = scratch.a.set(t.x, ground, t.z);
  for (const root of [el, ella]) root.pos.sub(center).applyAxisAngle(UP, sway).add(center);
  yawQuat(t.yaw + sway, el.quat);
  yawQuat(t.yaw + Math.PI + sway, ella.quat);
  return [el, ella];
}

// JU-11: abrazo de frente; él por la espalda de ella (una mano alta, otra baja), ella por la espalda de él, las caras
// de lado sobre el hombro, y se mecen despacio.
export const HUG = {
  gap: FACE_GAP.abrazo ?? 0.28,
  sway: 0.05,
  swayRate: 0.9,
  el: { Spine: [6, 0, 0], Chest: [5, 0, 0], Neck: [6, 0, 0], Head: [10, -28, 6] } as Record<string, [number, number, number]>,
  ella: { Spine: [2, 0, 0], Chest: [4, 0, 0], Neck: [-4, 0, 0], Head: [-6, 32, -10] } as Record<string, [number, number, number]>,
  // Manos de él en la espalda de ella: [arriba (en alturas de ella), afuera, atrás] (m).
  elHands: { high: [0.68, 0.06, 0.1], low: [0.55, 0.08, 0.1] },
  // Codos: [arriba, adelante, afuera] (alturas de cuerpo, desde el hombro).
  elBend: [-0.35, 0, 0.2],
  ellaBend: [-0.35, 0, 0.2],
  // Manos de ella en la espalda de él.
  ellaHands: { high: [0.72, 0.08, 0.12], low: [0.62, 0.1, 0.12] },
};

function hug(t: Together, _rigs: Rigs, time: number, ground: number): Frame {
  const sway = Math.sin(time * HUG.swayRate * Math.PI) * HUG.sway;
  return {
    roots: facing(t, HUG.gap, 0, ground, sway),
    poses: [{ bones: HUG.el }, { bones: HUG.ella }],
    closed: [0.75, 0.9],
    kiss: 0,
    arms: (r) => {
      aroundBack(r[0], r[1], HUG.elHands.high, HUG.elHands.low, HUG.elBend);
      aroundBack(r[1], r[0], HUG.ellaHands.high, HUG.ellaHands.low, HUG.ellaBend);
    },
  };
}

// Las dos manos de `who` en la espalda de `other`: una más alta (su izquierda) y otra más baja.
function aroundBack(who: CharacterRig, other: CharacterRig, high: readonly number[], low: readonly number[], bend: readonly number[]) {
  const f = scratch.f;
  const l = scratch.l;
  other.basis(f, l);
  const base = scratch.d.copy(other.root.position);
  const h = other.height;
  for (const [side, at, sign] of [
    ['Left', high, 1],
    ['Right', low, -1],
  ] as const) {
    // La mano izquierda de `who` cae del lado derecho de `other` (están de frente).
    const target = scratch.a
      .copy(base)
      .addScaledVector(UP, at[0] * h)
      .addScaledVector(l, -sign * at[1])
      .addScaledVector(f, -at[2]);
    // La palma, contra la espalda del otro.
    // Los dedos, de lado, hacia la columna del otro.
    who.setArmGoal(side, target, 1, 'embrace', scratch.c.copy(f).multiplyScalar(PALM.sign), { curl: 22, bend, fingers: scratch.b.copy(l).multiplyScalar(sign).addScaledVector(UP, 0.3) });
  }
}

// JU-10: el beso (el del final del baile): se acercan, ella en puntitas, las manos de él en su cintura y las de ella en
// su pecho; cierran los ojos.
export const KISS = DANCE_KISS;

function kiss(t: Together, _rigs: Rigs, time: number, ground: number): Frame {
  return danceEndingFrame(t, ground, danceKissNear(time));
}

// The actual ending of the dance: the same formation, gaze, kiss pose, and two-hand IK.
function danceEndingFrame(t: Together, ground: number, near: number): Frame {
  const figure: Figure = { formation: { center: { x: t.x, z: t.z }, heading: t.yaw }, gap: HOLD_GAP, spin: 0, turn: 0, lift: 0, tilt: 0, arch: 0 };
  const gap = HOLD_GAP + (dancePose.kiss.gap - HOLD_GAP) * near;
  const poses = partnerPoses(figure.formation, gap);
  poses[1].pos.x += Math.cos(t.yaw) * dancePose.kiss.side * near;
  poses[1].pos.z -= Math.sin(t.yaw) * dancePose.kiss.side * near;
  return {
    roots: poses.map(pose => ({ pos: new Vector3(pose.pos.x, ground, pose.pos.z), quat: yawQuat(pose.yaw) })) as [Root, Root],
    poses: [null, null], closed: [0, 0], kiss: near, dance: figure,
    arms: rigs => updateDanceArmGoals(rigs, 1, figure),
  };
}

// --- Acostados ---------------------------------------------------------------------------------------------------

// Acostado boca arriba con los pies en `feet` y la cabeza hacia `headward` (una dirección en el piso); `roll` lo gira
// de costado (positivo: hacia su izquierda).
function lying(out: Root, feet: Vector3, headward: Vector3, roll: number, lift: number) {
  // Ejes del cuerpo: arriba (de los pies a la cabeza), adelante (la cara) y la izquierda.
  const bodyUp = scratch.a.copy(headward).normalize();
  const face = scratch.b.copy(UP);
  const leftAxis = scratch.c.crossVectors(bodyUp, face).normalize();
  // De costado: la cara gira alrededor del eje del cuerpo.
  if (roll !== 0) {
    face.applyAxisAngle(bodyUp, roll);
    leftAxis.applyAxisAngle(bodyUp, roll);
  }
  scratch.m.makeBasis(leftAxis, bodyUp, face);
  out.quat.setFromRotationMatrix(scratch.m);
  out.pos.copy(feet).addScaledVector(UP, lift);
  return out;
}

const REST_BONES: NonNullable<BodyPose['bones']> = {
  Hips: [0, 0, 0], Spine: [0, 0, 0], Chest: [0, 0, 0], Neck: [0, 0, 0], Head: [0, 0, 0],
  LeftUpperLeg: [0, 0, 0], RightUpperLeg: [0, 0, 0], LeftLowerLeg: [0, 0, 0], RightLowerLeg: [0, 0, 0], LeftFoot: [0, 0, 0], RightFoot: [0, 0, 0],
};
const restPose = (bones: BodyPose['bones']): BodyPose => ({ bones: { ...REST_BONES, ...bones } });

// A world-space pole is needed here: 'down' for a standing elbow points through a mattress when lying down.
function restingHand(rig: CharacterRig, side: 'Left' | 'Right', target: Vector3, weight = 1, style: 'relaxed' | 'embrace' = 'relaxed', grip: Vector3 | null = null, extra: { curl?: number } = {}) {
  const shoulder = rig.shoulderWorld(side, new Vector3());
  const feetward = new Vector3(0, -1, 0).applyQuaternion(rig.root.quaternion);
  const outside = new Vector3(side === 'Left' ? 1 : -1, 0, 0).applyQuaternion(rig.root.quaternion);
  const towardHead = target.clone().sub(shoulder).dot(feetward) < -.05;
  const pole = shoulder.clone().addScaledVector(feetward, towardHead ? -.23 : .23).addScaledVector(outside, .15);
  pole.y = outside.y < -.25 ? rig.supportedSurface + .06 : Math.max(rig.supportedSurface + .08, shoulder.y - .015);
  rig.setArmGoal(side, target, weight, style, grip, { ...extra, pole });
}

// Sentados en la manta (Jorge, 27 nov: «más natural y diferente para cada uno»): él con la rodilla de afuera levantada y
// la otra pierna estirada, un poco echado hacia atrás; ella sentada de lado, las piernas dobladas hacia afuera, un poco
// recostada hacia él. Comiendo, cada uno con su sándwich en la mano de afuera. Dónde está cada sándwich (lo dibuja
// PicnicFood.tsx) y de dónde salen (la canasta).
export const picnicHands = { active: false, at: [new Vector3(), new Vector3()], basket: new Vector3() };
// hips: la altura del hueso de la cadera sentados en el suelo (con la cola en la manta), él y ella.
export const MEAL = { side: 0.28, back: 0.25, hips: [0.14, 0.08] };

/** Dónde queda sentado cada uno en la manta: la raíz y la pose (sentado en el suelo). */
export function mealSeat(t: Together, seat: number, ground: number, hipHeight: number): { root: Root; pose: BodyPose } {
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const root = newRoot();
  root.pos.set(t.x, ground, t.z).addScaledVector(l, (seat === 0 ? 1 : -1) * MEAL.side).addScaledVector(f, -MEAL.back);
  // Ella, un poco girada hacia él.
  yawQuat(t.yaw + (seat === 0 ? 0 : 0.15), root.quat);
  const hips: [number, number, number] = [0, MEAL.hips[seat] + .015 - hipHeight, 0];
  // (En las piernas, +z abre la izquierda hacia afuera y −z la derecha.)
  const pose: BodyPose =
    seat === 0
      ? // (Medido para que la cola y los pies toquen la manta sin las rodillas en el pecho: Jorge, 27 nov.) Él con la
        // rodilla de afuera levantada (no tan recogida) y la otra pierna estirada.
        { hips, bones: { LeftUpperLeg: [-142, 0, 10], LeftLowerLeg: [138, 0, 0], LeftFoot: [-10, 0, 0], RightUpperLeg: [-92, 0, -12], RightLowerLeg: [8, 0, 0], Spine: [-2, 0, 0], Chest: [2, 0, 0], Head: [8, -6, 0] } }
      : // Ella, derecha (no inclinada), con las piernas hacia adelante apenas dobladas y juntas en los tobillos, apenas
        // girada hacia él.
        { hips, bones: { LeftUpperLeg: [-112, 0, -5], LeftLowerLeg: [44, 0, 0], LeftFoot: [-20, 0, 0], RightUpperLeg: [-104, 0, 7], RightLowerLeg: [30, 0, 0], RightFoot: [-20, 0, 0], Spine: [4, 0, 0], Chest: [2, 0, 0], Head: [6, 12, 3] } };
  return { root, pose };
}

function picnicMeal(t: Together, rigs: Rigs, ground: number, eating: boolean): Frame {
  const seats = [0, 1].map((i) => mealSeat(t, i, ground, rigs[i].hipHeight));
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  return {
    roots: [seats[0].root, seats[1].root],
    poses: [seats[0].pose, seats[1].pose],
    closed: [0, 0],
    kiss: 0,
    lean: [0, 0],
    arms: (r) => {
      picnicHands.active = eating;
      // La canasta (PicnicBlanket.tsx): al costado de la manta, del lado de él.
      picnicHands.basket.set(t.x, ground + 0.28, t.z).addScaledVector(l, 1.15).addScaledVector(f, 0.2);
      r.forEach((rig, i) => {
        const outer = i === 0 ? 'Left' : 'Right';
        const inner = i === 0 ? 'Right' : 'Left';
        // Hacia dónde mira cada uno (ella está un poco girada hacia él) y hacia afuera.
        const fwd = new Vector3();
        rig.basis(fwd, new Vector3());
        const outward = l.clone().multiplyScalar(i === 0 ? 1 : -1);
        const hips = rig.boneWorld('Hips', new Vector3());
        // Los codos caen junto al cuerpo (hacia afuera, como en jarra, se veía raro: Jorge, 27 nov).
        const pole = (side: 'Left' | 'Right', out: number) => rig.shoulderWorld(side, new Vector3()).addScaledVector(UP, -0.45).addScaledVector(outward, out).addScaledVector(fwd, -0.05);
        if (eating) {
          const rest = rig.boneWorld('Chest', new Vector3()).addScaledVector(fwd, 0.28).addScaledVector(UP, -0.2).addScaledVector(outward, 0.06);
          const mouth = rig.boneWorld('Head', new Vector3()).addScaledVector(fwd, 0.12).addScaledVector(UP, -0.04);
          picnicHands.at[i].copy(rest).lerp(mouth, biteLift(i));
          rig.setArmGoal(outer, picnicHands.at[i], 1, 'relaxed', null, { curl: 55, pole: pole(outer, 0.15) });
        } else if (i === 0) {
          // Él: la mano de afuera sobre la rodilla levantada.
          const knee = rig.boneWorld('LeftLowerLeg', new Vector3()).addScaledVector(UP, 0.06).addScaledVector(f, 0.03);
          rig.setArmGoal(outer, knee, 1, 'relaxed', null, { curl: 30, pole: pole(outer, 0.2) });
        } else {
          // Ella: la mano de afuera sobre su muslo (en la manta, con el brazo estirado, se veía incómoda: Jorge, 27 nov).
          const thigh = hips.clone().addScaledVector(fwd, 0.2).addScaledVector(outward, 0.07).addScaledVector(UP, 0.1);
          rig.setArmGoal(outer, thigh, 1, 'relaxed', null, { curl: 25, pole: pole(outer, 0.12) });
        }
        if (i === 0) {
          // Él: la mano de adentro apoyada atrás en la manta, echado hacia atrás.
          const behind = hips.clone().addScaledVector(f, -0.24).addScaledVector(outward, -0.14);
          behind.y = ground + 0.04;
          restingHand(rig, inner, behind, 1, 'relaxed', UP.clone().negate(), { curl: 15 });
        } else {
          // Ella: la mano de adentro sobre su otro muslo.
          const thigh = hips.clone().addScaledVector(fwd, 0.24).addScaledVector(outward, -0.06).addScaledVector(UP, 0.1);
          rig.setArmGoal(inner, thigh, 1, 'relaxed', null, { curl: 22, pole: pole(inner, -0.1) });
        }
      });
    },
  };
}

// JU-12: de picnic, en la manta, mirando al cielo: él boca arriba con un brazo bajo ella, ella de costado hacia él con
// la cabeza en su hombro y el brazo sobre su pecho; las rodillas un poco dobladas.
export const PICNIC = {
  lift: 0.1,
  // Ella, corrida hacia la cabeza de él (m), y girada hacia él.
  ellaUp: 0.02,
  ellaRoll: 0.95,
  apart: 0.36,
  el: { LeftUpperLeg: [-18, 0, -4], LeftLowerLeg: [30, 0, 0], RightUpperLeg: [-4, 0, 4], RightLowerLeg: [6, 0, 0], Head: [-6, 14, 0] } as Record<string, [number, number, number]>,
  ella: {
    LeftUpperLeg: [-28, 0, 0],
    LeftLowerLeg: [44, 0, 0],
    RightUpperLeg: [-26, 0, 0],
    RightLowerLeg: [42, 0, 0],
    Spine: [6, 0, 0],
    Head: [8, 0, -14],
  } as Record<string, [number, number, number]>,
};

function picnic(t: Together, rigs: Rigs, time: number, ground: number): Frame {
  if (t.variant !== PICNIC_LIE) return picnicMeal(t, rigs, ground, t.variant === PICNIC_MEAL);
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const headward = f.clone().negate();
  const center = new Vector3(t.x, ground, t.z);
  const [h0, h1] = [rigs[0].height, rigs[1].height];
  // Él a la izquierda de la manta (vista desde los pies), ella a la derecha, más cerca de su cabeza.
  const elFeet = center.clone().addScaledVector(f, h0 * 0.5).addScaledVector(l, PICNIC.apart * 0.5);
  const ellaFeet = center
    .clone()
    .addScaledVector(f, h1 * 0.5 - PICNIC.ellaUp)
    .addScaledVector(l, -PICNIC.apart * 0.5);
  const breathe = Math.sin(time * 1.3) * 0.004;
  const el = lying(newRoot(), elFeet, headward, 0, PICNIC.lift + breathe);
  // Her face turns toward him; the bottom arm supports her head and the top arm rests on his chest.
  const ella = lying(newRoot(), ellaFeet, headward, PICNIC.ellaRoll, PICNIC.lift + 0.02);
  return {
    roots: [el, ella],
    poses: [restPose(PICNIC.el), restPose(PICNIC.ella)],
    closed: [0.35, 0.6],
    kiss: 0,
    arms: (r, weight = 1) => {
      const [him, her] = r;
      // Él: el brazo de su lado de ella pasa por debajo y la abraza por la espalda; el otro, sobre su panza.
      const back = her.boneWorld('Chest', scratch.a);
      const herFront = scratch.f;
      const herLeft = scratch.l;
      her.basis(herFront, herLeft);
      back.addScaledVector(herFront, -0.1);
      restingHand(him, 'Right', back, weight, 'embrace', herFront.clone(), { curl: 30 });
      // Ella: el brazo de arriba sobre el pecho de él; el otro, recogido junto a su cara.
      const chest = him.boneWorld('Chest', scratch.c).addScaledVector(UP, 0.1);
      restingHand(her, 'Right', chest, weight, 'relaxed', UP.clone().negate(), { curl: 30 });
      const belly = him.boneWorld('Spine', scratch.b).addScaledVector(UP, 0.08);
      restingHand(him, 'Left', belly, weight, 'relaxed', null, { curl: 20 });
      const near = her.boneWorld('Head', scratch.d).addScaledVector(UP, -0.05).addScaledVector(herFront, 0.12);
      restingHand(her, 'Left', near, weight, 'relaxed', null, { curl: 40 });
    },
  };
}

// --- En brazos -----------------------------------------------------------------------------------------------------

// JU-13: él la lleva como a una princesa: su brazo izquierdo bajo la espalda de ella y el derecho bajo sus rodillas;
// ella con un brazo al cuello de él, riéndose y pataleando.
export const CARRY = {
  ahead: 0.26,
  height: 0.52,
  headUp: 0.45,
  faceTilt: 0.2,
  kick: 16,
  kickRate: 7,
  el: { Spine: [-7, 0, 0], Chest: [-3, 0, 0], Head: [14, 18, 0] } as Record<string, [number, number, number]>,
  // En V: la espalda hacia la izquierda de él, los muslos hacia su derecha y las piernas colgando.
  ella: { Spine: [10, 0, 0], Chest: [6, 0, 0], Head: [-4, -35, 0], LeftUpperLeg: [-48, 0, 0], RightUpperLeg: [-54, 0, 0] } as Record<string, [number, number, number]>,
  knees: 85,
};

function carry(rigs: Rigs, time: number): Frame {
  const [him, her] = rigs;
  const el = newRoot();
  el.pos.copy(him.root.position);
  el.quat.copy(him.root.quaternion);
  const f = new Vector3(0, 0, 1).applyQuaternion(el.quat);
  const l = new Vector3(1, 0, 0).applyQuaternion(el.quat);
  // Ella: la cabeza hacia la izquierda de él (un poco más alta que la cadera), la cara hacia arriba y hacia él.
  const bodyUp = l.clone().multiplyScalar(Math.cos(CARRY.headUp)).addScaledVector(UP, Math.sin(CARRY.headUp)).normalize();
  const face = UP.clone().multiplyScalar(Math.cos(CARRY.faceTilt)).addScaledVector(f, -Math.sin(CARRY.faceTilt));
  face.addScaledVector(bodyUp, -face.dot(bodyUp)).normalize();
  const leftAxis = new Vector3().crossVectors(bodyUp, face).normalize();
  const ella = newRoot();
  ella.quat.setFromRotationMatrix(new Matrix4().makeBasis(leftAxis, bodyUp, face));
  // La cadera de ella, entre los brazos de él, delante de su panza.
  const hips = el.pos.clone().addScaledVector(f, CARRY.ahead).addScaledVector(UP, him.height * CARRY.height);
  const hipsLocal = new Vector3(0, her.height * 0.52, 0).applyQuaternion(ella.quat);
  ella.pos.copy(hips).sub(hipsLocal);
  const kick = Math.sin(time * CARRY.kickRate) * CARRY.kick;
  const herPose: BodyPose = {
    bones: { ...CARRY.ella, LeftLowerLeg: [CARRY.knees + kick, 0, 0], RightLowerLeg: [CARRY.knees - kick, 0, 0] },
  };
  return {
    roots: [el, ella],
    poses: [{ bones: CARRY.el }, herPose],
    closed: [0, 0],
    kiss: 0,
    arms: (r) => {
      const [h, s] = r;
      const sf = scratch.f;
      const sl = scratch.l;
      s.basis(sf, sl);
      // Él: bajo la espalda (a la altura del pecho de ella) y bajo las rodillas.
      const back = s.boneWorld('Chest', scratch.a).addScaledVector(sf, -0.09);
      h.setArmGoal('Left', back, 1, 'embrace', sf.clone(), { curl: 40 });
      const knees = s.boneWorld('LeftLowerLeg', scratch.b).addScaledVector(sf, -0.07);
      h.setArmGoal('Right', knees, 1, 'embrace', sf.clone(), { curl: 40 });
      // Ella: un brazo al cuello de él, el otro en su pecho.
      const hf = scratch.c;
      const hl = scratch.d;
      h.basis(hf, hl);
      const neck = h.boneWorld('Neck', new Vector3()).addScaledVector(hf, -0.06).addScaledVector(hl, -0.04);
      s.setArmGoal('Right', neck, 1, 'embrace', hf.clone(), { curl: 35 });
      const chest = h.boneWorld('Chest', new Vector3()).addScaledVector(hf, 0.12).addScaledVector(UP, 0.02);
      s.setArmGoal('Left', chest, 1, 'relaxed', hf.clone().negate(), { curl: 30 });
    },
  };
}

// --- Ella lo tumba --------------------------------------------------------------------------------------------------

// Cuánto tardan en pararse después de comer sentados (s).
const MEAL_STAND_S = 1.2;
// Cuánto tardan en levantarse (s): ella, y él (que empieza un poco después).
const TACKLE_EXIT = { her: 1.1, himDelay: 0.45, him: 2.0 };

// JU-16: ella corre, salta y lo tumba; él cae de espaldas sobre el pasto y ella queda encima, comiéndoselo a besos.
export const TACKLE = {
  leap: [0, 0.45],
  fall: [0.3, 1.15],
  lift: 0.1,
  // Ella encima: cuánto más arriba que él y corrida hacia la cabeza (m).
  onTop: 0.17,
  ellaUp: 0.08,
  // Besitos por segundo (más rápidos: Jorge, 27 nov).
  peckRate: 2.8,
};

function tackle(t: Together, rigs: Rigs, time: number, ground: number): Frame {
  const [him, her] = rigs;
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const feet = new Vector3(t.x, ground, t.z);
  const fall = smooth((time - TACKLE.fall[0]) / (TACKLE.fall[1] - TACKLE.fall[0]));
  // Él: cae de espaldas girando sobre los pies, de parado a acostado.
  const standing = newRoot();
  standing.pos.copy(feet);
  yawQuat(t.yaw, standing.quat);
  const down = lying(newRoot(), feet, f.clone().negate(), 0, TACKLE.lift);
  const el = newRoot();
  el.pos.lerpVectors(standing.pos, down.pos, fall);
  el.quat.slerpQuaternions(standing.quat, down.quat, fall);
  // Ella: boca abajo sobre él, la cabeza junto a la de él.
  const herDown = newRoot();
  const headward = f.clone().negate();
  const herFeet = feet.clone().addScaledVector(headward, him.height - her.height + TACKLE.ellaUp);
  lying(herDown, herFeet, headward, Math.PI, TACKLE.lift + TACKLE.onTop);
  const ella = newRoot();
  // Antes de caer, en el aire hacia él (un saltito); después, cae con él.
  const herUp = newRoot();
  herUp.pos.copy(feet).addScaledVector(f, 0.35).addScaledVector(UP, Math.sin(Math.min(time / TACKLE.leap[1], 1) * Math.PI) * 0.25);
  yawQuat(t.yaw + Math.PI, herUp.quat);
  ella.pos.lerpVectors(herUp.pos, herDown.pos, fall);
  ella.quat.slerpQuaternions(herUp.quat, herDown.quat, fall);
  // Los besitos: sube y baja la cabeza, a un lado y al otro.
  const pecking = time > TACKLE.fall[1] ? 1 : 0;
  const phase = (time - TACKLE.fall[1]) * TACKLE.peckRate;
  const peck = pecking * Math.max(0, Math.sin(phase * Math.PI * 2));
  const turn = pecking * Math.sin(phase * Math.PI * 0.5) * 30;
  return {
    roots: [el, ella],
    poses: [
      { bones: { Head: [-10 * fall, 0, 0], LeftUpperLeg: [-10 * fall, 0, 0], LeftLowerLeg: [14 * fall, 0, 0] } },
      {
        bones: {
          Spine: [-8 * fall, 0, 0],
          Chest: [-6 * fall + peck * 10, 0, 0],
          Neck: [peck * 8, 0, 0],
          Head: [-18 * fall + peck * 22, turn, 0],
          LeftUpperLeg: [-5, 0, 6],
          RightUpperLeg: [-5, 0, -6],
          LeftLowerLeg: [40 * pecking, 0, 0],
          RightLowerLeg: [55 * pecking, 0, 0],
        },
      },
    ],
    closed: [0.2 * fall, peck > 0.3 ? 1 : 0.4 * pecking],
    kiss: 0,
    arms: (r) => {
      const [h, s] = r;
      if (fall < 0.6) {
        // Ella llega con los brazos abiertos al cuello de él; él la recibe.
        const neck = h.boneWorld('Neck', scratch.a);
        s.setArmGoal('Left', neck, fall + 0.4, 'embrace', null, { curl: 30 });
        s.setArmGoal('Right', neck.clone(), fall + 0.4, 'embrace', null, { curl: 30 });
        return;
      }
      // Ella: las manos en el pasto a los lados de la cabeza de él. Él: los brazos alrededor de la espalda de ella.
      const hf = scratch.f;
      const hl = scratch.l;
      h.basis(hf, hl);
      const head = h.boneWorld('Neck', scratch.a);
      for (const [side, sign] of [
        ['Left', -1],
        ['Right', 1],
      ] as const) {
        const ground = scratch.b.copy(head).addScaledVector(hl, sign * 0.26);
        ground.y = feet.y + 0.04;
        s.setArmGoal(side, ground, 1, 'relaxed', UP.clone().negate(), { curl: 15 });
      }
      const sf = scratch.c;
      const sl = scratch.d;
      s.basis(sf, sl);
      for (const [side, sign, at] of [
        ['Left', 1, 'Chest'],
        ['Right', -1, 'Spine'],
      ] as const) {
        const back = s.boneWorld(at, new Vector3()).addScaledVector(sf, -0.1).addScaledVector(sl, sign * 0.06);
        h.setArmGoal(side, back, 1, 'embrace', sf.clone(), { curl: 30 });
      }
    },
  };
}

// --- En la cama ----------------------------------------------------------------------------------------------------

// JU-32: acostados en la cama de la cabaña, en tres posiciones. En el espacio de la cama: x a lo ancho (+x a la derecha
// mirando desde los pies... o sea, la izquierda de la cama), z a lo largo (la cabecera en −z). Cada uno: dónde va la
// cabeza [x, z], dónde los pies [x, z], cuánto gira de costado y cuánto más alto que el colchón.
type BedBody = { head: [number, number]; feet: [number, number]; roll: number; lift: number; bones: Record<string, [number, number, number]> };
const KNEES_SIDE: Record<string, [number, number, number]> = { LeftUpperLeg: [-38, 0, 0], LeftLowerLeg: [55, 0, 0], RightUpperLeg: [-30, 0, 0], RightLowerLeg: [45, 0, 0] };
export const BED_POSE = {
  mattress: BED.mattress + 0.05,
  // 0: ella en su pecho. Él boca arriba; ella de costado hacia él, la cabeza sobre su pecho y el brazo encima.
  pecho: {
    el: { head: [-0.12, -0.8], feet: [-0.12, 0.95], roll: 0, lift: 0.1, bones: { Head: [-8, 10, 0], LeftUpperLeg: [-6, 0, 4], RightUpperLeg: [-4, 0, -4] } },
    ella: { head: [0.06, -0.42], feet: [0.42, 1.1], roll: -1.25, lift: 0.2, bones: { Head: [10, 0, -12], Spine: [6, 0, 0], LeftUpperLeg: [-30, 0, 0], LeftLowerLeg: [40, 0, 0], RightUpperLeg: [-18, 0, 0], RightLowerLeg: [25, 0, 0] } },
  } as Record<'el' | 'ella', BedBody>,
  // 1: de cucharita. Los dos de costado mirando hacia el mismo lado, él detrás, las rodillas dobladas una dentro de otra.
  cucharita: {
    el: { head: [-0.2, -0.78], feet: [-0.12, 0.98], roll: 1.5, lift: 0.18, bones: { ...KNEES_SIDE, Head: [6, 0, 0] } },
    ella: { head: [0.1, -0.62], feet: [0.18, 0.95], roll: 1.5, lift: 0.17, bones: { ...KNEES_SIDE, Head: [10, 0, 0], Spine: [8, 0, 0] } },
  } as Record<'el' | 'ella', BedBody>,
  // 2: abrazados de frente, de costado, mirándose, con las frentes cerca.
  frente: {
    el: { head: [-0.12, -0.76], feet: [-0.2, 0.98], roll: 1.5, lift: 0.18, bones: { LeftUpperLeg: [-24, 0, 0], LeftLowerLeg: [30, 0, 0], RightUpperLeg: [-34, 0, 0], RightLowerLeg: [44, 0, 0], Head: [8, 0, 0] } },
    ella: { head: [0.12, -0.7], feet: [0.2, 0.92], roll: -1.5, lift: 0.17, bones: { LeftUpperLeg: [-30, 0, 0], LeftLowerLeg: [40, 0, 0], RightUpperLeg: [-22, 0, 0], RightLowerLeg: [28, 0, 0], Head: [10, 0, 0] } },
  } as Record<'el' | 'ella', BedBody>,
};
const BED_VARIANTS = ['pecho', 'cucharita', 'frente'] as const;

function inBed(t: Together, _rigs: Rigs, time: number, ground: number): Frame {
  const name = BED_VARIANTS[t.variant % BED_VARIANTS.length];
  const pose = BED_POSE[name];
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const at = (p: [number, number]) => new Vector3(t.x, 0, t.z).addScaledVector(l, p[0]).addScaledVector(f, p[1]);
  const breathe = Math.sin(time * 1.1) * 0.003;
  const roots = (['el', 'ella'] as const).map((who) => {
    const body = pose[who];
    const feet = at(body.feet);
    const head = at(body.head);
    feet.y = ground + BED_POSE.mattress + body.lift + breathe;
    return lying(newRoot(), feet, head.sub(at(body.feet)), body.roll, 0);
  }) as [Root, Root];
  return {
    roots,
    poses: [restPose(pose.el.bones), restPose(pose.ella.bones)],
    closed: [0.75, 0.85],
    kiss: 0,
    arms: (r, weight = 1) => {
      const [him, her] = r;
      const hf = new Vector3();
      const hl = new Vector3();
      const sf = new Vector3();
      const sl = new Vector3();
      him.basis(hf, hl);
      her.basis(sf, sl);
      if (name === 'pecho') {
        // Ella: el brazo de arriba sobre el pecho de él; el otro, recogido. Él: un brazo por la espalda de ella.
        restingHand(her, 'Left', him.boneWorld('Chest', new Vector3()).addScaledVector(hf, 0.1), weight, 'relaxed', hf.clone().negate(), { curl: 30 });
        restingHand(her, 'Right', her.boneWorld('Head', new Vector3()).addScaledVector(sf, 0.15).addScaledVector(UP, -0.1), weight, 'relaxed', null, { curl: 40 });
        restingHand(him, 'Left', her.boneWorld('Chest', new Vector3()).addScaledVector(sf, -0.12), weight, 'embrace', sf.clone(), { curl: 30 });
        restingHand(him, 'Right', him.boneWorld('Spine', new Vector3()).addScaledVector(hf, 0.12), weight, 'relaxed', null, { curl: 20 });
      } else if (name === 'cucharita') {
        // Él la abraza por la cintura desde atrás; ella apoya la mano sobre la de él.
        const waist = her.boneWorld('Spine', new Vector3()).addScaledVector(sf, 0.14);
        restingHand(him, 'Right', waist, weight, 'embrace', sf.clone().negate(), { curl: 30 });
        restingHand(him, 'Left', him.boneWorld('Head', new Vector3()).addScaledVector(hf, 0.2), weight, 'relaxed', null, { curl: 40 });
        restingHand(her, 'Right', waist.clone().addScaledVector(sf, 0.04), weight, 'relaxed', null, { curl: 30 });
        restingHand(her, 'Left', her.boneWorld('Head', new Vector3()).addScaledVector(sf, 0.18), weight, 'relaxed', null, { curl: 40 });
      } else {
        // De frente: cada uno con el brazo de arriba por la espalda del otro.
        restingHand(him, 'Right', her.boneWorld('Chest', new Vector3()).addScaledVector(sf, -0.12), weight, 'embrace', sf.clone(), { curl: 30 });
        restingHand(her, 'Left', him.boneWorld('Chest', new Vector3()).addScaledVector(hf, -0.12), weight, 'embrace', hf.clone(), { curl: 30 });
        restingHand(him, 'Left', him.boneWorld('Head', new Vector3()).addScaledVector(hf, 0.18), weight, 'relaxed', null, { curl: 40 });
        restingHand(her, 'Right', her.boneWorld('Head', new Vector3()).addScaledVector(sf, 0.18), weight, 'relaxed', null, { curl: 40 });
      }
    },
  };
}

// --- La fogata ------------------------------------------------------------------------------------------------------

// JU-62: sentados en el tronco mirando el fuego; ella recostada en el hombro de él, él abrazándola, y cada uno con su
// palito de malvavisco sobre el fuego (en la mano de afuera). Dónde quedan los palitos lo dibuja Campfire.tsx.
export const FIRE_POSE = { lean: 6, stickHeight: 0.5, stickReach: 0.8 };
export const fireSticks = { active: false, hand: [new Vector3(), new Vector3()], tip: [new Vector3(), new Vector3()] };

function byTheFire(t: Together, ground: number): Frame {
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const seat = (side: number) => {
    const root = newRoot();
    root.pos.set(t.x, ground, t.z).addScaledVector(l, side * FIRE_SEAT_SIDE);
    yawQuat(t.yaw, root.quat);
    return root;
  };
  const fire = new Vector3(t.x, ground, t.z).addScaledVector(f, FIRE_BENCH.z - FIRE_AT.z);
  return {
    roots: [seat(1), seat(-1)],
    poses: [{ bones: { Spine: [FIRE_POSE.lean, 0, 0], Head: [8, -6, 0] } }, { bones: { Spine: [FIRE_POSE.lean, 0, 0] } }],
    closed: [0, 0.2],
    kiss: 0,
    sit: [true, true],
    lean: [0, 1],
    arms: (r) => {
      const [him, her] = r;
      fireSticks.active = true;
      // Los palitos: de la mano de afuera hacia arriba del fuego (cada uno un poco hacia su lado).
      ([
        [him, 'Left', 0, 1],
        [her, 'Right', 1, -1],
      ] as const).forEach(([rig, side, i, sign]) => {
        const tip = fireSticks.tip[i].copy(fire).addScaledVector(UP, FIRE_POSE.stickHeight).addScaledVector(l, sign * 0.12);
        const shoulder = rig.boneWorld(`${side}UpperArm`, new Vector3());
        const hand = fireSticks.hand[i].copy(shoulder).addScaledVector(tip.clone().sub(shoulder).normalize(), rig.reach * FIRE_POSE.stickReach);
        rig.setArmGoal(side, hand, 1, 'relaxed', null, { curl: 70 });
      });
      // Él la abraza por la espalda; ella deja la mano de adentro apoyada en el tronco, a su lado (Jorge, 27 nov).
      const hf = new Vector3();
      const hl = new Vector3();
      her.basis(hf, hl);
      him.setArmGoal('Right', her.boneWorld('Spine', new Vector3()).addScaledVector(hf, -0.1).addScaledVector(hl, -0.1), 1, 'embrace', hf.clone(), { curl: 30 });
      const beside = her.boneWorld('Hips', new Vector3()).addScaledVector(hl, 0.16).addScaledVector(hf, 0.04);
      beside.y = ground + FIRE_LOG_TOP + 0.02;
      her.setArmGoal('Left', beside, 1, 'relaxed', UP.clone().negate(), { curl: 20 });
    },
  };
}

function sittingTogether(t: Together, ground: number): Frame {
  const roots = ([0, 1] as const).map(i => {
    const at = arrangement(t, i), root = newRoot();
    root.pos.set(at.pos.x, ground, at.pos.z); yawQuat(at.yaw, root.quat); return root;
  }) as Frame['roots'];
  const shoulder = t.variant === SEAT_SHOULDER;
  const leanSide = (roots[0].pos.x - roots[1].pos.x) * Math.cos(t.yaw) - (roots[0].pos.z - roots[1].pos.z) * Math.sin(t.yaw) >= 0 ? 1 : -1;
  return { roots, poses: [null, null], closed: [0, shoulder ? .2 : 0], kiss: 0, sit: [true, true], lean: [0, shoulder ? leanSide : 0], arms: rigs => {
    rigs.forEach(rig => restSeatedHands(rig));
    if (shoulder) embraceSeatedShoulder(rigs[0], rigs[1]);
  } };
}

// --- En sus piernas ------------------------------------------------------------------------------------------------

// Jorge, 27 nov: «un sofá junto a la chimenea donde me pueda sentar a mi novia en mis piernas». Él sentado en el sofá
// del fuego; ella de lado sobre sus piernas (mirando hacia la izquierda de él, las piernas hacia el brazo del sofá),
// recostada en él, con un brazo por su cuello. Él la sostiene por la espalda y le apoya la otra mano en las rodillas.
// La altura de arriba del tronco de la fogata (m).
const FIRE_LOG_TOP = 0.42;

export const LAP = { lift: 0.17, ahead: -0.1, side: 0.12, turn: -0.45, headTurn: 14, lean: 6 };

function onTheLap(t: Together, ground: number): Frame {
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const el = newRoot();
  el.pos.set(t.x, ground, t.z);
  yawQuat(t.yaw, el.quat);
  // Ella: la cadera sobre los muslos de él (un poco hacia su izquierda), mirando hacia la izquierda de él y un poco al
  // frente, así se le ve la cara.
  const ella = newRoot();
  ella.pos.set(t.x, ground + LAP.lift, t.z).addScaledVector(f, LAP_AHEAD + LAP.ahead).addScaledVector(l, LAP.side);
  yawQuat(t.yaw + Math.PI / 2 + LAP.turn, ella.quat);
  return {
    roots: [el, ella],
    // Él, con las rodillas juntas (abiertas, ella caía entre sus piernas: Jorge, 27 nov).
    poses: [
      { bones: { Spine: [-LAP.lean, 0, 0], Head: [6, 12, 0], LeftUpperLeg: [-88, 0, 0], RightUpperLeg: [-88, 0, 0], LeftLowerLeg: [92, 0, 0], RightLowerLeg: [92, 0, 0] } },
      { bones: { Head: [4, LAP.headTurn, 0] } },
    ],
    closed: [0, 0.15],
    kiss: 0,
    sit: [true, true],
    lean: [0, 1],
    arms: (r) => {
      const [him, her] = r;
      const hf = scratch.c;
      const hl = scratch.d;
      him.basis(hf, hl);
      const sf = scratch.f;
      const sl = scratch.l;
      her.basis(sf, sl);
      // Él: una mano en la espalda de ella y la otra en sus rodillas.
      him.setArmGoal('Right', her.boneWorld('Chest', scratch.a).addScaledVector(sf, -0.13), 1, 'embrace', sf.clone(), { curl: 35 });
      him.setArmGoal('Left', her.boneWorld('LeftLowerLeg', scratch.b).addScaledVector(UP, 0.07), 1, 'relaxed', UP.clone().negate(), { curl: 25 });
      // Ella: el brazo de adentro por detrás del cuello de él (hasta su otro hombro) y la otra mano en su propio regazo.
      her.setArmGoal('Left', him.boneWorld('Neck', new Vector3()).addScaledVector(hf, -0.07).addScaledVector(hl, -0.08), 1, 'embrace', hf.clone(), { curl: 35 });
      her.setArmGoal('Right', her.boneWorld('Hips', new Vector3()).addScaledVector(sf, 0.22).addScaledVector(sl, 0.04).addScaledVector(UP, 0.1), 1, 'relaxed', UP.clone().negate(), { curl: 25 });
    },
  };
}

// --- Los farolitos ---------------------------------------------------------------------------------------------------

// La sorpresa de Claude (JU-65): lado a lado, cada uno sostiene su farolito con las dos manos delante del pecho; al
// soltarlo, las manos bajan y miran hacia arriba cómo sube. Lanterns.tsx dibuja los farolitos.
export const lanternHands = { active: false, at: [new Vector3(), new Vector3()], released: [false, false] };

function withLanterns(t: Together, ground: number): Frame {
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const stand = (side: number) => {
    const root = newRoot();
    root.pos.set(t.x, ground, t.z).addScaledVector(l, side * 0.32);
    yawQuat(t.yaw, root.quat);
    return root;
  };
  // Cuánto miran hacia arriba (después de soltarlo).
  const up = (i: number) => (lanternHands.released[i] ? -28 : 6);
  return {
    roots: [stand(1), stand(-1)],
    poses: [{ bones: { Head: [up(0), -8, 0], Neck: [up(0) * 0.4, 0, 0] } }, { bones: { Head: [up(1), 8, 0], Neck: [up(1) * 0.4, 0, 0] } }],
    closed: [0, 0],
    kiss: 0,
    lean: [0, lanternHands.released[1] ? 1 : 0],
    arms: (r) => {
      lanternHands.active = true;
      r.forEach((rig, i) => {
        const front = new Vector3();
        const left = new Vector3();
        rig.basis(front, left);
        const center = rig.boneWorld('Chest', new Vector3()).addScaledVector(front, 0.3).addScaledVector(UP, -0.02);
        lanternHands.at[i].copy(center).addScaledVector(UP, 0.05);
        if (lanternHands.released[i]) {
          // Ya lo soltó: las manos sueltas (él le pasa el brazo por la cintura a ella).
          rig.setArmGoal('Left', null, 0);
          rig.setArmGoal('Right', null, 0);
          return;
        }
        for (const [side, sign] of [
          ['Left', 1],
          ['Right', -1],
        ] as const) {
          const hand = center.clone().addScaledVector(left, sign * 0.11);
          rig.setArmGoal(side, hand, 1, 'frame', left.clone().multiplyScalar(-sign), { curl: 20 });
        }
      });
    },
  };
}

export { PICNIC_SIDE };

/**
 * La cámara durante una interacción (en las que no se camina): de costado y girando muy despacio en el abrazo y el
 * beso; desde arriba, en diagonal, en el picnic; baja y cerca de las cabezas cuando ella lo tumba. Devuelve false si
 * sigue la cámara de siempre (cargándola, él camina).
 */
export const SHOTS = {
  standing: { distance: 2.5, height: 1.45, look: 1.2, orbit: 0, start: 0.35 },
  picnic: { side: 1.9, along: 3.6, height: 4.2, look: 0.2 },
  tackle: { side: 1.9, along: -0.7, height: 1.35, look: 0.3 },
  bed: { side: 1.2, along: 3.4, height: 3.5, look: 0.72 },
};
// El giro de la toma de cada interacción, elegido una vez al empezar (donde ningún árbol tapa).
let shotFor = { startedAt: -1, turn: 0 };
export function togetherShot(t: Together, time: number, ground: number, position: Vector3, look: Vector3, world: World) {
  if (t.approach && time < 0 || ['sentados', 'regazo', 'fogata'].includes(t.kind)) return false;
  // De pie (manos, beso, abrazo): una sola toma quieta mientras sigan en el mismo lugar, aunque pasen de una a otra.
  const key = isStandingTogether(t.kind) ? t.x * 1e3 + t.z + t.yaw * 1e-3 : t.startedAt;
  if (shotFor.startedAt !== key) shotFor = { startedAt: key, turn: clearTurn(t, world) };
  const yaw = t.yaw + shotFor.turn;
  const f = scratch.f.set(Math.sin(yaw), 0, Math.cos(yaw));
  const l = scratch.l.set(Math.cos(yaw), 0, -Math.sin(yaw));
  switch (t.kind) {
    case 'beso':
    case 'manos':
    case 'abrazo': {
      const s = SHOTS.standing;
      const angle = s.start + time * s.orbit;
      position.set(t.x, ground + s.height, t.z).addScaledVector(l, Math.cos(angle) * s.distance).addScaledVector(f, Math.sin(angle) * s.distance);
      look.set(t.x, ground + s.look, t.z);
      return true;
    }
    // El picnic: sin toma propia, la cámara de siempre mirando a la manta (Jorge, 27 nov: «quitemos el acercamiento»).
    case 'farolitos': {
      // De frente y un poco de lado; cuando alguno ya soltó el suyo, la cámara mira hacia arriba, al cielo.
      const fb = scratch.a.set(Math.sin(t.yaw), 0, Math.cos(t.yaw));
      const lb = scratch.b.set(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
      const sky = lanternHands.released[0] || lanternHands.released[1];
      position.set(t.x, ground + (sky ? 1.2 : 1.6), t.z).addScaledVector(fb, sky ? -2.2 : 2.8).addScaledVector(lb, 0.8);
      look.set(t.x, ground + (sky ? 14 : 1.2), t.z).addScaledVector(fb, sky ? 2.5 : 0);
      return true;
    }
    case 'cama': {
      // Desde los pies de la cama, de su lado y alto (bajo el techo): se ven las dos caras.
      const s = SHOTS.bed;
      const fb = scratch.a.set(Math.sin(t.yaw), 0, Math.cos(t.yaw));
      const lb = scratch.b.set(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
      position.set(t.x, ground + s.height, t.z).addScaledVector(lb, s.side).addScaledVector(fb, s.along);
      look.set(t.x, ground + s.look, t.z).addScaledVector(fb, -0.1);
      return true;
    }
    // Tumbarlo: sin toma propia, la cámara de siempre (Jorge, 27 nov: «no hagamos que la cámara se acerque y enfoque»).
    default:
      return false;
  }
}

// Cuánto girar la toma (alrededor de los dos) para que la cámara no quede dentro de un árbol ni con algo en medio: se
// prueba la de siempre y después, de a poco, a un lado y al otro.
const CAMERA_CLEAR = 0.9;
function clearTurn(t: Together, world: World) {
  for (let step = 0; step < 12; step++) {
    const turn = (step % 2 === 0 ? 1 : -1) * Math.ceil(step / 2) * (Math.PI / 6);
    const yaw = t.yaw + turn;
    // Hacia dónde queda la cámara en esa toma (de costado), y si el camino hasta ahí está libre.
    const dx = Math.cos(yaw);
    const dz = -Math.sin(yaw);
    let free = true;
    for (let d = 0.8; d <= 2.8 && free; d += 0.4) {
      const x = t.x + dx * d;
      const z = t.z + dz * d;
      for (const o of obstaclesNear(world, x, z)) {
        if (o.kind === 'circle' ? Math.hypot(o.x - x, o.z - z) < o.radius + CAMERA_CLEAR : Math.abs(o.x - x) < o.halfWidth + 0.3 && Math.abs(o.z - z) < o.halfDepth + 0.3) {
          free = false;
          break;
        }
      }
    }
    if (free) return turn;
  }
  return 0;
}
