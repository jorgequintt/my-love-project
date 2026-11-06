import { BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Random } from '@shared/random.ts';
import { BED, COTTAGE } from '@shared/world/cottage.ts';
import { bake, piece, place, tilt } from './assets';

/**
 * La casita de cuento (SC-29) y la cama de los dos (SC-25). Las medidas vienen de shared/world/cottage.ts (las mismas
 * que usan los choques y la cámara). Se dibuja de los dos lados: desde adentro se ve el techo por debajo.
 */

const WALL = '#f3e4d6';
const TIMBER = '#8a6668';
const ROOF = '#c4708e';
const ROOF_DARK = '#a95a78';
const FLOOR = '#caa68c';
const STONE = '#9d8e98';
const FRAME = '#fbf2ec';
const DOOR = '#b5838d';
const ROSE = '#e58fb0';
const LEAF = '#6f8f68';
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
export const DOOR_HEIGHT = 2.15;
// El techo: qué tan empinado (rad) y cuánto sobresale (m).
export const ROOF_PITCH = (44 * Math.PI) / 180;
export const ROOF_OVERHANG = 0.6;
// Ventanas: al frente (a los lados de la puerta), a los costados y atrás. [x o z del centro, en qué pared].
export const WINDOWS: { wall: 'front' | 'back' | 'left' | 'right'; at: number }[] = [
  { wall: 'front', at: -2.45 },
  { wall: 'front', at: 2.45 },
  { wall: 'left', at: -1.4 },
  { wall: 'left', at: 1.4 },
  { wall: 'right', at: -1.4 },
  { wall: 'right', at: 1.4 },
  { wall: 'back', at: -2 },
  { wall: 'back', at: 2 },
];
export const WINDOW = { width: 1, height: 1.1, sill: 1 };

const box = (w: number, h: number, d: number, color: string, random: Random, x: number, y: number, z: number) => place(piece(new BoxGeometry(w, h, d), color, random), x, y, z);

// Dónde va cada ventana: su centro y hacia dónde mira (para los marcos y la luz).
function windowFrame(w: (typeof WINDOWS)[number]) {
  const hw = COTTAGE.width / 2;
  const hd = COTTAGE.depth / 2;
  const y = WINDOW.sill + WINDOW.height / 2;
  if (w.wall === 'front') return { x: w.at, y, z: hd - COTTAGE.wall / 2, alongX: true };
  if (w.wall === 'back') return { x: w.at, y, z: -hd + COTTAGE.wall / 2, alongX: true };
  return { x: (w.wall === 'left' ? -1 : 1) * (hw - COTTAGE.wall / 2), y, z: w.at, alongX: false };
}

