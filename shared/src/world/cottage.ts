import type { Obstacle } from '../simulation.ts';
import type { Item } from './types.ts';

/**
 * La casita (SC-29, SC-29a): medidas que comparten el dibujo, los choques y la cámara. Más amplia que una casa real
 * (para que entren los dos y se camine cómodo), con la puerta al frente (+z local, hacia donde mira su `r`).
 */
export const COTTAGE = {
  // Por fuera (m, con escala 1).
  width: 8,
  depth: 7,
  wall: 0.3,
  height: 2.7,
  // El hueco de la puerta.
  door: 1.8,
};

// Del espacio de la cosa (local) al mundo: como el resto del jardín, (lx, lz) girado por `r`.
export function toWorld(item: Item, lx: number, lz: number) {
  const cos = Math.cos(item.r);
  const sin = Math.sin(item.r);
  return { x: item.x + (lx * cos + lz * sin) * item.s, z: item.z + (-lx * sin + lz * cos) * item.s };
}

/** Las paredes, como cajas para chocar: atrás, a los lados, y el frente partido por la puerta. */
export function cottageWalls(item: Item): Obstacle[] {
  const { width, depth, wall, door } = COTTAGE;
  const hw = width / 2;
  const hd = depth / 2;
  const s = item.s;
  const box = (lx: number, lz: number, halfWidth: number, halfDepth: number): Obstacle => {
    const at = toWorld(item, lx, lz);
    return { kind: 'box', x: at.x, z: at.z, halfWidth: halfWidth * s, halfDepth: halfDepth * s, angle: item.r };
  };
  const side = (width - door) / 4;
  return [
    box(0, -hd + wall / 2, hw, wall / 2),
    box(-hw + wall / 2, 0, wall / 2, hd),
    box(hw - wall / 2, 0, wall / 2, hd),
    box(-hw + side, hd - wall / 2, side, wall / 2),
    box(hw - side, hd - wall / 2, side, wall / 2),
  ];
}

/** El cuarto de adentro (para la cámara): centro, mitades y giro. */
export type Room = { x: number; z: number; halfWidth: number; halfDepth: number; angle: number };
export function cottageRoom(item: Item): Room {
  const { width, depth, wall } = COTTAGE;
  return { x: item.x, z: item.z, halfWidth: (width / 2 - wall) * item.s, halfDepth: (depth / 2 - wall) * item.s, angle: item.r };
}

/** Dónde queda un punto en el cuarto (coordenadas locales), para saber si está adentro y para acotar la cámara. */
export function roomLocal(room: Room, x: number, z: number) {
  const cos = Math.cos(room.angle);
  const sin = Math.sin(room.angle);
  const wx = x - room.x;
  const wz = z - room.z;
  return { lx: wx * cos - wz * sin, lz: wx * sin + wz * cos };
}

export function insideRoom(room: Room, x: number, z: number, margin = 0) {
  const { lx, lz } = roomLocal(room, x, z);
  return Math.abs(lx) < room.halfWidth - margin && Math.abs(lz) < room.halfDepth - margin;
}

export function clampToRoom(room: Room, x: number, z: number, margin: number) {
  const { lx, lz } = roomLocal(room, x, z);
  const cx = Math.max(-room.halfWidth + margin, Math.min(room.halfWidth - margin, lx));
  const cz = Math.max(-room.halfDepth + margin, Math.min(room.halfDepth - margin, lz));
  const cos = Math.cos(room.angle);
  const sin = Math.sin(room.angle);
  return { x: room.x + cx * cos + cz * sin, z: room.z - cx * sin + cz * cos };
}

/**
 * La cama de los dos (SC-25): 1,7 × 2,1 m, la cabecera atrás (−z local). Dos lugares para acostarse, lado a lado; el
 * cuerpo se ubica en los pies y se acuesta hacia la cabecera.
 */
export const BED = { width: 1.7, length: 2.1, mattress: 0.55 };
export function bedSpots(item: Item) {
  return [-1, 1].map((side) => {
    const at = toWorld(item, side * 0.38, BED.length / 2 - 0.25);
    return { x: at.x, z: at.z, yaw: item.r, lie: true };
  });
}
