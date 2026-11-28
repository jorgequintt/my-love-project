import { cabinGarden } from './cabinGarden';
import { BoxGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, ExtrudeGeometry, Shape, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { Random } from '@shared/random.ts';
import { BED, BED_AT, BEDROOM, COTTAGE, FIRE_AT, FIRE_BENCH, HEARTH, LAP_SOFA, SIDE_SOFA, SOFA, TEA_TABLE } from '@shared/world/cottage.ts';
import { bake, piece, place, tilt } from './assets';

/**
 * La cabaña (JU-31) y la cama de los dos (SC-25, JU-32). Las medidas vienen de shared/world/cottage.ts (las mismas que
 * usan los choques y la cámara). Lo fijo se dibuja con el jardín; las paredes y los vidrios aparte (house/Cabin.tsx),
 * para que la cámara las corte. Se dibuja de los dos lados: desde adentro se ve el techo por debajo.
 */

const LOG = '#a77e60';
const LOG_DARK = '#94694e';
const PLANK = '#cda981';
const PLANK_DARK = '#b38658';
const TIMBER = '#7a5238';
const ROOF = '#435a57';
const ROOF_DARK = '#354744';
const STONE = '#9d9294';
const STONE_DARK = '#857a7d';
const FRAME = '#f4e9dc';
const ROSE = '#e58fb0';
const LEAF = '#6f8f68';
const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);
export const DOOR_HEIGHT = 2.15;
// El techo: qué tan empinado (rad) y cuánto sobresale (m).
export const ROOF_PITCH = (30 * Math.PI) / 180;
export const ROOF_OVERHANG = 0.5;
// Ventanas grandes, con vidrio (CV-42): [en qué pared, x o z del centro]. Al frente a los lados de la puerta; atrás, la
// de la cocina y la del dormitorio (sobre la cama); a la izquierda a los lados de la chimenea; a la derecha, la de la sala
// y la del dormitorio.
export const WINDOWS: { wall: 'front' | 'back' | 'left' | 'right'; at: number }[] = [
  { wall: 'front', at: -3.1 },
  { wall: 'front', at: 3.1 },
  { wall: 'back', at: -3.2 },
  { wall: 'back', at: BED_AT.x },
  { wall: 'left', at: -2.3 },
  { wall: 'left', at: 2.3 },
  { wall: 'right', at: 2.1 },
  { wall: 'right', at: -2.1 },
];
export const WINDOW = { width: 1.65, height: 1.6, sill: 0.8 };

const box = (w: number, h: number, d: number, color: string, random: Random, x: number, y: number, z: number) => place(piece(new BoxGeometry(w, h, d), color, random), x, y, z);

// Dónde va cada ventana: su centro y si corre a lo largo de x.
function windowFrame(w: (typeof WINDOWS)[number]) {
  const hw = COTTAGE.width / 2;
  const hd = COTTAGE.depth / 2;
  const y = WINDOW.sill + WINDOW.height / 2;
  if (w.wall === 'front') return { x: w.at, y, z: hd - COTTAGE.wall / 2, alongX: true };
  if (w.wall === 'back') return { x: w.at, y, z: -hd + COTTAGE.wall / 2, alongX: true };
  return { x: (w.wall === 'left' ? -1 : 1) * (hw - COTTAGE.wall / 2), y, z: w.at, alongX: false };
}

type Opening = { at: number; width: number; bottom: number; top: number };
const windowsOf = (wall: (typeof WINDOWS)[number]['wall']): Opening[] =>
  WINDOWS.filter((w) => w.wall === wall).map((w) => ({ at: w.at, width: WINDOW.width, bottom: WINDOW.sill, top: WINDOW.sill + WINDOW.height }));

/**
 * Una pared de troncos, en su propio espacio: a lo largo de x (de −largo/2 a +largo/2), del piso hacia arriba, con los
 * huecos (puertas y ventanas). Los troncos de las esquinas sobresalen y se cruzan, como en las cabañas de verdad.
 */
const LOG_D = 0.28;
// `inside`: hacia qué lado (z del espacio de la pared) queda el interior; ahí van las cortinas (Jorge, 27 nov: «hay unas
// cortinas que están fuera de la ventana»).
function logWall(length: number, height: number, openings: Opening[], random: Random, overhang: number, inside: 1 | -1) {
  const pieces: BufferGeometry[] = [];
  const rows = Math.round(height / LOG_D);
  for (let i = 0; i < rows; i++) {
    const y = LOG_D / 2 + i * LOG_D;
    let intervals: [number, number][] = [[-length / 2 - overhang, length / 2 + overhang]];
    for (const o of openings) {
      if (y < o.bottom - LOG_D * 0.4 || y > o.top + LOG_D * 0.4) continue;
      const a = o.at - o.width / 2;
      const b = o.at + o.width / 2;
      intervals = intervals.flatMap(([from, to]) => {
        const out: [number, number][] = [];
        if (a > from) out.push([from, Math.min(a, to)]);
        if (b < to) out.push([Math.max(b, from), to]);
        return out;
      });
    }
    for (const [from, to] of intervals) {
      const len = to - from;
      if (len < 0.08) continue;
      const log = piece(new CylinderGeometry(LOG_D * 0.54, LOG_D * 0.54, len, 7, 1), i % 2 ? LOG : LOG_DARK, random, { vary: 0.05 });
      pieces.push(place(log, (from + to) / 2, y, 0, tilt(Z, Math.PI / 2)));
    }
  }
  for (const o of openings.filter(o => o.bottom > 0)) {
    pieces.push(box(o.width + 0.52, 0.055, 0.07, TIMBER, random, o.at, o.top + 0.16, inside * 0.23));
    for (const side of [-1, 1]) {
      for (let fold = 0; fold < 4; fold++) {
        pieces.push(box(0.095, o.top - 0.14, 0.06, fold % 2 ? '#e8d9ca' : '#f5e8da', random, o.at + side * (o.width / 2 - 0.08 + fold * 0.07), (o.top - 0.14) / 2 + 0.1, inside * (0.23 + fold % 2 * 0.03)));
      }
      pieces.push(box(0.3, 0.055, 0.1, '#b89358', random, o.at + side * (o.width / 2 + 0.02), 1.05, inside * 0.26));
    }
  }
  return pieces;
}

