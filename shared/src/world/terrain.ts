import type { Obstacle } from '../simulation.ts';

/**
 * El mapa grande (JU-50 a JU-52, `docs/juntos-mapa.svg`): el bosque de hoy queda plano y al norte (z negativa) el
 * suelo sube: las faldas con sus prados, el lago en una terraza con la cascada que cae de una peña, y la montaña con
 * su sendero en zigzag hasta la cumbre (suave: se sube por cualquier lado; el sendero es la guía). Alrededor del norte, lomas que cierran el borde sin
 * que se vea un muro (CV-5).
 *
 * El relieve es el mismo para todos (el teléfono, el servidor, el generador): `terrainHeight` interpola una
 * cuadrícula de TERRAIN_STEP m con los mismos triángulos que dibuja el suelo, así los pies, los senderos y las cosas
 * quedan exactamente sobre lo que se ve. *borrador*: todas las medidas.
 */
export type Circle = { x: number; z: number; r: number };
type Vec = { x: number; z: number };

// La cuadrícula del relieve: el lado de cada cuadro (m) y hasta dónde llega.
export const TERRAIN_STEP = 4;
export const TERRAIN_MIN_X = -320;
export const TERRAIN_MAX_X = 320;
export const TERRAIN_MIN_Z = -480;
export const TERRAIN_MAX_Z = 320;
const COLS = (TERRAIN_MAX_X - TERRAIN_MIN_X) / TERRAIN_STEP;
const ROWS = (TERRAIN_MAX_Z - TERRAIN_MIN_Z) / TERRAIN_STEP;

// Las faldas: el suelo sube de a poco desde el borde del bosque (z = −95) hasta su altura (z = −215).
const FALDAS = { from: -95, to: -215, height: 7 };
// La montaña: centro, radio de su base y altura de la cumbre sobre las faldas.
export const MOUNTAIN = { x: 0, z: -262, r: 112, height: 33 };
// La cumbre, plana, con el mirador.
export const SUMMIT = { x: 0, z: -255, r: 8 };
// El lago: una elipse en una terraza; su agua queda a `level` (se calcula del relieve).
export const LAKE = { x: 55, z: -150, rx: 30, rz: 18 };
// La peña de la cascada, en la orilla de atrás del lago (no se sube: es de roca).
export const CRAG = { x: 76, z: -182, r: 11, height: 15 };
// La cascada: de lo alto de la peña al lago.
export const FALLS = { top: { x: 71.5, z: -176.5 }, bottom: { x: 64, z: -166 } };
// La cueva, en la ladera del oeste: su piso plano y su radio (por dentro).
export const CAVE = { x: -60, z: -214, r: 5.5, door: 0.6 };
// Por dónde se camina, además del bosque: las faldas y la montaña (círculos que se unen al del bosque).
export const NORTH_BOUNDS: readonly Circle[] = [
  { x: 0, z: -165, r: 100 },
  { x: 0, z: -262, r: 82 },
];

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};
const mix = (a: number, b: number, t: number) => a + (b - a) * t;

/** Cuánto queda afuera de lo caminable (m; negativo: adentro). `forest`: el radio del bosque. */
export function outsideDistance(x: number, z: number, forest = 110) {
  let best = Math.hypot(x, z) - forest;
  for (const c of NORTH_BOUNDS) best = Math.min(best, Math.hypot(x - c.x, z - c.z) - c.r);
  return best;
}

/** Lo más cerca de un camino (polilínea): la distancia y el punto. */
export function nearestOnPath(points: readonly Vec[], x: number, z: number) {
  let best = { d: Infinity, x: 0, z: 0 };
  for (let i = 0; i < points.length - 1; i++) {
    const a = points[i];
    const b = points[i + 1];
    const dx = b.x - a.x;
    const dz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * dx + (z - a.z) * dz) / (dx * dx + dz * dz)));
    const px = a.x + dx * t;
    const pz = a.z + dz * t;
    const d = Math.hypot(x - px, z - pz);
    if (d < best.d) best = { d, x: px, z: pz };
  }
  return best;
}

// Ondulación suave (sin texturas), para que las faldas y las lomas no se vean lisas.
const roll = (x: number, z: number) => Math.sin(x * 0.045 + Math.sin(z * 0.03) * 1.7) * Math.cos(z * 0.05 - x * 0.02);

