import type { Seating } from './seating.ts';
import type { Approach } from './approach.ts';
import { sampleApproach } from './approach.ts';
import { DANCE_KISS_SECONDS } from './danceEnding.ts';
import { HOLD_GAP } from './dance.ts';
import { FEATURES } from './features.ts';
import { movementScale } from './locomotion.ts';
import type { BodyInput, BodyState, Vec2 } from './simulation.ts';

/**
 * Las interacciones de los dos (docs/juntos.md, JU-10 a JU-16): besarse, abrazarse, acostarse de picnic, que él la
 * cargue y que ella lo tumbe. Mientras dura una, el servidor fija dónde está cada cuerpo (alrededor de un ancla) y el
 * teléfono pone las poses (client/src/couple/together.ts). Cargarla es la única en la que se camina.
 */
export type TogetherKind = 'beso' | 'manos' | 'abrazo' | 'picnic' | 'cargar' | 'tumbar' | 'cama' | 'fogata' | 'farolitos' | 'regazo' | 'sentados';

// x, z, yaw: el ancla (el punto entre los dos y hacia dónde mira él). startedAt: hora del servidor (ms) en que empieza.
// variant: la posición, en las que tienen varias (la cama).
export type Together = { kind: TogetherKind; x: number; z: number; yaw: number; startedAt: number; variant: number; gettingUpAt?: number; approach?: Approach; seating?: Seating };

// Las posiciones en la cama (JU-32): ella en el pecho de él, de cucharita, abrazados de frente.
export const BED_POSES = ['En tu pecho', 'De cucharita', 'De frente'] as const;
// A qué distancia de la cama (m, cada uno) se puede proponer.
export const BED_REACH = 3.5;

// Las que el otro tiene que aceptar (Jorge, 26 nov). Cargar (solo Él) y tumbar (solo Ella) salen directo.
// Tumbarlo también se le puede pedir a ella («Que me tumbe», Jorge 27 nov: para probarlo desde él); ella lo hace directo.
export const PROPOSED_TOGETHER = ['beso', 'manos', 'abrazo', 'picnic', 'cama', 'fogata', 'farolitos', 'regazo', 'tumbar', 'sentados'] as const;
export type ProposedTogether = (typeof PROPOSED_TOGETHER)[number];
export const isTogetherEnabled = (kind: TogetherKind) => kind !== 'farolitos' || FEATURES.farolitos;
export const isProposedTogether = (kind: string): kind is ProposedTogether => (PROPOSED_TOGETHER as readonly string[]).includes(kind);

// De pie, de frente (Jorge, 27 nov): del beso quedan tomados de las dos manos, y de las manos (o del abrazo) se pasa al
// beso o al abrazo sin soltarse, en el mismo lugar y con la misma cámara.
export const STANDING_TOGETHER = ['manos', 'beso', 'abrazo'] as const;
export const isStandingTogether = (kind: string | undefined) => (STANDING_TOGETHER as readonly string[]).includes(kind ?? '');
export const canChainTogether = (current: Together | null | undefined, next: TogetherKind) =>
  !!current && ((next === 'regazo' && ['sentados', 'fogata'].includes(current.kind)) || (current.kind === 'regazo' && next === 'sentados' && !!current.seating) || current.kind !== next && current.kind !== 'beso' && isStandingTogether(current.kind) && isStandingTogether(next));

// A qué distancia (m, entre los dos) se puede empezar cada una. *borrador*
export const TOGETHER_REACH: Record<TogetherKind, number> = { beso: 3, manos: 3, abrazo: 3, picnic: 3, cargar: 1.5, tumbar: 2.2, cama: 4, fogata: 5, farolitos: 3, regazo: 4, sentados: 5 };
// A qué distancia de la fogata (m, cada uno) se puede proponer.
export const FIRE_REACH = 4.5;
// Sentados en el tronco: a cada lado del medio (m).
// (Bien juntitos: Jorge, 27 nov.)
export const FIRE_SEAT_SIDE = 0.24;
// Las que terminan solas (s). El resto, hasta que alguien se mueve o la suelta.
export const TOGETHER_SECONDS: Partial<Record<TogetherKind, number>> = { beso: DANCE_KISS_SECONDS, tumbar: 8.5 };
// Antelación del inicio, para que empiece a la vez en los dos teléfonos (ms).
export const TOGETHER_LEAD_MS = 300;
// Cargarla conserva la misma respuesta del joystick, caminando y corriendo.
// Cuánto hay que mover el joystick para levantarse de un abrazo, del picnic o de la cama (0–1), y por cuánto tiempo.
export const LEAVE_MOVE = 0.45;
export const LEAVE_HOLD_S = 0.25;
// Tumbado, él no se puede levantar antes de esto (s): primero los besos.
export const TUMBAR_LOCK_S = 3;

