import type { Obstacle } from '../simulation.ts';
import type { Item } from './types.ts';

/**
 * La cabaña (JU-31, CV-40 a CV-43; antes la casita de SC-29): medidas que comparten el dibujo, los choques y la cámara.
 * De troncos, grande, con la puerta al frente (+z local, hacia donde mira su `r`) y un porche techado delante. Adentro,
 * una sala grande (con la chimenea a la izquierda y la cocinita al fondo) y el dormitorio en el rincón del fondo a la
 * derecha, separado por dos tabiques con su puerta.
 */
export const COTTAGE = {
  // Por fuera (m, con escala 1).
  width: 14,
  depth: 10.5,
  wall: 0.3,
  height: 3.2,
  // El hueco de la puerta de entrada.
  door: 1.9,
  // El porche: cuánto sale hacia adelante, y su altura (el piso de tablas).
  porch: 3.0,
  porchFloor: 0.08,
};

// El dormitorio: el rincón de atrás a la derecha, desde x = `fromX` y hasta z = `toZ` (locales); los tabiques tienen una
// puerta de `door` m centrada en `doorX` (en el que va de lado a lado).
export const BEDROOM = { fromX: 1.1, toZ: -0.25, door: 2.4, doorX: 3.85, wall: 0.14 };
// La cama de los dos (SC-25, JU-32): en el dormitorio, con la cabecera contra la pared de atrás.
export const BED_AT = { x: 4.05, z: -COTTAGE.depth / 2 + COTTAGE.wall + 0.12 + 1.35 };
// El cofre de las notitas (adentro, junto a la ventana del frente a la derecha) y el buzón (afuera, junto al porche).
export const CHEST_AT = { x: 3.6, z: COTTAGE.depth / 2 - COTTAGE.wall - 0.45 };
export const MAILBOX_AT = { x: 4.2, z: COTTAGE.depth / 2 + COTTAGE.porch + 1.2 };
// La chimenea (en la pared izquierda, z del centro) y la cocinita (al fondo a la izquierda).
export const HEARTH = { z: 0, width: 1.9, depth: 0.7, height: 1.25 };
export const KITCHEN = { x: -COTTAGE.width / 2 + COTTAGE.wall + 1.5, z: -COTTAGE.depth / 2 + COTTAGE.wall + 0.32, width: 2.6, depth: 0.6 };
// La fogata (JU-62): delante del porche, a la izquierda; el tronco para sentarse, del otro lado del fuego, mirando hacia
// el fuego y la cabaña.
export const FIRE_AT = { x: -9.3, z: COTTAGE.depth / 2 + COTTAGE.porch + .5 };
export const FIRE_BENCH = { x: FIRE_AT.x, z: FIRE_AT.z + 1.35, half: 0.85 };

// Tres parcelas al costado derecho, con un pasillo entre el jardín y la casa.
export const SIDE_GARDEN = { x: COTTAGE.width / 2 + 2.4, zs: [-1.8, 0, 1.8], width: 1.25, length: 1.3, height: .28 };
export const REAR_BENCH = { x: 0, z: -COTTAGE.depth / 2 - .95 };

// La sala (Jorge, 27 nov: «mueve los sofás y crea uno junto a la chimenea donde me pueda sentar a mi novia en mis
// piernas»): el sofá del fuego, mirando a la chimenea, y otro en L contra la pared del frente, con una mesita entre los
// dos. x, z: donde queda la cadera de quien se sienta (al medio del sofá); yaw: hacia dónde mira (local).
export const LAP_SOFA = { x: -3.85, z: 0, yaw: -Math.PI / 2 };
export const SIDE_SOFA = { x: -5.2, z: 4.12, yaw: Math.PI };
// La mesita de las tazas, centrada delante del sofá de la pared del frente (Jorge, 27 nov).
export const TEA_TABLE = { x: SIDE_SOFA.x, z: 3.0 };
// Sofá: largo, y desde la cadera hasta la cara del respaldo (m).
export const SOFA = { length: 2.0, back: 0.24, seat: 0.42 };
// A qué distancia del sofá del fuego (m, cada uno) se puede proponer «En mis piernas».
export const LAP_REACH = 3.5;
export const JUKEBOX_AT = { x: 6.25, z: 2.5, yaw: -Math.PI / 2 };
export function jukeboxSpot(house: Item) { return { ...toWorld(house, JUKEBOX_AT.x, JUKEBOX_AT.z), yaw: house.r + JUKEBOX_AT.yaw }; }
/** El sofá del fuego, en el mundo: la cadera de él al sentarse y hacia dónde mira. */
export function lapSofa(house: Item) {
  return { ...toWorld(house, LAP_SOFA.x, LAP_SOFA.z), yaw: house.r + LAP_SOFA.yaw };
}

// Del espacio de la cosa (local) al mundo: como el resto del jardín, (lx, lz) girado por `r`.
export function toWorld(item: Item, lx: number, lz: number) {
  const cos = Math.cos(item.r);
  const sin = Math.sin(item.r);
  return { x: item.x + (lx * cos + lz * sin) * item.s, z: item.z + (-lx * sin + lz * cos) * item.s };
}

/**
 * Las paredes, como cajas para chocar: atrás, a los lados, el frente partido por la puerta, los dos tabiques del
 * dormitorio (con su puerta), y los postes y barandas del porche (que se entra por la escalera del medio).
 */