export function cottage(random: Random) {
  const { width, depth, wall, height, door } = COTTAGE;
  const hw = width / 2;
  const hd = depth / 2;
  const pieces: BufferGeometry[] = [];
  // Piso de madera y un zócalo de piedra por fuera.
  pieces.push(box(width - wall * 2, 0.06, depth - wall * 2, FLOOR, random, 0, 0.03, 0));
  pieces.push(box(width + 0.2, 0.22, depth + 0.2, STONE, random, 0, 0.11, 0));
  // Paredes: atrás, costados, y el frente partido por la puerta (con el dintel arriba).
  pieces.push(box(width, height, wall, WALL, random, 0, height / 2, -hd + wall / 2));
  pieces.push(box(wall, height, depth, WALL, random, -hw + wall / 2, height / 2, 0));
  pieces.push(box(wall, height, depth, WALL, random, hw - wall / 2, height / 2, 0));
  const side = (width - door) / 2;
  pieces.push(box(side, height, wall, WALL, random, -hw + side / 2, height / 2, hd - wall / 2));
  pieces.push(box(side, height, wall, WALL, random, hw - side / 2, height / 2, hd - wall / 2));
  pieces.push(box(door, height - DOOR_HEIGHT, wall, WALL, random, 0, DOOR_HEIGHT + (height - DOOR_HEIGHT) / 2, hd - wall / 2));
  // Vigas de madera en las esquinas y arriba (estilo de cuento).
  for (const [x, z] of [
    [-hw, -hd],
    [hw, -hd],
    [-hw, hd],
    [hw, hd],
  ])
    pieces.push(box(0.26, height, 0.26, TIMBER, random, x, height / 2, z));
  pieces.push(box(width + 0.1, 0.2, 0.32, TIMBER, random, 0, height - 0.1, hd));
  pieces.push(box(width + 0.1, 0.2, 0.32, TIMBER, random, 0, height - 0.1, -hd));
  // La puerta redonda: el marco, y la hoja abierta hacia adentro (contra la pared), con un corazón.
  pieces.push(box(0.14, DOOR_HEIGHT, wall + 0.06, TIMBER, random, -door / 2, DOOR_HEIGHT / 2, hd - wall / 2));
  pieces.push(box(0.14, DOOR_HEIGHT, wall + 0.06, TIMBER, random, door / 2, DOOR_HEIGHT / 2, hd - wall / 2));
  pieces.push(place(piece(new CylinderGeometry(door / 2 + 0.07, door / 2 + 0.07, wall + 0.06, 12, 1, false, 0, Math.PI), TIMBER, random), 0, DOOR_HEIGHT - 0.35, hd - wall / 2, tilt(X, Math.PI / 2).multiply(tilt(Y, -Math.PI / 2))));
  const leaf = 1.3;
  pieces.push(box(0.08, DOOR_HEIGHT - 0.1, leaf, DOOR, random, -door / 2 + 0.06, (DOOR_HEIGHT - 0.1) / 2, hd - wall - leaf / 2));
  pieces.push(place(piece(new SphereGeometry(0.09, 6, 4), ROSE, random), -door / 2 + 0.12, 1.25, hd - wall - leaf / 2 - 0.07));
  pieces.push(place(piece(new SphereGeometry(0.09, 6, 4), ROSE, random), -door / 2 + 0.12, 1.25, hd - wall - leaf / 2 + 0.07));
  pieces.push(place(piece(new ConeGeometry(0.12, 0.16, 4), ROSE, random), -door / 2 + 0.12, 1.16, hd - wall - leaf / 2, tilt(Z, Math.PI)));
  // Escalón de piedra en la entrada.
  pieces.push(box(door + 0.6, 0.12, 0.7, STONE, random, 0, 0.06, hd + 0.4));
  // Ventanas: marco blanco por dentro y por fuera, jardineras con flores en las del frente.
  for (const w of WINDOWS) {
    const f = windowFrame(w);
    const t = wall + 0.08;
    const [fw, fd] = f.alongX ? [WINDOW.width + 0.16, t] : [t, WINDOW.width + 0.16];
    pieces.push(box(fw, 0.1, fd, FRAME, random, f.x, f.y + WINDOW.height / 2, f.z));
    pieces.push(box(fw, 0.12, fd, FRAME, random, f.x, f.y - WINDOW.height / 2, f.z));
    pieces.push(box(f.alongX ? 0.06 : t, WINDOW.height, f.alongX ? t : 0.06, FRAME, random, f.x, f.y, f.z));
    if (w.wall === 'front') {
      pieces.push(box(WINDOW.width + 0.2, 0.22, 0.3, ROOF_DARK, random, f.x, WINDOW.sill - 0.2, hd + 0.15));
      for (let i = 0; i < 5; i++) pieces.push(place(piece(new SphereGeometry(0.11, 5, 3), i % 2 ? ROSE : '#f6d36b', random), f.x - 0.4 + i * 0.2, WINDOW.sill - 0.04, hd + 0.17));
    }
  }
  // El techo a dos aguas, empinado y con aleros (como en los cuentos): cada lado en franjas de tejas, rosa viejo y más
  // oscuro; arriba, la cumbrera.
  const run = hd + ROOF_OVERHANG;
  const rise = run * Math.tan(ROOF_PITCH);
  const slope = run / Math.cos(ROOF_PITCH);
  const strips = 6;
  for (const side of [-1, 1]) {
    for (let i = 0; i < strips; i++) {
      // Del alero (abajo) a la cumbrera (arriba); cada franja un poco encima de la anterior, como tejas.
      const t = (i + 0.5) / strips;
      const z = side * (run * (1 - t));
      const y = height - 0.1 + rise * t + 0.04 * (i % 2);
      pieces.push(place(piece(new BoxGeometry(width + 0.9, 0.16, slope / strips + 0.12), i % 2 ? ROOF : ROOF_DARK, random, { vary: 0.04 }), 0, y, z, tilt(X, side * ROOF_PITCH)));
    }
  }
  pieces.push(place(piece(new CylinderGeometry(0.16, 0.16, width + 1, 6), ROOF_DARK, random), 0, height - 0.1 + rise + 0.06, 0, tilt(Z, Math.PI / 2)));
  // Los frentes del techo (triángulos crema con una viga), con una ventanita redonda.
  for (const x of [-hw + 0.05, hw - 0.05]) {
    const gable = new Shape();
    gable.moveTo(-hd, 0);
    gable.lineTo(hd, 0);
    gable.lineTo(0, rise * (hd / run));
    gable.closePath();
    const geometry = new ExtrudeGeometry(gable, { depth: wall, bevelEnabled: false }).translate(0, 0, -wall / 2);
    pieces.push(place(piece(geometry, WALL, random), x, height - 0.1, 0, tilt(Y, Math.PI / 2)));
    pieces.push(place(piece(new CylinderGeometry(0.48, 0.48, wall + 0.08, 12), FRAME, random), x, height + 1.05, 0, tilt(Z, Math.PI / 2)));
  }
  // La chimenea de piedra.
  pieces.push(box(0.75, 2.6, 0.75, STONE, random, hw - 1.4, height + 1.3, -1.3));
  pieces.push(box(0.9, 0.18, 0.9, '#857784', random, hw - 1.4, height + 2.65, -1.3));
  // Rosas trepando alrededor de la puerta.
  for (let i = 0; i < 14; i++) {
    const a = (i / 13) * Math.PI;
    const r = door / 2 + 0.25;
    const x = Math.cos(a) * r;
    const y = DOOR_HEIGHT - 0.35 + Math.sin(a) * r * 0.9;
    pieces.push(place(piece(new SphereGeometry(0.13 + random() * 0.05, 5, 3), i % 3 === 0 ? ROSE : LEAF, random), x, y, hd + 0.08));
  }
  return bake(pieces);
}