// Distancia entre los dos de pie, de frente (m, entre los pies). *borrador*: se ajusta mirando las poses.
export const FACE_GAP: Partial<Record<TogetherKind, number>> = { beso: 0.34, abrazo: 0.28 };
// En sus piernas (Jorge, 27 nov): cuánto más adelante que la cadera de él queda la de ella (m), y al levantarse, dónde
// queda cada uno de pie delante del sofá.
export const LAP_AHEAD = 0.3;
export function lapExit(t: Pick<Together, 'x' | 'z' | 'yaw'>, seat: 0 | 1): { pos: Vec2; yaw: number } {
  const f = forward(t.yaw);
  const l = left(t.yaw);
  const side = seat === 0 ? 0.35 : -0.35;
  return { pos: { x: t.x + f.x * 0.85 + l.x * side, z: t.z + f.z * 0.85 + l.z * side }, yaw: t.yaw };
}
// Al levantarse después de que ella lo tumba (Jorge, 27 nov: «solo nos deslizamos a nuestras posiciones»): él queda de
// pie donde tenía la cadera (detrás de sus pies, mirando hacia ellos) y ella a su lado, mirándolo.
export function tackleExit(t: Pick<Together, 'x' | 'z' | 'yaw'>, seat: 0 | 1): { pos: Vec2; yaw: number } {
  const f = forward(t.yaw);
  const l = left(t.yaw);
  const pos = { x: t.x - f.x * 0.75, z: t.z - f.z * 0.75 };
  if (seat === 0) return { pos, yaw: t.yaw };
  return { pos: { x: pos.x + l.x * 0.75, z: pos.z + l.z * 0.75 }, yaw: t.yaw - Math.PI / 2 };
}
// Las variantes del picnic (Jorge, 27 nov): sentados (al terminar de extender la manta), comiendo sándwiches sentados,
// y acostados.
export const PICNIC_SIT = 0;
export const PICNIC_MEAL = 1;
export const PICNIC_LIE = 2;
// Picnic: cada uno a este lado del centro de la manta (m).
export const PICNIC_SIDE = 0.24;

const forward = (yaw: number): Vec2 => ({ x: Math.sin(yaw), z: Math.cos(yaw) });
const left = (yaw: number): Vec2 => ({ x: Math.cos(yaw), z: -Math.sin(yaw) });

/** Dónde queda el cuerpo de cada uno (0 Él, 1 Ella) y hacia dónde mira, en las que no se camina. */
export function arrangement(t: Together, seat: 0 | 1): { pos: Vec2; yaw: number } {
  const f = forward(t.yaw);
  const l = left(t.yaw);
  const sign = seat === 0 ? -1 : 1;
  switch (t.kind) {
    case 'beso':
    case 'manos':
    case 'abrazo': {
      const half = (t.kind === 'manos' ? HOLD_GAP : FACE_GAP[t.kind] ?? 0.3) / 2;
      return { pos: { x: t.x + f.x * half * sign, z: t.z + f.z * half * sign }, yaw: seat === 0 ? t.yaw : t.yaw + Math.PI };
    }
    case 'picnic':
      // Lado a lado: él a la izquierda de la manta (mirando hacia donde quedan los pies), ella a la derecha.
      return { pos: { x: t.x - l.x * PICNIC_SIDE * sign, z: t.z - l.z * PICNIC_SIDE * sign }, yaw: t.yaw };
    case 'tumbar':
      return { pos: { x: t.x, z: t.z }, yaw: seat === 0 ? t.yaw : t.yaw + Math.PI };
    case 'farolitos':
      // Lado a lado, mirando hacia adelante (él a la izquierda), cada uno con su farolito en las manos.
      return { pos: { x: t.x + l.x * 0.32 * -sign, z: t.z + l.z * 0.32 * -sign }, yaw: t.yaw };
    case 'fogata':
      // Sentados en el tronco, lado a lado (él a la izquierda), mirando al fuego.
      return { pos: { x: t.x + l.x * FIRE_SEAT_SIDE * -sign, z: t.z + l.z * FIRE_SEAT_SIDE * -sign }, yaw: t.yaw };
    case 'sentados':
      // Sin asiento (el estudio de poses): él a la izquierda y ella a su derecha, como en los bancos (shared/seating.ts).
      return t.seating ? { pos: { x: t.seating.spots[seat].x, z: t.seating.spots[seat].z }, yaw: t.seating.spots[seat].yaw } : { pos: { x: t.x - l.x * .22 * sign, z: t.z - l.z * .22 * sign }, yaw: t.yaw };
    case 'regazo':
      // En el sofá del fuego (el ancla: la cadera de él): él sentado, ella en sus piernas.
      return { pos: seat === 0 ? { x: t.x, z: t.z } : { x: t.x + f.x * LAP_AHEAD, z: t.z + f.z * LAP_AHEAD }, yaw: seat === 0 ? t.yaw : t.yaw + Math.PI / 2 };
    case 'cama':
      // En la cama (el ancla es la cama): cada uno en su mitad.
      return { pos: { x: t.x - l.x * 0.3 * sign, z: t.z - l.z * 0.3 * sign }, yaw: t.yaw };
    default:
      return { pos: { x: t.x, z: t.z }, yaw: t.yaw };
  }
}

