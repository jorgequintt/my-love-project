import { Vector3 } from 'three';
import type { Figure } from '@shared/dance.ts';
import type { CharacterRig, DanceBody } from '../characters/CharacterRig';
import { dancePose, type Triple } from './dancePose';

type Rigs = readonly [CharacterRig, CharacterRig];

const shoulderA = new Vector3();
const shoulderB = new Vector3();
const hold = new Vector3();
const direction = new Vector3();
const spare = new Vector3();
const holdLeft = new Vector3();
const holdRight = new Vector3();
const elForward = new Vector3();
const elLeft = new Vector3();
const ellaForward = new Vector3();
const ellaLeft = new Vector3();

const elTarget = new Vector3();
const ellaTarget = new Vector3();
const palmEl = new Vector3();
const palmElla = new Vector3();
const freeEl = new Vector3();
const freeElla = new Vector3();

// Dos manos tomadas en `point`: cada una se corre un poco hacia su propio hombro (para no quedar una dentro de la
// otra) y su palma mira hacia la del otro.
function clasp(point: Vector3, shoulderEl: Vector3, shoulderElla: Vector3, toward: number) {
  for (const [shoulder, out, palmOut] of [
    [shoulderEl, elTarget, palmEl],
    [shoulderElla, ellaTarget, palmElla],
  ] as const) {
    direction.set(shoulder.x - point.x, 0, shoulder.z - point.z);
    if (direction.lengthSq() > 1e-8) direction.normalize();
    out.copy(point).addScaledVector(direction, toward);
    palmOut.copy(direction).negate();
  }
}

const mixed = {
  elLeft: { bend: [0, 0, 0] as Triple, hand: [0, 0, 0] as Triple },
  elRight: { bend: [0, 0, 0] as Triple, hand: [0, 0, 0] as Triple },
  ellaLeft: { bend: [0, 0, 0] as Triple, hand: [0, 0, 0] as Triple },
  ellaRight: { bend: [0, 0, 0] as Triple, hand: [0, 0, 0] as Triple },
};
const mix = (out: Triple, a: readonly number[], b: readonly number[], t: number) => {
  for (let i = 0; i < 3; i++) out[i] = a[i] + (b[i] - a[i]) * t;
  return out;
};

// El codo y la mano de cada brazo: los del vals, hacia los del giro (`turn`) y hacia los del final (`rest`).
function mixArms(turn: number, rest: number) {
  const { waltz, spin, hold } = dancePose;
  for (const name of ['elLeft', 'elRight', 'ellaLeft', 'ellaRight'] as const) {
    const out = mixed[name];
    const spinArm = name === 'elLeft' || name === 'ellaRight' ? name : null;
    mix(out.bend, waltz.elbows[name], spinArm ? spin.elbows[spinArm] : waltz.elbows[name], turn);
    mix(out.hand, waltz.hands[name], spinArm ? spin.hands[spinArm] : waltz.hands[name], turn);
    mix(out.bend, out.bend, hold.elbows[name], rest);
    mix(out.hand, out.hand, hold.hands[name], rest);
  }
}

/**
 * Los brazos en el baile (las medidas, en `dancePose`, las ajusta Jorge en ?modelos=pose).
 *
 * Vals: él lleva la mano derecha a la espalda de ella, bajo el omóplato, y ella apoya la izquierda en el brazo de
 * él; las otras dos se toman (de palma a palma, los dedos entrelazados) y se sostienen afuera, a la altura del
 * hombro de él, con los codos abiertos. En los giros, esas manos suben por encima de la cabeza de ella y las otras
 * dos se sueltan mientras ella pasa por debajo.
 *
 * `rest` (0–1) los lleva, al terminar el baile del claro, a quedarse de frente tomados de las dos manos, con las
 * manos juntas entre los dos, a la altura de la cintura (sin entrelazar los dedos).
 */