/** La luz de las ventanas (sin iluminación, color vela): de noche se ven encendidas desde lejos. */
export function cottageGlow() {
  const panes: BufferGeometry[] = [];
  for (const w of WINDOWS) {
    const f = windowFrame(w);
    const t = COTTAGE.wall + 0.02;
    panes.push(place(new BoxGeometry(f.alongX ? WINDOW.width : t, WINDOW.height, f.alongX ? t : WINDOW.width), f.x, f.y, f.z));
  }
  // La ventanita redonda de cada frente del techo.
  for (const x of [-COTTAGE.width / 2, COTTAGE.width / 2].map((v) => v + Math.sign(v) * 0.16)) panes.push(place(new CircleGeometry(0.4, 12), x, COTTAGE.height + 1.05, 0, tilt(Y, Math.PI / 2)));
  return bakePlain(panes);
}

// Para la luz: sin colores por vértice (el material es de un solo color).
function bakePlain(pieces: BufferGeometry[]) {
  const flat = pieces.map((p) => {
    const g = p.index ? p.toNonIndexed() : p;
    g.deleteAttribute('uv');
    g.deleteAttribute('normal');
    return g;
  });
  return bakeNoColor(flat);
}

function bakeNoColor(pieces: BufferGeometry[]) {
  const merged = mergeGeometries(pieces);
  merged.computeVertexNormals();
  return merged;
}