// Un tabique de tablas (adentro): más fino y claro, con los mismos huecos.
function plankWall(length: number, height: number, thickness: number, openings: Opening[], random: Random) {
  const pieces: BufferGeometry[] = [];
  let edges = [-length / 2];
  for (const o of openings) edges.push(o.at - o.width / 2, o.at + o.width / 2);
  edges.push(length / 2);
  edges = edges.sort((a, b) => a - b);
  for (let i = 0; i < edges.length; i += 2) {
    const [a, b] = [edges[i], edges[i + 1]];
    if (b - a > 0.02) pieces.push(box(b - a, height, thickness, '#87928a', random, (a + b) / 2, height / 2, 0));
  }
  for (const o of openings) pieces.push(box(o.width, height - o.top, thickness, '#87928a', random, o.at, o.top + (height - o.top) / 2, 0));
  // Listones verticales, para que se lean las tablas.
  for (let x = -length / 2 + 0.25; x < length / 2; x += 0.5) {
    if (openings.some((o) => Math.abs(x - o.at) < o.width / 2 + 0.05)) continue;
    pieces.push(box(0.03, height, thickness + 0.02, '#aeb7a4', random, x, height / 2, 0));
  }
  // Warm wainscoting and a deep lintel make the suite feel intentional.
  for (let x = -length / 2 + 0.13; x < length / 2; x += 0.26) {
    if (openings.some(o => Math.abs(x - o.at) < o.width / 2)) continue;
    pieces.push(box(0.22, 0.85, thickness + 0.035, '#b9bba6', random, x, 0.48, 0));
  }
  for (const o of openings) {
    for (const side of [-1, 1]) pieces.push(box(0.13, o.top, thickness + 0.16, FRAME, random, o.at + side * (o.width / 2 + 0.045), o.top / 2, 0));
    pieces.push(box(o.width + 0.35, 0.16, thickness + 0.18, FRAME, random, o.at, o.top + 0.04, 0));
  }
  return pieces;
}

export type CabinWall = {
  id: 'front' | 'back' | 'left' | 'right' | 'bedroom-x' | 'bedroom-z';
  geometry: BufferGeometry;
  // El plano de la pared en el espacio de la casa: `axis` es el eje que la atraviesa (z: corre a lo largo de x), `at` su
  // posición en ese eje, y `from`/`to` lo que ocupa a lo largo.
  axis: 'x' | 'z';
  at: number;
  from: number;
  to: number;
};

function windowTrim(wallId: 'front' | 'back' | 'left' | 'right', random: Random) {
  const pieces: BufferGeometry[] = [];
  const { wall, depth } = COTTAGE;
  const hd = depth / 2;
  // Marcos de las ventanas (por dentro y por fuera) y una jardinera con flores en las del frente.
  for (const w of WINDOWS.filter(w => w.wall === wallId)) {
    const f = windowFrame(w);
    const t = wall + 0.1;
    const [fw, fd] = f.alongX ? [WINDOW.width + 0.16, t] : [t, WINDOW.width + 0.16];
    pieces.push(box(fw, 0.1, fd, FRAME, random, f.x, f.y + WINDOW.height / 2 + 0.03, f.z));
    pieces.push(box(fw, 0.1, fd + (f.alongX ? 0.08 : 0), FRAME, random, f.x, f.y - WINDOW.height / 2 - 0.03, f.z));
    for (const side of [-1, 1]) {
      const along = side * (WINDOW.width / 2 + 0.05);
      pieces.push(box(f.alongX ? 0.08 : t, WINDOW.height + 0.1, f.alongX ? t : 0.08, FRAME, random, f.x + (f.alongX ? along : 0), f.y, f.z + (f.alongX ? 0 : along)));
    }
    // El parteluz en cruz.
    pieces.push(box(f.alongX ? 0.04 : 0.06, WINDOW.height, f.alongX ? 0.06 : 0.04, FRAME, random, f.x, f.y, f.z));
    if (w.wall === 'front') {
      pieces.push(box(WINDOW.width + 0.2, 0.2, 0.28, TIMBER, random, f.x, WINDOW.sill - 0.18, hd + 0.16));
      for (let i = 0; i < 6; i++) pieces.push(place(piece(new SphereGeometry(0.1, 5, 3), i % 2 ? ROSE : '#f6d36b', random), f.x - 0.5 + i * 0.2, WINDOW.sill - 0.05, hd + 0.18));
    }
  }
  return pieces;
}

