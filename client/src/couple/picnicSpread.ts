import { Quaternion, Vector3 } from 'three';
import type { Together } from '@shared/together.ts';
import type { BodyPose, CharacterRig } from '../characters/CharacterRig';

/**
 * Antes de acostarse en el picnic, los dos extienden la manta (Jorge, 27 nov: «que la transición al picnic sea mucho
 * más humana. No que el picnic sencillamente aparezca»): cada uno a un lado, la toman de su borde, la sacuden para
 * abrirla, se infla con el aire y la bajan agachándose hasta el pasto. Después se sientan y se recuestan (picnicEntry).
 * Lo comparten el dibujo de la manta (PicnicBlanket.tsx) y las poses (together.ts). *borrador*: los tiempos.
 */
export const PICNIC_SPREAD_S = 2.4;
// Medio ancho de la manta (m): los bordes que sostiene cada uno. Y dónde se para cada uno (desde el medio).
const HALF_WIDTH = 0.85;
const STAND = 1.08;
// Dónde la sostienen a lo largo del borde (m, desde el medio), y a qué altura (m).
const HOLD_ALONG = 0.32;
const HOLD_HEIGHT = 0.85;

const smooth = (x: number) => {
  const t = Math.min(Math.max(x, 0), 1);
  return t * t * (3 - 2 * t);
};

/** La manta en un momento (s desde que empieza): altura, cuánto está abierta (0 doblada, 1 entera) y el inflado del medio. */
export function blanketState(time: number) {
  const open = 0.2 + 0.8 * smooth((time - 0.25) / 0.6);
  let height: number;
  if (time < 0.85) height = HOLD_HEIGHT;
  else if (time < 1.3) height = HOLD_HEIGHT + 0.22 * smooth((time - 0.85) / 0.45);
  else height = HOLD_HEIGHT + 0.22 - (HOLD_HEIGHT + 0.22 - 0.01) * smooth((time - 1.3) / 0.85);
  // Sostenida de los bordes cuelga un poco del medio; al sacudirla se infla, y al caer se aplana.
  const sag = -0.14 * (1 - smooth((time - 0.75) / 0.25));
  const puff = 0.32 * Math.sin(Math.PI * smooth((time - 0.8) / 1.35)) * (1 - smooth((time - 1.95) / 0.3));
  return { height, open, bulge: sag + puff };
}

// El lado de cada uno: él hacia la izquierda del ancla (+l), ella hacia la derecha (como en el picnic acostados).
const sideOf = (seat: number) => (seat === 0 ? 1 : -1);

/** Dónde está parado cada uno mientras extienden la manta: a su lado, mirando hacia el otro. */
export function spreadRoot(t: Together, seat: number, ground: number) {
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const side = sideOf(seat);
  const pos = new Vector3(t.x, ground, t.z).addScaledVector(l, side * STAND);
  const toward = l.clone().multiplyScalar(-side);
  return { pos, quat: new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), Math.atan2(toward.x, toward.z)) };
}

/** Cuánto se agachan para bajarla (0–1). */
const crouchAt = (time: number) => smooth((time - 1.45) / 0.55) * (1 - smooth((time - 2.1) / 0.3));

/** La pose del cuerpo: de pie, sacudiendo un poco al abrirla, y agachados al bajarla. */
export function spreadPose(time: number): BodyPose {
  const k = crouchAt(time);
  const shake = Math.sin(time * 14) * 4 * (1 - smooth((time - 0.9) / 0.2)) * smooth(time / 0.3);
  return {
    hips: [0, -0.22 * k, 0],
    bones: { Spine: [28 * k + shake, 0, 0], Chest: [10 * k, 0, 0], Head: [10 - 8 * k, 0, 0], LeftUpperLeg: [-45 * k, 0, 0], RightUpperLeg: [-45 * k, 0, 0], LeftLowerLeg: [80 * k, 0, 0], RightLowerLeg: [80 * k, 0, 0] },
  };
}

/** Las manos en el borde de la manta (mientras la sostienen); se sueltan cuando ya está casi en el pasto. */
export function spreadArms(rigs: readonly [CharacterRig, CharacterRig], t: Together, time: number, ground: number) {
  const f = new Vector3(Math.sin(t.yaw), 0, Math.cos(t.yaw));
  const l = new Vector3(Math.cos(t.yaw), 0, -Math.sin(t.yaw));
  const { height } = blanketState(time);
  const hold = 1 - smooth((time - 1.95) / 0.25);
  rigs.forEach((rig, seat) => {
    const side = sideOf(seat);
    const edge = new Vector3(t.x, ground + Math.max(height, 0.32), t.z).addScaledVector(l, side * (HALF_WIDTH - 0.04));
    // La mano izquierda y la derecha, cada una de su lado (mirando hacia el otro, la izquierda de él queda hacia +f).
    for (const [hand, along] of [['Left', side], ['Right', -side]] as const) {
      const at = edge.clone().addScaledVector(f, along * HOLD_ALONG);
      rig.setArmGoal(hand, at, hold, 'relaxed', new Vector3(0, -1, 0), { curl: 70 });
    }
  });
}