// La cama (SC-25): cabecera con arco, colchón, edredón rosa con volado, almohadas, osito, y un dosel de tul con moño.
export function bed(random: Random) {
  const { width, length, mattress } = BED;
  const hl = length / 2;
  const pieces: BufferGeometry[] = [];
  pieces.push(box(width + 0.1, 0.3, length, FRAME, random, 0, 0.2, 0));
  pieces.push(box(width, 0.2, length - 0.1, '#fff4f0', random, 0, mattress - 0.1, 0));
  pieces.push(box(width + 0.06, 0.12, length * 0.62, '#f2b8cc', random, 0, mattress + 0.02, hl * 0.33));
  pieces.push(box(width + 0.12, 0.22, 0.08, '#f2b8cc', random, 0, mattress - 0.08, hl - 0.02));
  for (const side of [-1, 1]) pieces.push(place(piece(new SphereGeometry(0.3, 8, 5), '#ffffff', random), side * 0.4, mattress + 0.08, -hl + 0.35, undefined, new Vector3(1, 0.4, 0.7)));
  // Cabecera: tablero con un arco arriba.
  pieces.push(box(width + 0.1, 0.9, 0.1, FRAME, random, 0, 0.75, -hl - 0.05));
  pieces.push(place(piece(new CylinderGeometry(width / 2, width / 2, 0.1, 14, 1, false, -Math.PI / 2, Math.PI), FRAME, random), 0, 1.2, -hl - 0.05, tilt(X, Math.PI / 2), new Vector3(1, 1, 0.5)));
  // El dosel: cuatro postes, un techito de tul y cortinas recogidas.
  for (const [x, z] of [
    [-width / 2, -hl],
    [width / 2, -hl],
    [-width / 2, hl],
    [width / 2, hl],
  ]) {
    pieces.push(place(piece(new CylinderGeometry(0.035, 0.045, 2.2, 6), FRAME, random), x, 1.1, z));
    pieces.push(place(piece(new ConeGeometry(0.09, 0.9, 6), '#f7d6e2', random, { vary: 0.03 }), x * 1.02, 1.6, z * 1.01, tilt(Z, Math.PI)));
  }
  pieces.push(box(width + 0.16, 0.06, length + 0.1, '#f7d6e2', random, 0, 2.22, 0));
  // El moño arriba, al frente.
  for (const side of [-1, 1]) pieces.push(place(piece(new SphereGeometry(0.14, 6, 4), ROSE, random), side * 0.14, 2.32, hl + 0.04, undefined, new Vector3(1.3, 0.8, 0.5)));
  pieces.push(place(piece(new SphereGeometry(0.06, 5, 3), ROSE, random), 0, 2.32, hl + 0.05));
  // Un osito sobre la almohada.
  pieces.push(place(piece(new SphereGeometry(0.11, 6, 4), '#c9a07e', random), 0, mattress + 0.18, -hl + 0.45));
  pieces.push(place(piece(new SphereGeometry(0.08, 6, 4), '#c9a07e', random), 0, mattress + 0.33, -hl + 0.45));
  return bake(pieces);
}

// El buzón (SC-60): poste, la casita del buzón con techo redondo y la banderita bajada (la levantada la dibuja
// Notes3D cuando hay cartas sin abrir).
export function mailbox(random: Random) {
  return bake([
    place(piece(new CylinderGeometry(0.06, 0.07, 1.1, 6), TIMBER, random), 0, 0.55, 0),
    box(0.36, 0.3, 0.55, ROSE, random, 0, 1.22, 0),
    place(piece(new CylinderGeometry(0.18, 0.18, 0.55, 10, 1, false, 0, Math.PI), ROSE, random), 0, 1.37, 0, tilt(X, Math.PI / 2).multiply(tilt(Y, Math.PI / 2))),
    box(0.3, 0.24, 0.02, FRAME, random, 0, 1.22, 0.28),
    place(piece(new SphereGeometry(0.04, 6, 4), '#f6d36b', random), 0, 1.22, 0.3),
  ]);
}

// El cofre de las notitas recogidas (SC-27b): madera con herrajes dorados y un corazón al frente.
export function chest(random: Random) {
  const GOLDEN = '#e8c27a';
  return bake([
    box(0.9, 0.45, 0.55, '#a7745f', random, 0, 0.25, 0),
    place(piece(new CylinderGeometry(0.275, 0.275, 0.9, 10, 1, false, 0, Math.PI), '#b9826b', random), 0, 0.47, 0, tilt(Z, Math.PI / 2).multiply(tilt(Y, -Math.PI / 2))),
    box(0.06, 0.5, 0.57, GOLDEN, random, -0.3, 0.28, 0),
    box(0.06, 0.5, 0.57, GOLDEN, random, 0.3, 0.28, 0),
    place(piece(new SphereGeometry(0.07, 6, 4), ROSE, random), -0.04, 0.42, 0.28),
    place(piece(new SphereGeometry(0.07, 6, 4), ROSE, random), 0.04, 0.42, 0.28),
    place(piece(new ConeGeometry(0.09, 0.12, 4), ROSE, random), 0, 0.35, 0.28, tilt(Z, Math.PI)),
  ]);
}