/** Las paredes de la cabaña, cada una aparte: la cámara las corta cuando tapan al personaje (CV-43). */
export function cabinWalls(random: Random): CabinWall[] {
  const { width, depth, wall, height, door } = COTTAGE;
  const hw = width / 2;
  const hd = depth / 2;
  const doorway: Opening = { at: 0, width: door, bottom: -1, top: DOOR_HEIGHT };
  const turn = (pieces: BufferGeometry[], angle: number, x: number, z: number) => pieces.map((p) => place(p, 0, 0, 0, tilt(Y, angle)).translate(x, 0, z));
  const { fromX, toZ, door: inner, doorX, wall: thin } = BEDROOM;
  const crossLength = hw - wall - fromX;
  const alongLength = toZ - (-hd + wall);
  const walls: CabinWall[] = [
    { id: 'front', geometry: bake(turn(logWall(width, height, [doorway, ...windowsOf('front')], random, 0.2, -1), 0, 0, hd - wall / 2)), axis: 'z', at: hd - wall / 2, from: -hw, to: hw },
    { id: 'back', geometry: bake(turn(logWall(width, height, windowsOf('back'), random, 0.2, 1), 0, 0, -hd + wall / 2)), axis: 'z', at: -hd + wall / 2, from: -hw, to: hw },
    // Las de los costados corren a lo largo de z: giradas un cuarto de vuelta (su x pasa a ser −z).
    {
      id: 'left',
      geometry: bake(turn(logWall(depth - wall * 2, height, windowsOf('left').map((o) => ({ ...o, at: -o.at })), random, 0, 1), Math.PI / 2, -hw + wall / 2, 0)),
      axis: 'x',
      at: -hw + wall / 2,
      from: -hd,
      to: hd,
    },
    {
      id: 'right',
      geometry: bake(turn(logWall(depth - wall * 2, height, windowsOf('right').map((o) => ({ ...o, at: -o.at })), random, 0, -1), Math.PI / 2, hw - wall / 2, 0)),
      axis: 'x',
      at: hw - wall / 2,
      from: -hd,
      to: hd,
    },
    {
      id: 'bedroom-x',
      geometry: bake(turn(plankWall(crossLength, height, thin, [{ at: doorX - (fromX + crossLength / 2), width: inner, bottom: 0, top: 2.65 }], random), 0, fromX + crossLength / 2, toZ)),
      axis: 'z',
      at: toZ,
      from: fromX,
      to: hw - wall,
    },
    {
      id: 'bedroom-z',
      geometry: bake(turn(plankWall(alongLength, height, thin, [], random), Math.PI / 2, fromX, (-hd + wall + toZ) / 2)),
      axis: 'x',
      at: fromX,
      from: -hd + wall,
      to: toZ,
    },
  ];
  for (const entry of walls) {
    if (entry.id === 'front' || entry.id === 'back' || entry.id === 'left' || entry.id === 'right') {
      entry.geometry.deleteAttribute('normal');
      entry.geometry = bake([entry.geometry, ...windowTrim(entry.id, random)]);
    }
  }
  return walls;
}

/** Los vidrios de las ventanas (se dibujan aparte, transparentes). Cada uno con la pared en que está. */
export function cabinGlass(): { wall: CabinWall['id']; geometry: BufferGeometry }[] {
  return WINDOWS.map((w) => {
    const f = windowFrame(w);
    const geometry = new BoxGeometry(f.alongX ? WINDOW.width : 0.03, WINDOW.height, f.alongX ? 0.03 : WINDOW.width).translate(f.x, f.y, f.z);
    return { wall: w.wall, geometry };
  });
}

/** El techo (las dos aguas, la cumbrera, los frentes triangulares y el techito del porche), aparte de lo fijo. */
export function cabinRoof(random: Random) {
  const { width, depth, wall, height, porch } = COTTAGE;
  const hd = depth / 2;
  const hw = width / 2;
  const porchTop = height - 0.35;
  const pieces: BufferGeometry[] = [];
  // El techito del porche: tablas en pendiente suave desde la pared hasta los postes.
  const porchRun = porch + 0.35;
  const drop = height - porchTop;
  const porchSlope = Math.atan2(drop, porchRun);
  pieces.push(place(piece(new BoxGeometry(width + 0.6, 0.1, Math.hypot(porchRun, drop)), ROOF, random), 0, porchTop + drop / 2 + 0.12, hd + porchRun / 2, tilt(X, porchSlope)));
  pieces.push(box(width + 0.1, 0.16, 0.18, TIMBER, random, 0, porchTop - 0.05, hd + porch - 0.15));
  // ——— El techo a dos aguas, de tejas de madera oscura, con la cumbrera a lo largo ———
  const run = hd + ROOF_OVERHANG;
  const rise = run * Math.tan(ROOF_PITCH);
  const slope = run / Math.cos(ROOF_PITCH);
  const strips = 7;
  for (const side of [-1, 1]) {
    for (let i = 0; i < strips; i++) {
      const t = (i + 0.5) / strips;
      const z = side * (run * (1 - t));
      const y = height - 0.05 + rise * t + 0.03 * (i % 2);
      pieces.push(place(piece(new BoxGeometry(width + 0.9, 0.14, slope / strips + 0.1), i % 2 ? ROOF : ROOF_DARK, random, { vary: 0.05 }), 0, y, z, tilt(X, side * ROOF_PITCH)));
    }
  }
  pieces.push(place(piece(new CylinderGeometry(0.15, 0.15, width + 1, 6), ROOF_DARK, random), 0, height - 0.05 + rise + 0.05, 0, tilt(Z, Math.PI / 2)));
  // Los frentes triangulares del techo (de troncos más cortos), con una ventanita.
  for (const x of [-hw + wall / 2, hw - wall / 2]) {
    const gable = new Shape();
    gable.moveTo(-hd, 0);
    gable.lineTo(hd, 0);
    gable.lineTo(0, rise * (hd / run));
    gable.closePath();
    const geometry = new ExtrudeGeometry(gable, { depth: wall, bevelEnabled: false }).translate(0, 0, -wall / 2);
    pieces.push(place(piece(geometry, LOG, random), x, height - 0.05, 0, tilt(Y, Math.PI / 2)));
  }
  for (let x = -hw + 1.4; x < hw - 1; x += 2.2) pieces.push(box(0.18, 0.2, depth - wall * 2, TIMBER, random, x, height - 0.1, 0));
  return bake(pieces);
}