export function cottageWalls(item: Item): Obstacle[] {
  const { width, depth, wall, door, porch } = COTTAGE;
  const hw = width / 2;
  const hd = depth / 2;
  const s = item.s;
  const box = (lx: number, lz: number, halfWidth: number, halfDepth: number): Obstacle => {
    const at = toWorld(item, lx, lz);
    return { kind: 'box', x: at.x, z: at.z, halfWidth: halfWidth * s, halfDepth: halfDepth * s, angle: item.r };
  };
  const side = (width - door) / 4;
  const { fromX, toZ, door: inner, doorX, wall: thin } = BEDROOM;
  // El tabique de lado a lado (a lo largo de x, en z = toZ) con su puerta.
  const leftOfDoor = doorX - inner / 2 - fromX;
  const rightOfDoor = hw - wall - (doorX + inner / 2);
  const posts: Obstacle[] = [-hw + 0.2, -1.6, 1.6, hw - 0.2].map((lx) => {
    const at = toWorld(item, lx, hd + porch - 0.15);
    return { kind: 'circle', x: at.x, z: at.z, radius: 0.14 * s };
  });
  return [
    box(0, -hd + wall / 2, hw, wall / 2),
    box(-hw + wall / 2, 0, wall / 2, hd),
    box(hw - wall / 2, 0, wall / 2, hd),
    box(-hw + side, hd - wall / 2, side, wall / 2),
    box(hw - side, hd - wall / 2, side, wall / 2),
    box(fromX + leftOfDoor / 2, toZ, leftOfDoor / 2, thin / 2),
    box(hw - wall - rightOfDoor / 2, toZ, rightOfDoor / 2, thin / 2),
    box(fromX, (-hd + wall + toZ) / 2, thin / 2, (toZ - (-hd + wall)) / 2),
    // Las barandas del porche a los costados y al frente (dejando la escalera del medio).
    box(-hw + 0.05, hd + porch / 2, 0.06, porch / 2),
    box(hw - 0.05, hd + porch / 2, 0.06, porch / 2),
    box(-hw / 2 - 0.8, hd + porch - 0.12, hw / 2 - 0.8, 0.06),
    box(hw / 2 + 0.8, hd + porch - 0.12, hw / 2 - 0.8, 0.06),
    ...posts,
    // La chimenea: el hogar adentro y el tiro por fuera (Jorge, 27 nov: «Puedo atravesar la chimenea»). La cocinita.
    box(-hw + wall + HEARTH.depth / 2, HEARTH.z, HEARTH.depth / 2, HEARTH.width / 2),
    box(-hw - 0.42, HEARTH.z, 0.45, 0.55),
    box(KITCHEN.x, KITCHEN.z, KITCHEN.width / 2, KITCHEN.depth / 2),
    // Los sofás de la sala y la mesita. Sus asientos se añaden en worldCollision.
    box(LAP_SOFA.x + 0.12, LAP_SOFA.z, 0.48, SOFA.length / 2 + 0.12),
    box(SIDE_SOFA.x, SIDE_SOFA.z - 0.12, SOFA.length / 2 + 0.12, 0.48),
    box(TEA_TABLE.x, TEA_TABLE.z, 0.36, 0.36),
    box(JUKEBOX_AT.x, JUKEBOX_AT.z, .26, .5),
    box(4, 2.3, 0.8, 0.8),
    box(4, 1.18, 0.77, 0.2),
    box(4, 3.42, 0.77, 0.2),
    box(-4.4, hd + porch / 2, 1.13, 0.34),
    box(REAR_BENCH.x, REAR_BENCH.z, 1.12, .32),
    ...SIDE_GARDEN.zs.map(z => box(SIDE_GARDEN.x, z, SIDE_GARDEN.width / 2, SIDE_GARDEN.length / 2)),
    // La fogata (su anillo de piedras) y el tronco para sentarse.
    (() => {
      const at = toWorld(item, FIRE_AT.x, FIRE_AT.z);
      return { kind: 'circle', x: at.x, z: at.z, radius: 0.6 * s } as Obstacle;
    })(),
    box(FIRE_BENCH.x, FIRE_BENCH.z + 0.05, FIRE_BENCH.half, 0.18),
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
export const BED = { width: 2.35, length: 2.7, mattress: 0.55 };
export function bedSpots(item: Item) {
  return [-1, 1].map((side) => {
    const at = toWorld(item, side * 0.38, BED.length / 2 - 0.25);
    return { x: at.x, z: at.z, yaw: item.r, lie: true };
  });
}

/** Safe places to stand after resting: beside the bed, never inside its collision box. */
export function bedExit(bed: Item, seat: 0 | 1) {
  return toWorld(bed, (seat === 0 ? -1 : 1) * (BED.width / 2 + 0.5), 0.45);
}

/** Los asientos de la casa: los dos sofás de la sala, los bancos del desayuno y el del porche. */
export function cabinBenches(house: Item) {
  return [
    ...[LAP_SOFA, SIDE_SOFA].map(sofa => ({ ...toWorld(house, sofa.x, sofa.z), r: house.r + sofa.yaw, ...(sofa === SIDE_SOFA ? { exitSideways: true, exitSide: -1 as const } : {}) })),
    ...[-1, 1].map(side => ({ ...toWorld(house, 4, 2.3 + side * 1.12), r: house.r + (side === 1 ? Math.PI : 0), exitSideways: true })),
    { ...toWorld(house, -4.4, COTTAGE.depth / 2 + COTTAGE.porch / 2), r: house.r },
    { ...toWorld(house, REAR_BENCH.x, REAR_BENCH.z), r: house.r + Math.PI, standForward: .8 * house.s },
  ];
}