export function updateDanceArmGoals([el, ella]: Rigs, rest: number, figure: Figure) {
  const { waltz, spin, hold: final } = dancePose;
  el.basis(elForward, elLeft);
  ella.basis(ellaForward, ellaLeft);
  mixArms(figure.turn, rest);
  const height = (el.height + ella.height) / 2;

  // De frente, el lado izquierdo de él coincide con el derecho de ella, y al revés.
  for (const [elSide, ellaSide, out, outward] of [
    ['Left', 'Right', holdLeft, 1],
    ['Right', 'Left', holdRight, -1],
  ] as const) {
    el.shoulderWorld(elSide, shoulderA);
    ella.shoulderWorld(ellaSide, shoulderB);
    out.lerpVectors(shoulderA, shoulderB, 0.5).addScaledVector(elLeft, final.spread * height * outward);
    out.y = (shoulderA.y + shoulderB.y) / 2 - final.down * height;
  }

  // La izquierda de él con la derecha de ella.
  el.shoulderWorld('Left', shoulderA);
  ella.shoulderWorld('Right', shoulderB);
  hold.lerpVectors(shoulderA, shoulderB, 0.5).addScaledVector(elLeft, waltz.held.out * el.height).addScaledVector(elForward, waltz.held.along * el.height);
  hold.y += waltz.held.up * el.height;
  if (figure.turn > 0) {
    // El giro: las manos tomadas suben por encima de la cabeza de ella.
    ella.boneWorld('Head', spare);
    spare.y += spin.raise * ella.height;
    hold.lerp(spare, figure.turn);
  }
  clasp(hold, shoulderA, shoulderB, waltz.held.toward);
  if (rest > 0) {
    // Al final, a tomarse de las manos entre los dos.
    freeEl.copy(elTarget);
    freeElla.copy(ellaTarget);
    clasp(holdLeft, shoulderA, shoulderB, final.toward);
    elTarget.lerpVectors(freeEl, elTarget, rest);
    ellaTarget.lerpVectors(freeElla, ellaTarget, rest);
  }
  // Entrelazadas en el vals y en el giro; al final, tomadas sin más.
  const grip = rest < 0.5;
  const style = rest > 0.5 ? 'relaxed' : 'frame';
  el.setArmGoal('Left', elTarget, 1, style, grip ? palmEl : null, { ...mixed.elLeft, curl: waltz.curl });
  ella.setArmGoal('Right', ellaTarget, 1, style, grip ? palmElla : null, { ...mixed.ellaRight, curl: waltz.curl });

  // La derecha de él con la izquierda de ella.
  el.shoulderWorld('Right', shoulderA);
  ella.shoulderWorld('Left', shoulderB);
  // Su mano derecha, abierta sobre la espalda de ella; la izquierda de ella, en el brazo de él, bajo el hombro.
  ella
    .boneWorld('Chest', elTarget)
    .addScaledVector(ellaLeft, waltz.back.side * ella.height)
    .addScaledVector(ellaForward, waltz.back.forward * ella.height);
  elTarget.y += waltz.back.up * ella.height;
  el.boneWorld('RightUpperArm', ellaTarget)
    .addScaledVector(elForward, waltz.arm.forward * el.height)
    .addScaledVector(elLeft, waltz.arm.side * el.height);
  ellaTarget.y += waltz.arm.up * el.height;
  if (rest > 0) {
    freeEl.copy(elTarget);
    freeElla.copy(ellaTarget);
    clasp(holdRight, shoulderA, shoulderB, final.toward);
    elTarget.lerpVectors(freeEl, elTarget, rest);
    ellaTarget.lerpVectors(freeElla, ellaTarget, rest);
  }
  // En el giro, estas dos se sueltan (y vuelven al terminar).
  const letGo = figure.turn * (1 - rest);
  el.setArmGoal('Right', elTarget, 1 - letGo, rest > 0.5 ? 'relaxed' : 'embrace', null, mixed.elRight);
  ella.setArmGoal('Left', ellaTarget, 1 - letGo, rest > 0.5 ? 'relaxed' : 'frame', null, mixed.ellaLeft);
}

// Lo que la variante del vals le suma al cuerpo de cada uno. De frente, la izquierda de él es la derecha de ella:
// para inclinarse los dos hacia el mismo lado, ella se inclina al revés. Solo ella arquea la espalda, y ella mira hacia
// arriba, a la cara de él (cuánto, en el editor de poses).
export function danceBody(figure: Figure, index: number): DanceBody {
  return {
    lift: figure.lift,
    lean: index === 0 ? -figure.tilt : figure.tilt,
    arch: index === 1 ? figure.arch : 0,
    gaze: index === 1 ? dancePose.waltz.gaze : undefined,
    hair: index === 1 ? (dancePose.waltz as { hair?: number[] }).hair : undefined,
  };
}