/**
 * Un sofá de la sala (en su lugar de la casa): `at` es donde queda la cadera de quien se sienta al medio y hacia dónde
 * mira. El asiento a la altura de sentarse y los cojines del respaldo finitos, pegados atrás: nada sobre el asiento que
 * se meta en los cuerpos (Jorge, 27 nov: «los cojines del sofá clippean cuando nos sentamos»). `pillows`: cojines en las
 * puntas (el del fuego no los tiene: ahí cuelgan las piernas de ella).
 */
function sofa(at: { x: number; z: number; yaw: number }, pillows: boolean, random: Random) {
  const { length, back, seat } = SOFA;
  const fabric = '#718b80';
  const dark = '#58766b';
  const local: BufferGeometry[] = [
    // La base y el cojín del asiento (de la cara del respaldo hacia adelante).
    // (Poco hondo: las rodillas pasan el borde y los pies quedan delante, no adentro.)
    box(length, seat - 0.14, 0.52, dark, random, 0, (seat - 0.14) / 2 + 0.06, -back + 0.26),
    box(length - 0.08, 0.13, 0.5, fabric, random, 0, seat - 0.065, -back + 0.25),
    // El respaldo, y sus dos cojines finitos.
    box(length + 0.2, 0.82, 0.2, dark, random, 0, 0.47, -back - 0.1),
    ...[-1, 1].map((side) => box(length / 2 - 0.08, 0.4, 0.07, '#e9d6bf', random, side * (length / 4), seat + 0.25, -back + 0.035)),
    // Los brazos.
    ...[-1, 1].map((side) => box(0.16, 0.62, 0.64, dark, random, side * (length / 2 + 0.02), 0.31, -back + 0.22)),
    // Las patitas.
    ...[-1, 1].flatMap((side) => [-1, 1].map((end) => box(0.07, 0.06, 0.07, TIMBER, random, side * (length / 2 - 0.05), 0.03, -back + 0.26 + end * 0.2))),
  ];
  if (pillows)
    for (const side of [-1, 1]) {
      local.push(place(piece(new SphereGeometry(0.22, 8, 5), side < 0 ? '#ddb393' : '#c68e83', random), side * (length / 2 - 0.2), seat + 0.2, -back + 0.12, tilt(Z, side * 0.35), new Vector3(1, 1, 0.45)));
    }
  return local.map((p) => place(p, 0, 0, 0, tilt(Y, at.yaw)).translate(at.x, 0, at.z));
}

/** El sofá del fuego solo (para el taller de las interacciones), con la cadera de quien se sienta en el origen. */
export const lapSofaModel = (random: Random) => bake(sofa({ x: 0, z: 0, yaw: 0 }, false, random));