/** La montaña con las faldas (sin el lago ni los pisos planos). */
function landform(x: number, z: number) {
  // Las faldas suben con la z; en el bosque (z > −95) todo es plano.
  const rise = smoothstep(FALDAS.from, FALDAS.to, z);
  let h = FALDAS.height * rise + rise * 1.2 * roll(x, z);
  // La montaña: una campana suave (la cumbre redonda y las laderas que se abren abajo).
  const t = Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z) / MOUNTAIN.r;
  if (t < 1) h += MOUNTAIN.height * (1 - t * t) ** 2 * (1 + 0.05 * roll(x * 2, z * 2));
  // Las lomas alrededor del norte, del otro lado del borde: cierran la vista sin muro.
  const out = outsideDistance(x, z);
  const north = smoothstep(-90, -130, z);
  if (out > 0 && north > 0) h += north * 24 * smoothstep(3, 50, out) * (0.75 + 0.25 * roll(x * 1.7, z * 1.3));
  // La peña de la cascada: roca con paredes casi verticales y la cima redondeada.
  const crag = Math.hypot(x - CRAG.x, z - CRAG.z);
  if (crag < CRAG.r + 4) h = Math.max(h, mix(h, CRAG.height + 3 * (1 - (crag / CRAG.r) ** 2) + 1.6 * roll(x * 4, z * 4), smoothstep(CRAG.r + 4, CRAG.r - 1, crag)));
  return h;
}

// El agua del lago: la altura de las faldas en su centro, un poco hundida.
export const LAKE_LEVEL = Math.round((landform(LAKE.x, LAKE.z) - 0.2) * 100) / 100;

/**
 * El sendero en zigzag, del mirador del bosque a la cumbre: cruza las faldas y en la montaña sube con una pendiente
 * fija (SLOPE) casi a lo largo de las curvas de nivel, y da la vuelta cuando se aleja de la línea de la cumbre.
 */
const SLOPE = 0.2;
function traceZigzag(): Vec[] {
  const points: Vec[] = [{ x: 0, z: -96 }, { x: -24, z: -128 }];
  let x = 4;
  let z = -156;
  points.push({ x, z });
  let side = -1;
  let walked = 0;
  for (let step = 0; step < 2000; step++) {
    // Cerca de la cumbre (casi plana) sube derecho.
    if (Math.hypot(x - SUMMIT.x, z - SUMMIT.z) < 24) break;
    const gx = (landform(x + 0.5, z) - landform(x - 0.5, z)) / 1;
    const gz = (landform(x, z + 0.5) - landform(x, z - 0.5)) / 1;
    const steep = Math.hypot(gx, gz) || 1e-6;
    const nx = gx / steep;
    const nz = gz / steep;
    // A lo largo de la curva de nivel, hacia el lado de ahora.
    let cx = -nz;
    let cz = nx;
    if (cx * side < 0) {
      cx = -cx;
      cz = -cz;
    }
    const up = Math.min(1, SLOPE / steep);
    const along = Math.sqrt(1 - up * up);
    x += cx * along + nx * up;
    z += cz * along + nz * up;
    walked += 1;
    // La vuelta: cuando se aleja de la línea que baja de la cumbre (más ancho abajo, más angosto arriba).
    const reach = Math.max(8, 0.5 * Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z));
    if ((x - SUMMIT.x) * side > reach) {
      side = -side;
      points.push({ x, z });
      walked = 0;
    } else if (walked >= 6) {
      points.push({ x, z });
      walked = 0;
    }
  }
  points.push({ x: SUMMIT.x, z: SUMMIT.z + 3 });
  return points.map((p) => ({ x: Math.round(p.x * 10) / 10, z: Math.round(p.z * 10) / 10 }));
}
export const ZIGZAG: readonly Vec[] = traceZigzag();

/** Un ramal: del punto del zigzag más parecido en altura (y del lado de `side`) a su destino. */
function branch(to: Vec, height: number, side: (p: Vec) => boolean): Vec[] {
  let from = ZIGZAG[0];
  for (const p of ZIGZAG) if (side(p) && Math.abs(landform(p.x, p.z) - height) < Math.abs(landform(from.x, from.z) - height)) from = p;
  const mid = { x: (from.x + to.x) / 2, z: (from.z + to.z) / 2 };
  return [from, mid, to];
}
// El ramal a la cueva (llega a su puerta) y el ramal al lago (a su orilla del sur).
export const CAVE_PATH: readonly Vec[] = branch({ x: CAVE.x + 7.5, z: CAVE.z + 2.5 }, landform(CAVE.x, CAVE.z), (p) => p.x < -10);
export const LAKE_PATH: readonly Vec[] = branch({ x: LAKE.x - 14, z: LAKE.z + 18 }, LAKE_LEVEL, (p) => p.z > -175);

