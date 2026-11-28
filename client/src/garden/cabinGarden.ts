import { BoxGeometry, ConeGeometry, CylinderGeometry, Quaternion, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { COTTAGE, REAR_BENCH, SIDE_GARDEN } from '@shared/world/cottage.ts';
import type { Random } from '@shared/random.ts';
import { piece, place } from './assets';

const WOOD = '#966e50', EDGE = '#ba9571', SOIL = '#55483f';
const SAGE = '#759578', DARK_LEAF = '#4e785f', ROSE = '#d99bb0', CREAM = '#f1d9b1', LAVENDER = '#ac9ab9';
const UP = new Vector3(0, 1, 0);

/** Decoración baja y pegada a las paredes; entrada, asiento y pasos laterales quedan libres. */
export function cabinGarden(random: Random): BufferGeometry[] {
  const pieces: BufferGeometry[] = [];
  const hw = COTTAGE.width / 2, hd = COTTAGE.depth / 2, front = hd + COTTAGE.porch;
  const box = (w: number, h: number, d: number, color: string, x: number, y: number, z: number) =>
    pieces.push(place(piece(new BoxGeometry(w, h, d), color, random), x, y, z));
  const ball = (r: number, color: string, x: number, y: number, z: number, scale?: Vector3) =>
    pieces.push(place(piece(new SphereGeometry(r, r < .08 ? 4 : 5, r < .08 ? 2 : 3), color, random), x, y, z, undefined, scale));
  const rod = (a: Vector3, b: Vector3, radius: number, color: string) => {
    const direction = b.clone().sub(a), middle = a.clone().add(b).multiplyScalar(.5);
    pieces.push(place(piece(new CylinderGeometry(radius, radius, direction.length(), 4, 1, true), color, random), middle.x, middle.y, middle.z, new Quaternion().setFromUnitVectors(UP, direction.normalize())));
  };
  const sprig = (x: number, y: number, z: number, flower: string, tall = false) => {
    for (const side of [-1, 1]) {
      pieces.push(place(piece(new ConeGeometry(.12, .23, 4, 1, true), side < 0 ? SAGE : DARK_LEAF, random), x + side * .055, y + .1, z, undefined, new Vector3(1, 1, .7)));
      const top = y + (tall ? .37 : .23) + random() * .05;
      rod(new Vector3(x + side * .055, y + .1, z), new Vector3(x + side * .08, top, z), .012, DARK_LEAF);
      ball(tall ? .045 : .067, flower, x + side * .08, top, z, tall ? new Vector3(1, 2, 1) : undefined);
    }
  };

  // Jardineras de cedro por fuera de la baranda, por debajo de la vista de quienes están sentados.
  for (const side of [-1, 1]) {
    const x = side * 4.4, z = front + .1;
    box(1.65, .24, .28, WOOD, x, .51, z);
    box(1.7, .045, .32, EDGE, x, .65, z);
    box(1.52, .018, .23, SOIL, x, .676, z);
    for (const dx of [-.55, .55]) box(.045, .22, .3, EDGE, x + dx, .52, z);
    for (let i = 0; i < 6; i++) sprig(x - .63 + i * .25, .68, z, i % 3 === 0 ? CREAM : ROSE);
  }

  // Dos cestas en las esquinas, con hojas que caen y cuerdas hasta la viga.
  for (const side of [-1, 1]) {
    const x = side * 6.12, z = front - .48, y = 1.94;
    pieces.push(place(piece(new CylinderGeometry(.25, .18, .23, 7), '#b58e69', random), x, y, z));
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      rod(new Vector3(x + Math.cos(a) * .22, y + .1, z + Math.sin(a) * .22), new Vector3(x, 2.78, z), .012, '#d9c6a0');
    }
    for (let i = 0; i < 6; i++) {
      const a = i * Math.PI * 2 / 6;
      ball(.16, i % 2 ? SAGE : DARK_LEAF, x + Math.cos(a) * .17, y + .14, z + Math.sin(a) * .17, new Vector3(1.1, .7, 1.1));
      if (i % 2 === 0) {
        ball(.095, DARK_LEAF, x + Math.cos(a) * .28, y - .06, z + Math.sin(a) * .28, new Vector3(.8, 1.8, .8));
        ball(.052, CREAM, x + Math.cos(a) * .22, y + .22, z + Math.sin(a) * .22);
      }
    }
  }

  // Una alfombra tejida bajo los pies del asiento, con el pasillo central despejado.
  box(2.85, .012, 1.4, '#b89175', -4.4, .09, hd + 1.93);
  box(2.65, .006, 1.22, '#d9c8a7', -4.4, .101, hd + 1.93);
  for (let i = 0; i < 10; i++) box(2.54, .004, .027, i % 3 ? '#ba9d7f' : '#81947c', -4.4, .106, hd + 1.4 + i * .12);

  // Una repisa estrecha con hierbas, en la mitad libre del pórtico y dentro del margen de la pared.
  box(1.45, .07, .19, WOOD, 4.65, .83, hd + .06);
  for (const x of [4.07, 5.23]) box(.055, .22, .13, EDGE, x, .71, hd + .025);
  for (const [i, x] of [4.22, 4.7, 5.12].entries()) {
    pieces.push(place(piece(new CylinderGeometry(.11, .085, .18, 6), i === 1 ? '#d3b393' : '#8ea59a', random), x, .96, hd + .08));
    sprig(x, 1.06, hd + .08, i === 1 ? CREAM : LAVENDER, i === 2);
  }

  // Arriates estrechos junto a los zócalos. El centro se reserva para la chimenea.
  for (const side of [-1, 1]) for (const z of [-2.75, 2.75]) {
    const x = side * (hw + .36);
    box(.52, .08, 2.95, SOIL, x, .015, z);
    box(.06, .1, 3.05, '#b0a28d', side * (hw + .63), .025, z);
    for (const end of [-1, 1]) box(.55, .1, .065, '#b0a28d', x, .025, z + end * 1.49);
    for (let i = 0; i < 6; i++) sprig(x + Math.sin(i * 2.4) * .07, .06, z - 1.18 + i * .47, i % 3 === 0 ? ROSE : LAVENDER, i % 3 !== 0);
  }

  // Celosías con enredaderas en los paños libres: al costado de la chimenea y entre las ventanas derechas.
  for (const side of [-1, 1]) {
    const x = side * (hw + .07), z = side < 0 ? -4.25 : 0;
    for (const dz of [-.4, .4]) box(.055, 1.95, .055, WOOD, x, 1.02, z + dz);
    for (let i = 0; i < 6; i++) box(.04, .035, .88, EDGE, x, .3 + i * .3, z);
    for (let i = 0; i < 8; i++) {
      const at = z + Math.sin(i * 1.1) * .3, y = .3 + i * .21;
      if (i > 0) rod(new Vector3(x + side * .035, y - .21, z + Math.sin((i - 1) * 1.1) * .3), new Vector3(x + side * .035, y, at), .018, DARK_LEAF);
      ball(.12, i % 2 ? SAGE : DARK_LEAF, x + side * .06, y, at, new Vector3(.45, 1, 1.35));
      if (i % 3 === 1) ball(.065, i % 2 ? ROSE : CREAM, x + side * .12, y + .06, at);
    }
  }
  // Detrás: un banco real para dos, un pequeño patio y flores bajo las ventanas.
  const rz = REAR_BENCH.z;
  box(3.3, .025, 1.7, '#a49b8d', 0, .015, rz - .18);
  for (let i = 0; i < 7; i++) box(.43, .012, 1.55, i % 2 ? '#b9ae9b' : '#c4baa6', -1.4 + i * .47, .034, rz - .18);
  box(2.24, .12, .58, WOOD, 0, .31, rz);
  box(2.14, .1, .53, '#9aa892', 0, .42, rz);
  box(2.24, .48, .09, WOOD, 0, .72, rz + .3);
  for (const side of [-1, 1]) {
    box(.09, .3, .48, WOOD, side * .91, .15, rz);
    box(.1, .33, .65, EDGE, side * 1.08, .57, rz);
    ball(.17, side < 0 ? '#c9a28c' : '#d2c4a0', side * .84, .65, rz + .12, new Vector3(1, 1, .4));
  }
  for (const x of [-3.2, 4.05]) {
    box(1.7, .22, .3, WOOD, x, .24, -hd - .22);
    box(1.75, .04, .33, EDGE, x, .37, -hd - .22);
    box(1.58, .015, .24, SOIL, x, .4, -hd - .22);
    for (let i = 0; i < 6; i++) sprig(x - .63 + i * .25, .41, -hd - .22, i % 2 ? ROSE : CREAM);
  }
  for (const x of [-.72, .72]) box(.045, 1.9, .045, WOOD, x, 1.35, -hd - .06);
  for (let i = 0; i < 6; i++) box(1.52, .035, .04, EDGE, 0, .55 + i * .3, -hd - .06);
  for (let i = 0; i < 12; i++) {
    const a = i * Math.PI / 6, x = Math.cos(a) * .55, y = 1.35 + Math.sin(a) * .68;
    ball(.13, i % 2 ? SAGE : DARK_LEAF, x, y, -hd - .12, new Vector3(1.3, 1, .45));
    if (i % 3 === 0) ball(.07, ROSE, x, y + .06, -hd - .19);
  }

  // El jardincito: tres parcelas elevadas y un paso de piedra junto a la casa.
  for (const z of SIDE_GARDEN.zs) {
    const { x, width, length, height } = SIDE_GARDEN;
    box(width, height, length, WOOD, x, height / 2, z);
    box(width - .12, .025, length - .12, SOIL, x, height + .008, z);
    for (const side of [-1, 1]) {
      box(.065, .055, length + .06, EDGE, x + side * (width / 2 - .02), height + .02, z);
      box(width + .06, .055, .065, EDGE, x, height + .02, z + side * (length / 2 - .02));
    }
    for (const dx of [-1, 1]) for (const dz of [-1, 1]) box(.09, height + .08, .09, EDGE, x + dx * (width / 2 - .03), (height + .08) / 2, z + dz * (length / 2 - .03));
    box(.045, .42, .045, '#d2b68c', x + width * .3, .47, z - length * .3);
    box(.22, .13, .04, '#ddc49d', x + width * .3, .66, z - length * .3);
  }
  for (let i = 0; i < 15; i++) box(.66, .035, .56, i % 2 ? '#a89e8c' : '#beb29d', hw + 1.13 + Math.sin(i * 1.7) * .04, .018, -3.1 + i * .86);
  // La regadera queda a la vista, al final de las parcelas.
  pieces.push(place(piece(new CylinderGeometry(.15, .13, .24, 8), '#8ca99c', random), SIDE_GARDEN.x + .7, .16, 3.1));
  rod(new Vector3(SIDE_GARDEN.x + .78, .18, 3.1), new Vector3(SIDE_GARDEN.x + 1.05, .35, 3.1), .045, '#8ca99c');
  rod(new Vector3(SIDE_GARDEN.x + .57, .31, 3.1), new Vector3(SIDE_GARDEN.x + .78, .31, 3.1), .025, EDGE);
  return pieces;
}