/** Lo fijo de la cabaña (todo menos las paredes y los vidrios): piso, porche, techo, chimenea, la cocinita. */
export function cottage(random: Random) {
  const { width, depth, wall, height, door, porch, porchFloor } = COTTAGE;
  const hw = width / 2;
  const hd = depth / 2;
  const pieces: BufferGeometry[] = [];
  // Zócalo de piedra y piso de tablas (a lo ancho), con juntas oscuras.
  pieces.push(box(width + 0.3, 0.12, depth + 0.3, STONE, random, 0, 0.0, 0));
  // (Las tablas, 1 cm por encima del zócalo: con la misma altura las dos caras parpadeaban.)
  pieces.push(box(width - wall * 2, 0.05, depth - wall * 2, PLANK, random, 0, 0.045, 0));
  for (let z = -hd + wall + 0.3; z < hd - wall; z += 0.3) pieces.push(box(width - wall * 2, 0.05, 0.015, PLANK_DARK, random, 0, 0.048, z));
  // La entrada: un marco grueso.
  for (const side of [-1, 1]) pieces.push(box(0.14, DOOR_HEIGHT, wall + 0.08, TIMBER, random, side * (door / 2 + 0.07), DOOR_HEIGHT / 2, hd - wall / 2));
  pieces.push(box(door + 0.42, 0.18, wall + 0.08, TIMBER, random, 0, DOOR_HEIGHT + 0.09, hd - wall / 2));
  // (Sin hoja: la entrada queda abierta, Jorge 27 nov.)

  // ——— El porche (JU-31): piso de tablas, postes, barandas y dos escalones; su propio techito ———
  const pz = hd + porch / 2;
  pieces.push(box(width + 0.2, porchFloor, porch, PLANK, random, 0, porchFloor / 2, pz));
  for (let x = -hw + 0.3; x < hw; x += 0.32) pieces.push(box(0.015, porchFloor + 0.004, porch, PLANK_DARK, random, x, porchFloor / 2, pz));
  const porchTop = height - 0.35;
  const postXs = [-hw + 0.2, -1.6, 1.6, hw - 0.2];
  for (const x of postXs) pieces.push(place(piece(new CylinderGeometry(0.11, 0.13, porchTop, 7), LOG, random), x, porchTop / 2, hd + porch - 0.15));
  const rail = (x0: number, x1: number, z0: number, z1: number) => {
    const len = Math.hypot(x1 - x0, z1 - z0);
    const angle = Math.atan2(x1 - x0, z1 - z0);
    for (const y of [0.45, 0.95]) pieces.push(place(piece(new BoxGeometry(0.07, 0.07, len), TIMBER, random), (x0 + x1) / 2, y, (z0 + z1) / 2, tilt(Y, angle)));
    const n = Math.max(1, Math.floor(len / 0.28));
    for (let i = 1; i < n; i++) {
      const t = i / n;
      pieces.push(box(0.04, 0.5, 0.04, TIMBER, random, x0 + (x1 - x0) * t, 0.7, z0 + (z1 - z0) * t));
    }
  };
  rail(-hw + 0.05, -hw + 0.05, hd + 0.1, hd + porch - 0.15);
  rail(hw - 0.05, hw - 0.05, hd + 0.1, hd + porch - 0.15);
  rail(-hw + 0.2, -1.6, hd + porch - 0.12, hd + porch - 0.12);
  rail(1.6, hw - 0.2, hd + porch - 0.12, hd + porch - 0.12);
  // Escalones de la entrada.
  pieces.push(box(3, 0.05, 0.4, PLANK_DARK, random, 0, 0.025, hd + porch + 0.2));
  // Un descansillo de piedra recibe el sendero a todo lo ancho, sin una punta perdida en el pasto.
  pieces.push(box(3.2, .035, 1.2, STONE_DARK, random, 0, .018, hd + porch + 1));
  for (let row = 0; row < 2; row++) for (let column = 0; column < 4; column++) {
    pieces.push(box(.77, .018, .55, STONE, random, (column - 1.5) * .79, .043, hd + porch + .72 + row * .57));
  }
  // Macetas a los lados de la escalera; el paso central queda despejado.
  for (const side of [-1, 1]) {
    const px = side * 2.0, pz = hd + porch + .48;
    pieces.push(place(piece(new CylinderGeometry(.28, .22, .42, 7), '#b87862', random), px, .21, pz));
    pieces.push(place(piece(new CylinderGeometry(.25, .25, .025, 7), '#544a3d', random), px, .43, pz));
    for (let i = 0; i < 3; i++) {
      const a = i * Math.PI * 2 / 3;
      pieces.push(place(piece(new SphereGeometry(.17, 5, 3), LEAF, random), px + Math.cos(a) * .12, .55, pz + Math.sin(a) * .12));
      pieces.push(place(piece(new SphereGeometry(.075, 5, 3), ROSE, random), px + Math.cos(a) * .14, .68 + i * .025, pz + Math.sin(a) * .14));
    }
  }
  // Un farol junto a la puerta.
  pieces.push(box(0.05, 0.3, 0.05, TIMBER, random, door / 2 + 0.55, 2.1, hd + 0.12));
  pieces.push(box(0.2, 0.26, 0.2, '#3b2b2b', random, door / 2 + 0.55, 1.85, hd + 0.2));

  // El techo va aparte (cabinRoof): se vuelve transparente cuando tapa a alguno de los dos.
  const rise = (hd + ROOF_OVERHANG) * Math.tan(ROOF_PITCH);
  // Vigas a la vista por dentro.


  // ——— La chimenea de piedra (pared izquierda): el hogar adentro y el tiro por fuera ———
  const hx = -hw + wall;
  // El hogar abierto (Jorge, 27 nov: «está bloqueado el fuego»): el fondo, dos columnas a los lados y el dintel encima
  // de la boca; el fuego queda adentro, a la vista.
  const mouth = { width: 1.0, height: 0.82, back: 0.24 };
  const pillar = (HEARTH.width - mouth.width) / 2;
  pieces.push(box(mouth.back, HEARTH.height, HEARTH.width, STONE, random, hx + mouth.back / 2, HEARTH.height / 2, HEARTH.z));
  for (const side of [-1, 1]) pieces.push(box(HEARTH.depth, HEARTH.height, pillar, STONE, random, hx + HEARTH.depth / 2, HEARTH.height / 2, HEARTH.z + side * (mouth.width + pillar) / 2));
  pieces.push(box(HEARTH.depth, HEARTH.height - mouth.height, mouth.width, STONE, random, hx + HEARTH.depth / 2, (HEARTH.height + mouth.height) / 2, HEARTH.z));
  pieces.push(box(HEARTH.depth + 0.1, 0.06, HEARTH.width + 0.1, STONE_DARK, random, hx + HEARTH.depth / 2 + 0.05, 0.1, HEARTH.z));
  // Adentro, tiznado.
  pieces.push(box(0.02, mouth.height, mouth.width, '#2a1f22', random, hx + mouth.back + 0.012, mouth.height / 2 + 0.1, HEARTH.z));
  pieces.push(box(HEARTH.depth * 0.7, HEARTH.height + 1.5, HEARTH.width * 0.6, STONE_DARK, random, hx + HEARTH.depth * 0.35, HEARTH.height + 0.75, HEARTH.z));
  // La repisa de madera.
  pieces.push(box(HEARTH.depth + 0.15, 0.1, HEARTH.width + 0.2, TIMBER, random, hx + HEARTH.depth / 2 + 0.05, HEARTH.height + 0.03, HEARTH.z));
  // Los leños.
  for (const dz of [-0.16, 0.16]) pieces.push(place(piece(new CylinderGeometry(0.06, 0.06, 0.6, 6), TIMBER, random), hx + 0.46, 0.19, HEARTH.z + dz, tilt(Y, dz * 2).multiply(tilt(Z, Math.PI / 2))));
  // El tiro por fuera, hasta pasar el techo.
  pieces.push(box(0.9, height + rise + 0.6, 1.1, STONE, random, -hw - 0.42, (height + rise + 0.6) / 2, HEARTH.z));
  pieces.push(box(1.05, 0.16, 1.25, STONE_DARK, random, -hw - 0.42, height + rise + 0.62, HEARTH.z));

  // ——— La cocinita (al fondo, a la izquierda): mesada, estante y ollas ———
  const kz = -hd + wall + 0.32;
  pieces.push(box(2.6, 0.9, 0.6, '#9b6f4e', random, -hw + wall + 1.5, 0.45, kz));
  pieces.push(box(2.7, 0.06, 0.66, '#e9dfd2', random, -hw + wall + 1.5, 0.93, kz));
  pieces.push(box(2.4, 0.05, 0.25, TIMBER, random, -hw + wall + 1.5, 1.75, -hd + wall + 0.13));
  for (const [dx, color] of [
    [-0.7, '#7d8a8f'],
    [-0.2, '#c96f5a'],
    [0.4, '#e3c46b'],
  ] as const) pieces.push(place(piece(new CylinderGeometry(0.1, 0.09, 0.16, 8), color, random), -hw + wall + 1.5 + dx, 1.86, -hd + wall + 0.13));
  // A furnished retreat: conversation corner, tea, woven rugs and a bedroom suite.
  const oval = (x: number, z: number, rx: number, rz: number, color: string, y = 0.078) =>
    pieces.push(place(piece(new CylinderGeometry(1, 1, 0.016, 40), color, random), x, y, z, undefined, new Vector3(rx, 1, rz)));
  // La sala, alrededor del fuego: una alfombra entre la chimenea y el sofá del fuego, el otro sofá en L y una mesita.
  oval(-4.95, 0, 1.05, 1.45, '#536f66');
  oval(-4.95, 0, 0.9, 1.3, '#d7c6ab', 0.092);
  oval(-4.95, 0, 0.72, 1.1, '#b67f70', 0.106);
  pieces.push(...sofa(LAP_SOFA, false, random));
  pieces.push(...sofa(SIDE_SOFA, true, random));
  oval(TEA_TABLE.x, TEA_TABLE.z, 0.42, 0.42, TIMBER, 0.48);
  pieces.push(place(piece(new CylinderGeometry(0.1, 0.2, 0.4, 10), TIMBER, random), TEA_TABLE.x, 0.27, TEA_TABLE.z));
  for (const side of [-1, 1]) {
    pieces.push(place(piece(new CylinderGeometry(0.075, 0.06, 0.12, 10), FRAME, random), TEA_TABLE.x + side * 0.16, 0.55, TEA_TABLE.z));
    pieces.push(place(piece(new CylinderGeometry(0.06, 0.06, 0.004, 10), '#69483b', random), TEA_TABLE.x + side * 0.16, 0.612, TEA_TABLE.z));
  }
  // A little breakfast nook for two, and a runner that draws you into the house.
  pieces.push(box(1.65, 0.016, 3.7, '#e1c7a5', random, 0, 0.08, 2.5));
  for (let z = 0.8; z < 4.3; z += 0.16) pieces.push(box(1.52, 0.005, 0.025, '#b88c76', random, 0, 0.091, z));
  oval(4, 2.3, 1.6, 1.7, '#6e8779');
  pieces.push(place(piece(new CylinderGeometry(0.83, 0.83, 0.09, 32), PLANK, random), 4, 0.75, 2.3));
  pieces.push(place(piece(new CylinderGeometry(0.12, 0.28, 0.65, 12), TIMBER, random), 4, 0.39, 2.3));
  for (const side of [-1, 1]) {
    const z = 2.3 + side * 1.12;
    pieces.push(box(1.55, 0.12, 0.42, '#bd8e7e', random, 4, 0.38, z));
    for (const dx of [-0.6, 0.6]) pieces.push(box(0.08, 0.32, 0.34, TIMBER, random, 4 + dx, 0.16, z));
    pieces.push(place(piece(new CylinderGeometry(0.22, 0.22, 0.018, 18), FRAME, random), 4, 0.807, 2.3 + side * 0.5));
    pieces.push(place(piece(new CylinderGeometry(0.07, 0.06, 0.12, 10), '#8caa98', random), 4.4, 0.86, 2.3 + side * 0.45));
  }
  pieces.push(place(piece(new CylinderGeometry(0.1, 0.16, 0.24, 12), '#e6d5be', random), 4, 0.92, 2.3));
  for (let i = 0; i < 5; i++) pieces.push(place(piece(new SphereGeometry(0.075, 7, 5), i % 2 ? '#e5b6a1' : '#f6dfb9', random), 4 + Math.sin(i * 2.4) * 0.13, 1.12 + i % 2 * 0.1, 2.3 + Math.cos(i * 2.4) * 0.13));
  // The porch loveseat: linen cushions, a soft back and two suspension ropes.
  const sz = hd + porch / 2;
  // El asiento a la altura de sentarse (Jorge, 27 nov: «quedamos muy abajo»), poco hondo para que los pies queden fuera.
  pieces.push(box(2.25, 0.14, 0.6, TIMBER, random, -4.4, 0.26, sz - 0.08));
  pieces.push(box(2.15, 0.11, 0.56, '#d4b7a0', random, -4.4, 0.385, sz - 0.08));
  pieces.push(box(2.25, 0.6, 0.12, TIMBER, random, -4.4, 0.7, sz - 0.4));
  for (const side of [-1, 1]) {
    pieces.push(box(0.12, 0.42, 0.9, TIMBER, random, -4.4 + side * 1.1, 0.65, sz));
    pieces.push(place(piece(new CylinderGeometry(0.025, 0.025, porchTop - 0.48, 6), '#d5b98d', random), -4.4 + side * 1.04, (porchTop + 0.48) / 2, sz));
    pieces.push(place(piece(new SphereGeometry(0.22, 10, 6), side < 0 ? '#879c87' : '#c68e83', random), -4.4 + side * 0.86, 0.66, sz - 0.24, tilt(Z, side * 0.35), new Vector3(1, 1, 0.45)));
  }
  // Bedroom: an oversized woven rug, matching bedside tables, lamps and an ottoman.
  oval(BED_AT.x, BED_AT.z + 0.45, 2.25, 2.0, '#ad7b75');
  oval(BED_AT.x, BED_AT.z + 0.45, 2.1, 1.85, '#e3ccbb', 0.09);
  for (const side of [-1, 1]) {
    const x = BED_AT.x + side * 1.85;
    const z = BED_AT.z - 0.65;
    pieces.push(box(0.66, 0.55, 0.62, TIMBER, random, x, 0.32, z));
    pieces.push(box(0.7, 0.06, 0.66, PLANK, random, x, 0.62, z));
    pieces.push(box(0.53, 0.22, 0.025, '#b58f6b', random, x, 0.4, z + 0.32));
    pieces.push(place(piece(new SphereGeometry(0.025, 6, 4), '#dbb676', random), x, 0.4, z + 0.35));
    pieces.push(place(piece(new CylinderGeometry(0.09, 0.14, 0.26, 12), '#c69464', random), x, 0.79, z));
    pieces.push(place(piece(new CylinderGeometry(0.2, 0.29, 0.29, 16), '#f7dfb0', random), x, 1.06, z));
    pieces.push(box(0.43, 0.035, 0.3, '#9e7472', random, x, 0.68, z + 0.12));
  }
  pieces.push(box(1.75, 0.38, 0.5, '#bc8e86', random, BED_AT.x, 0.29, BED_AT.z + 1.95));
  for (const dx of [-0.7, 0.7]) pieces.push(box(0.06, 0.2, 0.36, TIMBER, random, BED_AT.x + dx, 0.14, BED_AT.z + 1.95));
  // Trailing plants and a shelf of well-loved books in the sitting room.
  for (const [x, z] of [[-6.2, -1.55], [5.85, 3.5]]) {
    pieces.push(place(piece(new CylinderGeometry(0.25, 0.18, 0.42, 10), '#d4b59a', random), x, 0.28, z));
    for (let i = 0; i < 7; i++) {
      const a = i * 2.4;
      pieces.push(place(piece(new SphereGeometry(0.23, 6, 4), i % 2 ? '#7f9a72' : '#567b63', random), x + Math.cos(a) * 0.2, 0.62 + i * 0.07, z + Math.sin(a) * 0.2, undefined, new Vector3(0.6, 1.6, 0.6)));
    }
  }
  for (const y of [0.3, 0.85, 1.4]) {
    pieces.push(box(1.6, 0.07, 0.32, TIMBER, random, -0.2, y, -hd + wall + 0.2));
    for (let i = 0; i < 9; i++) pieces.push(box(0.1, 0.25 + i % 3 * 0.05, 0.22, ['#9d7774', '#788a79', '#d4b98c'][i % 3], random, -0.85 + i * 0.16, y + 0.19, -hd + wall + 0.2));
  }
  // Rosas trepando alrededor de la puerta.
  for (let i = 0; i < 12; i++) {
    const a = (i / 11) * Math.PI;
    const r = door / 2 + 0.3;
    pieces.push(place(piece(new SphereGeometry(0.12 + random() * 0.05, 5, 3), i % 3 === 0 ? ROSE : LEAF, random), Math.cos(a) * r, DOOR_HEIGHT - 0.4 + Math.sin(a) * r * 0.8, hd + 0.1));
  }
  pieces.push(...cabinGarden(random));
  // ——— La fogata (JU-62): anillo de piedras, leños cruzados y un tronco para sentarse ———
  for (let i = 0; i < 9; i++) {
    const a = (i / 9) * Math.PI * 2;
    pieces.push(place(piece(new SphereGeometry(0.16 + random() * 0.05, 5, 3), i % 2 ? STONE : STONE_DARK, random, { jitter: 0.03 }), FIRE_AT.x + Math.cos(a) * 0.5, 0.08, FIRE_AT.z + Math.sin(a) * 0.5, undefined, new Vector3(1, 0.7, 1)));
  }
  for (const a of [0.3, 1.35, 2.4]) pieces.push(place(piece(new CylinderGeometry(0.05, 0.06, 0.62, 6), TIMBER, random), FIRE_AT.x, 0.13, FIRE_AT.z, tilt(Y, a).multiply(tilt(X, Math.PI / 2 - 0.35))));
  pieces.push(place(piece(new CircleGeometry(0.42, 9), '#3a2a26', random), FIRE_AT.x, 0.02, FIRE_AT.z, tilt(X, -Math.PI / 2)));
  // El tronco: acostado de lado a lado, con dos cuñas abajo.
  pieces.push(place(piece(new CylinderGeometry(0.2, 0.22, FIRE_BENCH.half * 2, 8), LOG, random), FIRE_BENCH.x, 0.22, FIRE_BENCH.z, tilt(Z, Math.PI / 2)));
  for (const side of [-1, 1]) pieces.push(place(piece(new CircleGeometry(0.2, 8), '#d8b48a', random), FIRE_BENCH.x + side * (FIRE_BENCH.half + 0.005), 0.22, FIRE_BENCH.z, tilt(Y, side * Math.PI / 2)));
  return bake(pieces);
}