/** La altura del relieve sin interpolar (lo que se muestrea en cada punto de la cuadrícula). */
export function rawHeight(x: number, z: number) {
  if (z > FALDAS.from + 5 && outsideDistance(x, z) < 60) return 0;
  let h = landform(x, z);
  // El lago: un cuenco con su orilla; afuera, una berma suave que lo sostiene en su terraza.
  const e = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  if (e < 2.2) {
    const bowl = e < 1 ? LAKE_LEVEL - 1.6 * (1 - e) ** 0.7 : LAKE_LEVEL + 0.35 * smoothstep(1, 1.25, e);
    h = mix(bowl, h, smoothstep(1.25, 2.2, e));
  }
  // La cumbre y el piso de la cueva, planos.
  const summit = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
  if (summit < SUMMIT.r + 5) h = mix(SUMMIT_HEIGHT, h, smoothstep(SUMMIT.r, SUMMIT.r + 5, summit));
  const cave = Math.hypot(x - CAVE.x, z - CAVE.z);
  if (cave < CAVE.r + 4) h = mix(CAVE_FLOOR, h, smoothstep(CAVE.r, CAVE.r + 4, cave));
  return h;
}
export const SUMMIT_HEIGHT = Math.round(landform(SUMMIT.x, SUMMIT.z) * 100) / 100;
export const CAVE_FLOOR = Math.round(landform(CAVE.x, CAVE.z) * 100) / 100;

// La cuadrícula, armada la primera vez que se pide.
let grid: Float32Array | null = null;
function heights() {
  if (grid) return grid;
  grid = new Float32Array((COLS + 1) * (ROWS + 1));
  for (let j = 0; j <= ROWS; j++) {
    for (let i = 0; i <= COLS; i++) grid[j * (COLS + 1) + i] = rawHeight(TERRAIN_MIN_X + i * TERRAIN_STEP, TERRAIN_MIN_Z + j * TERRAIN_STEP);
  }
  return grid;
}

/** La altura de un punto de la cuadrícula (i de oeste a este, j de norte a sur). */
export function gridHeight(i: number, j: number) {
  const ci = Math.max(0, Math.min(COLS, i));
  const cj = Math.max(0, Math.min(ROWS, j));
  return heights()[cj * (COLS + 1) + ci];
}
export const TERRAIN_COLS = COLS;
export const TERRAIN_ROWS = ROWS;

/**
 * La altura del suelo en (x, z): la de los triángulos del suelo. Cada cuadro se parte en dos por la diagonal que va
 * de su esquina (i+1, j) a la (i, j+1), igual que lo dibuja el teléfono (world/Terrain.tsx).
 */
export function terrainHeight(x: number, z: number) {
  if (z > FALDAS.from + 9) return 0;
  const gx = (x - TERRAIN_MIN_X) / TERRAIN_STEP;
  const gz = (z - TERRAIN_MIN_Z) / TERRAIN_STEP;
  const i = Math.floor(gx);
  const j = Math.floor(gz);
  if (i < 0 || j < 0 || i >= COLS || j >= ROWS) return 0;
  const u = gx - i;
  const v = gz - j;
  const a = gridHeight(i, j);
  const b = gridHeight(i + 1, j);
  const c = gridHeight(i, j + 1);
  const d = gridHeight(i + 1, j + 1);
  if (u + v <= 1) return a + (b - a) * u + (c - a) * v;
  return d + (c - d) * (1 - u) + (b - d) * (1 - v);
}

/** Dónde se apoya una cosa: en el suelo, o flotando en el agua del lago (el bote, los nenúfares). */
export function restHeight(x: number, z: number) {
  const e = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  return e < 1.02 ? Math.max(LAKE_LEVEL, terrainHeight(x, z)) : terrainHeight(x, z);
}

/** Lo que no se cruza caminando en el norte: el lago, la peña y las paredes de la cueva. */
export function northObstacles(): Obstacle[] {
  const obstacles: Obstacle[] = [];
  // El lago: círculos a lo largo de su eje largo, un poco adentro de la orilla.
  for (let dx = -26; dx <= 26; dx += 3.25) {
    const half = LAKE.rz * Math.sqrt(Math.max(0, 1 - (dx / LAKE.rx) ** 2)) * 0.97;
    if (half > 1.5) obstacles.push({ kind: 'circle', x: LAKE.x + dx, z: LAKE.z, radius: half });
  }
  obstacles.push({ kind: 'circle', x: CRAG.x, z: CRAG.z, radius: CRAG.r + 1 });
  // La cueva: un anillo de rocas con la entrada hacia el sendero (el este).
  const door = CAVE_DOOR_YAW;
  for (let k = 0; k < 28; k++) {
    const a = (k / 28) * Math.PI * 2;
    const off = Math.atan2(Math.sin(a - door), Math.cos(a - door));
    if (Math.abs(off) < CAVE.door) continue;
    obstacles.push({ kind: 'circle', x: CAVE.x + Math.sin(a) * (CAVE.r + 0.5), z: CAVE.z + Math.cos(a) * (CAVE.r + 0.5), radius: 0.8 });
  }
  return obstacles;
}

/** Hacia dónde mira la entrada de la cueva (el ángulo de three.js alrededor de y: 0 es +z). */
export const CAVE_DOOR_YAW = Math.atan2(CAVE_PATH[2].x - CAVE.x, CAVE_PATH[2].z - CAVE.z);