/** Un cuadro de la simulación con una interacción en curso: los cuerpos quedan en su lugar o, cargándola, ella va con él. */
export function stepTogether(t: Together, bodies: [BodyState, BodyState], inputs: readonly [BodyInput, BodyInput], maxSpeed: number, dt: number, now = performance.now()) {
  for (const body of bodies) {
    body.seat = null;
    body.cuddling = false;
    body.offering = false;
  }
  if (t.approach && now < t.startedAt) {
    bodies.forEach((body, i) => { const sample = sampleApproach(t.approach!, i as 0 | 1, (now - t.startedAt) / 1000 + t.approach!.duration); body.pos = sample.pos; body.yaw = sample.yaw; body.speed = sample.speed; body.vel = { x: Math.sin(sample.yaw) * sample.speed, z: Math.cos(sample.yaw) * sample.speed }; });
    return;
  }
  if (t.kind !== 'cargar') {
    bodies.forEach((body, i) => {
      const { pos, yaw } = arrangement(t, i as 0 | 1);
      body.pos = { ...pos };
      body.yaw = yaw;
      body.vel = { x: 0, z: 0 };
      body.speed = 0;
    });
    return;
  }
  const [el, ella] = bodies;
  const { move } = inputs[0];
  const scale = movementScale(move, maxSpeed);
  const blend = 1 - Math.exp(-8 * dt);
  el.vel.x += (move.x * scale - el.vel.x) * blend;
  el.vel.z += (move.z * scale - el.vel.z) * blend;
  el.pos.x += el.vel.x * dt;
  el.pos.z += el.vel.z * dt;
  carried(el, ella);
}

// Ella, en brazos: donde está él, mirando hacia donde mira él.
export function carried(el: BodyState, ella: BodyState) {
  ella.pos = { ...el.pos };
  ella.yaw = el.yaw;
  ella.vel = { ...el.vel };
  ella.speed = 0;
}

/**
 * Al bajarla (Jorge, 27 nov: «debería caer en el lugar, pero caer parada»): queda de pie justo delante de él, mirándolo,
 * y ahí se queda aunque él siga caminando.
 */
export const CARRY_DROP_AHEAD = 0.55;
export function carryDrop(el: BodyState): { pos: Vec2; yaw: number } {
  const f = forward(el.yaw);
  return { pos: { x: el.pos.x + f.x * CARRY_DROP_AHEAD, z: el.pos.z + f.z * CARRY_DROP_AHEAD }, yaw: el.yaw + Math.PI };
}

/** El ancla al empezar: entre los dos, mirando él hacia ella (o, de picnic y cargándola, hacia donde ya mira él). */
export function togetherAnchor(kind: TogetherKind, el: BodyState, ella: BodyState): { x: number; z: number; yaw: number } {
  const dx = ella.pos.x - el.pos.x;
  const dz = ella.pos.z - el.pos.z;
  const toward = Math.hypot(dx, dz) > 0.05 ? Math.atan2(dx, dz) : el.yaw;
  if (kind === 'picnic') return { x: (el.pos.x + ella.pos.x) / 2, z: (el.pos.z + ella.pos.z) / 2, yaw: el.yaw };
  if (kind === 'cargar') return { x: el.pos.x, z: el.pos.z, yaw: el.yaw };
  // Los farolitos: entre los dos, mirando hacia donde mira él (los dos hacia el mismo lado).
  if (kind === 'farolitos') return { x: (el.pos.x + ella.pos.x) / 2, z: (el.pos.z + ella.pos.z) / 2, yaw: el.yaw };
  // Ella corre hacia él y lo tumba donde está: mirándola a ella.
  if (kind === 'tumbar') return { x: el.pos.x, z: el.pos.z, yaw: toward };
  return { x: (el.pos.x + ella.pos.x) / 2, z: (el.pos.z + ella.pos.z) / 2, yaw: toward };
}