/** Lo que brilla (sin luz, color vela): el farol de la puerta. */
export function cottageGlow() {
  const { door } = COTTAGE;
  const hd = COTTAGE.depth / 2;
  // Las llamas de la chimenea y de la fogata se mueven: las dibuja house/Fires.tsx.
  const flames: BufferGeometry[] = [];
  flames.push(place(new BoxGeometry(0.14, 0.2, 0.14), door / 2 + 0.55, 1.85, hd + 0.2));
  for (const side of [-1, 1]) flames.push(place(new CylinderGeometry(0.195, 0.285, 0.28, 16), BED_AT.x + side * 1.85, 1.06, BED_AT.z - 0.65));
  for (let x = -COTTAGE.width / 2 + 0.5; x < COTTAGE.width / 2; x += 0.65) {
    const y = COTTAGE.height - 0.7 - 0.22 * Math.cos(x / COTTAGE.width * Math.PI);
    flames.push(place(new SphereGeometry(0.045, 6, 4), x, y, hd + COTTAGE.porch - 0.2));
  }
  return bakePlain(flames);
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

// La cama de los dos (SC-25, JU-32): de madera, grande y mullida, con cabecera de troncos, sábanas blancas, un edredón
// tejido color miel y almohadas. Sin dosel: así se los ve acostados.
export function bed(random: Random) {
  const { width, length, mattress } = BED;
  const hl = length / 2;
  const pieces: BufferGeometry[] = [];
  pieces.push(box(width + 0.12, 0.28, length, TIMBER, random, 0, 0.2, 0));
  pieces.push(box(width, 0.22, length - 0.08, '#fbf6f0', random, 0, mattress - 0.11, 0));
  // El edredón, a los pies (la mitad de abajo de la cama), con su borde doblado.
  pieces.push(box(width + 0.06, 0.1, length * 0.55, '#d9a86c', random, 0, mattress + 0.02, hl * 0.45));
  pieces.push(box(width + 0.06, 0.12, 0.12, '#fbf6f0', random, 0, mattress + 0.03, hl * 0.45 - length * 0.275));
  pieces.push(box(width + 0.14, 0.24, 0.06, '#d9a86c', random, 0, mattress - 0.08, hl - 0.01));
  for (const side of [-1, 1]) pieces.push(place(piece(new SphereGeometry(0.3, 8, 5), '#ffffff', random), side * 0.42, mattress + 0.07, -hl + 0.32, undefined, new Vector3(1, 0.35, 0.65)));
  // Upholstered headboard, framed in walnut; rounded cushions and a stitched quilt.
  pieces.push(box(width + 0.3, 1.05, 0.16, TIMBER, random, 0, 0.66, -hl - 0.1));
  pieces.push(place(piece(new SphereGeometry(1, 20, 12), '#bb9189', random), 0, 0.82, -hl + 0.01, undefined, new Vector3(width / 2 + 0.04, 0.43, 0.13)));
  for (const x of [-0.7, -0.35, 0, 0.35, 0.7]) pieces.push(place(piece(new SphereGeometry(0.018, 6, 4), '#976b69', random), x, 0.84, -hl + 0.14));
  for (let x = -width / 2 + 0.15; x < width / 2; x += 0.22) {
    pieces.push(box(0.012, 0.006, length * 0.5, '#efd2a4', random, x, mattress + 0.074, hl * 0.45));
  }
  for (let z = 0; z < hl - 0.05; z += 0.22) pieces.push(box(width, 0.006, 0.012, '#efd2a4', random, 0, mattress + 0.075, z));
  for (const side of [-1, 1]) pieces.push(place(piece(new SphereGeometry(0.36, 10, 6), '#e8c3ba', random), side * 0.65, mattress + 0.07, -hl + 0.33, undefined, new Vector3(1.25, 0.3, 0.7)));
  // Un osito en la esquina.
  pieces.push(place(piece(new SphereGeometry(0.1, 6, 4), '#c9a07e', random), width / 2 - 0.2, mattress + 0.14, -hl + 0.7));
  pieces.push(place(piece(new SphereGeometry(0.07, 6, 4), '#c9a07e', random), width / 2 - 0.2, mattress + 0.28, -hl + 0.7));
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
