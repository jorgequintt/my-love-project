// El bosque nuevo (docs/bosque.md, fase 8): parte del mundo de producción (con todo lo que Jorge dejó) y le agrega el
// bosque grande alrededor. Escribe un mundo del editor; no toca producción.
// Uso: node scripts/generar-bosque.ts <mundo de base> <salida>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRandom } from '../shared/src/random.ts';
import { CATALOG } from '../shared/src/world/catalog.ts';
import type { AssetType, Item, Path, Pond, WorldDoc } from '../shared/src/world/types.ts';
import { COTTAGE, toWorld } from '../shared/src/world/cottage.ts';

const [, , basePath, outPath] = process.argv;
if (!basePath || !outPath) throw new Error('Uso: node scripts/generar-bosque.ts <mundo de base> <salida>');
const base = JSON.parse(readFileSync(basePath, 'utf8')) as WorldDoc;
const random = createRandom('bosque-nuevo-1');
const between = (a: number, b: number) => a + random() * (b - a);
const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];

// BQ-10, BQ-11 (borrador).
const RADIUS = 110;
const OLD_GARDEN = 58;
const FOG = { near: 14, far: 80 };

type Vec = { x: number; z: number };
const dist = (a: Vec, b: Vec) => Math.hypot(a.x - b.x, a.z - b.z);

// Los lugares (BQ-20 a BQ-30): centro y radio del claro (sin árboles adentro).
const PLACES = {
  casita: { x: -45, z: 0, r: 14 },
  prado: { x: -35, z: 70, r: 17 },
  islita: { x: -72, z: 15, r: 3 },
  hongos: { x: -55, z: -60, r: 12 },
  jardin: { x: 50, z: 55, r: 15 },
  laguito: { x: 55, z: -20, r: 11 },
  arbol: { x: 75, z: 15, r: 7 },
  pinar: { x: 50, z: -70, r: 4 },
  tronco: { x: -15, z: -70, r: 5 },
  mirador: { x: 0, z: -100, r: 7 },
  luciernagas: { x: -5, z: 95, r: 10 },
};

const objects: Record<string, Item[]> = structuredClone(base.objects) as Record<string, Item[]>;
// Lo natural del jardín de hoy (árboles, arbustos, rocas, pasto y flores) se puede despejar para el claro de la casita
// y los senderos nuevos; lo que Jorge puso a mano (faroles, bancos, la feria, la glorieta) nunca se toca.
const NATURAL = new Set<string>(['tree-round', 'tree-pine', 'tree-blossom', 'willow', 'cypress', 'bush', 'bush-flowering', 'rock', 'grass', 'fern', 'flower-rose', 'flower-candle', 'flower-pink', 'flower-lavender', 'flower-wine', 'lavender', 'topiary', 'rosebush']);
let cleared = 0;
let nextId = 0;
// Lo que ocupa lugar (para no encimar): lo de siempre y lo nuevo.
const taken: { x: number; z: number; r: number }[] = [];
for (const [type, items] of Object.entries(objects)) {
  const entry = CATALOG[type as AssetType];
  if (!entry || entry.collide === null) continue;
  for (const item of items) taken.push({ x: item.x, z: item.z, r: Math.max(entry.collide * item.s, 0.4) });
}
const free = (x: number, z: number, r: number) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);

function put(type: AssetType, x: number, z: number, options: { s?: number; r?: number; block?: number } = {}) {
  const entry = CATALOG[type];
  const s = options.s ?? between(entry.scale[0], entry.scale[1]);
  const item: Item = { id: `b${(nextId++).toString(36)}`, x: round(x), z: round(z), r: round(options.r ?? random() * Math.PI * 2), s: round(s), v: Math.floor(random() * 3) };
  (objects[type] ??= []).push(item);
  const block = options.block ?? (entry.collide === null ? 0 : entry.collide * s);
  if (block > 0) taken.push({ x: item.x, z: item.z, r: block });
  return item;
}
const round = (v: number) => Math.round(v * 100) / 100;

// ——— Senderos (BQ-12) ———
// (Despejar lo de siempre se hace después de trazarlos; ver «despejar».)
const paths: Path[] = structuredClone(base.paths);
const newPaths: Vec[][] = [];
function path(id: string, points: Vec[]) {
  paths.push({ id, points: points.map((p) => ({ x: round(p.x), z: round(p.z) })), width: 1.6 });
  newPaths.push(points);
}
// El anillo, con curvas suaves.
const ring: Vec[] = [];
for (let i = 0; i <= 64; i++) {
  const a = (i / 64) * Math.PI * 2;
  const r = 64 + Math.sin(a * 3) * 2.5 + Math.sin(a * 7 + 1) * 1.2;
  ring.push({ x: Math.sin(a) * r, z: Math.cos(a) * r });
}
path('anillo', ring);
path('casita-claro', [{ x: -39, z: 1 }, { x: -25, z: 4 }, { x: -12, z: 3 }, { x: -7, z: 3 }]);
path('casita-feria', [{ x: -41, z: 6 }, { x: -30, z: 20 }, { x: -14, z: 33 }]);
path('casita-anillo', [{ x: -52, z: 0 }, { x: -64, z: 0 }]);
path('fuente-mirador', [{ x: 0, z: -36 }, { x: 0, z: -64 }, { x: 2, z: -80 }, { x: 0, z: -94 }]);
path('feria-luciernagas', [{ x: -6, z: 50 }, { x: -5, z: 64 }, { x: -6, z: 80 }, { x: -5, z: 88 }]);
path('al-arbol', [{ x: 64, z: 3 }, { x: 70, z: 10 }]);
path('al-prado', [{ x: -30, z: 56 }, { x: -33, z: 62 }]);
path('al-jardin', [{ x: 44, z: 46 }, { x: 48, z: 41 }]);
path('al-laguito', [{ x: 62, z: -12 }, { x: 64, z: -8 }]);
path('al-pinar', [{ x: 46, z: -47 }, { x: 49, z: -62 }]);
path('a-los-hongos', [{ x: -45, z: -46 }, { x: -52, z: -53 }]);
path('al-tronco', [{ x: -12, z: -62 }, { x: -14, z: -66 }]);

// Despejar: el claro de la casita, y un pasillo por los senderos nuevos (más ancho para los árboles).
const segDistRaw = (p: Vec, a: Vec, b: Vec) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};
for (const [type, items] of Object.entries(objects)) {
  if (!NATURAL.has(type)) continue;
  const tree = type.startsWith('tree') || type === 'willow' || type === 'cypress';
  objects[type] = items.filter((item) => {
    const inClearing = dist(item, PLACES.casita) < PLACES.casita.r + (tree ? 3 : 0);
    const onPath = newPaths.some((points) => points.some((a, i) => i > 0 && segDistRaw(item, points[i - 1], a) < (tree ? 2.6 : 1.1)));
    if (inClearing || onPath) cleared++;
    return !inClearing && !onPath;
  });
}
taken.length = 0;
for (const [type, items] of Object.entries(objects)) {
  const entry = CATALOG[type as AssetType];
  if (!entry || entry.collide === null) continue;
  for (const item of items) taken.push({ x: item.x, z: item.z, r: Math.max(entry.collide * item.s, 0.4) });
}

const segDist = (p: Vec, a: Vec, b: Vec) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz || 1)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};
const allPaths = paths.map((p) => p.points);
const nearPath = (p: Vec, margin: number) => allPaths.some((points) => points.some((a, i) => i > 0 && segDist(p, points[i - 1], a) < margin));

// ——— El arroyo (BQ-21): poco hondo, se cruza caminando ———
const ponds: Pond[] = structuredClone(base.ponds);
const creek: Vec[] = [];
const course = [
  { x: -80, z: 110 },
  { x: -80, z: 70 },
  { x: -72, z: 40 },
  { x: -76, z: 10 },
  { x: -68, z: -20 },
  { x: -74, z: -60 },
  { x: -70, z: -110 },
];
for (let i = 1; i < course.length; i++) {
  const a = course[i - 1];
  const b = course[i];
  const steps = Math.ceil(dist(a, b) / 2.6);
  for (let k = 0; k < steps; k++) {
    const t = k / steps;
    const p = { x: a.x + (b.x - a.x) * t + Math.sin((a.z + t) * 0.4) * 0.8, z: a.z + (b.z - a.z) * t };
    if (Math.hypot(p.x, p.z) > RADIUS - 3) continue;
    // La islita queda seca, rodeada de agua.
    if (dist(p, PLACES.islita) < PLACES.islita.r + 0.6) {
      for (const side of [-1, 1]) ponds.push({ id: `arroyo-${creek.length}-${side}`, x: round(p.x + side * 4.6), z: round(p.z), radius: 2.1, shallow: true });
      creek.push(p);
      continue;
    }
    ponds.push({ id: `arroyo-${creek.length}`, x: round(p.x), z: round(p.z), radius: round(between(2.1, 2.8)), shallow: true });
    creek.push(p);
  }
}
const inCreek = (p: Vec, margin: number) => ponds.some((pond) => pond.shallow && Math.hypot(pond.x - p.x, pond.z - p.z) < pond.radius + margin);
// Juncos y nenúfares en la orilla; piedras de paso hacia la islita; un puentecito de troncos (el muelle) más abajo.
for (const p of creek) {
  for (let k = 0; k < 2; k++) {
    const a = random() * Math.PI * 2;
    put('reeds', p.x + Math.cos(a) * between(2.4, 3.2), p.z + Math.sin(a) * between(2.4, 3.2));
  }
  if (random() < 0.4) put('lily', p.x + between(-1.2, 1.2), p.z + between(-1.2, 1.2));
}
for (let i = 0; i < 4; i++) put('stepping-stone', PLACES.islita.x + 3.2 - i * 0.05 + i * 0.9, PLACES.islita.z + (i % 2 ? 0.4 : -0.4), { s: 1 });
put('willow', PLACES.islita.x, PLACES.islita.z, { s: 1.15 });
put('pier', -69, -20, { r: Math.PI / 2, s: 1.1 });

// ——— Los lugares ———
// La casita (BQ-20, SC-29): en el centro del claro, con la puerta hacia el Claro de la luna (este); la cama de los dos
// adentro, en el rincón del fondo, con la cabecera contra la pared de atrás.
const HOUSE_R = Math.PI / 2;
const house = put('cottage', PLACES.casita.x, PLACES.casita.z, { s: 1, r: HOUSE_R, block: 0 });
{
  const at = toWorld(house, -2.1, -COTTAGE.depth / 2 + COTTAGE.wall + 0.08 + 1.05);
  put('bed', at.x, at.z, { s: 1, r: HOUSE_R, block: 0 });
  // El cofre de las notitas, adentro, bajo la ventana del frente a la derecha; el buzón, afuera junto a la puerta.
  const box = toWorld(house, 2.9, COTTAGE.depth / 2 - COTTAGE.wall - 0.45);
  put('chest', box.x, box.z, { s: 1, r: HOUSE_R + Math.PI, block: 0 });
  const post = toWorld(house, 2.4, COTTAGE.depth / 2 + 1.6);
  put('mailbox', post.x, post.z, { s: 1, r: HOUSE_R, block: 0 });
}
// El columpio en un árbol grande, y flores alrededor.
put('tree-round', -54, 9, { s: 1.3 });
put('swing', -51.5, 7, { r: -0.6, s: 1 });
for (let i = 0; i < 40; i++) {
  const a = random() * Math.PI * 2;
  const r = between(6, 12);
  const p = { x: PLACES.casita.x + Math.cos(a) * r, z: PLACES.casita.z + Math.sin(a) * r };
  if (!nearPath(p, 1.4)) put(pick(['flower-rose', 'flower-pink', 'flower-lavender', 'flower-candle'] as const), p.x, p.z);
}
// El prado (BQ-22): abierto, lleno de flores; en el medio, un círculo de hongos chiquitos.
for (let i = 0; i < 700; i++) {
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(random()) * PLACES.prado.r;
  const p = { x: PLACES.prado.x + Math.cos(a) * r, z: PLACES.prado.z + Math.sin(a) * r };
  if (Math.hypot(p.x - PLACES.prado.x, p.z - PLACES.prado.z) < 3.2 || nearPath(p, 1)) continue;
  put(random() < 0.3 ? 'grass' : pick(['flower-pink', 'flower-lavender', 'flower-candle', 'flower-rose', 'flower-wine', 'lavender'] as const), p.x, p.z);
}
for (let i = 0; i < 9; i++) {
  const a = (i / 9) * Math.PI * 2;
  put('mushroom-giant', PLACES.prado.x + Math.sin(a) * 2.4, PLACES.prado.z + Math.cos(a) * 2.4, { s: between(0.22, 0.3), block: 0.1 });
}
// El bosque de los hongos (BQ-23).
for (let i = 0; i < 14; i++) {
  const a = random() * Math.PI * 2;
  const r = between(2, PLACES.hongos.r);
  const p = { x: PLACES.hongos.x + Math.cos(a) * r, z: PLACES.hongos.z + Math.sin(a) * r };
  if (free(p.x, p.z, 1.6) && !nearPath(p, 1.8)) put('mushroom-giant', p.x, p.z, { s: between(0.9, 1.6) });
}
for (let i = 0; i < 40; i++) {
  const a = random() * Math.PI * 2;
  const r = between(1, PLACES.hongos.r + 3);
  put('fern', PLACES.hongos.x + Math.cos(a) * r, PLACES.hongos.z + Math.sin(a) * r);
}
// El jardín secreto (BQ-24): un cuadrado de setos con un laberintito; la entrada (arco de seto) al sur.
{
  const { x: cx, z: cz } = PLACES.jardin;
  const half = 12;
  const hedgeLine = (ax: number, az: number, bx: number, bz: number, skip?: Vec) => {
    const length = Math.hypot(bx - ax, bz - az);
    const n = Math.round(length / 2);
    for (let i = 0; i < n; i++) {
      const t = (i + 0.5) / n;
      const p = { x: ax + (bx - ax) * t, z: az + (bz - az) * t };
      if (skip && dist(p, skip) < 1.6) continue;
      put('hedge', p.x, p.z, { s: 1, r: Math.atan2(bx - ax, bz - az) + Math.PI / 2 });
    }
  };
  const gate = { x: cx, z: cz - half };
  hedgeLine(cx - half, cz - half, cx + half, cz - half, gate);
  hedgeLine(cx + half, cz - half, cx + half, cz + half);
  hedgeLine(cx + half, cz + half, cx - half, cz + half);
  hedgeLine(cx - half, cz + half, cx - half, cz - half);
  put('hedge-arch', gate.x, gate.z, { s: 1, r: 0 });
  // El laberintito: tres muros con un paso cada uno, alternando el lado.
  hedgeLine(cx - half, cz - 6, cx + half - 4, cz - 6);
  hedgeLine(cx - half + 4, cz, cx + half, cz);
  hedgeLine(cx - half, cz + 5.5, cx + half - 7, cz + 5.5);
  // Adentro, al fondo: la fuentecita, la banca y los rosales en arco.
  put('fountain', cx + 4, cz + 8.5, { s: 0.7 });
  put('bench', cx - 4, cz + 9.5, { r: Math.PI, s: 1 });
  put('pergola', cx - 4, cz + 7.5, { r: 0, s: 1 });
  for (let i = 0; i < 6; i++) put('rosebush', cx - 10 + i * 4, cz + 10.6, { s: between(0.8, 1.1) });
  for (let i = 0; i < 30; i++) put(pick(['flower-rose', 'flower-wine', 'flower-pink'] as const), cx + between(-10, 10), cz + between(6.6, 10.4));
}
// El laguito (BQ-25): agua de verdad (no se cruza), un bote, nenúfares, un sauce y una banca en la orilla.
ponds.push({ id: 'laguito', x: PLACES.laguito.x, z: PLACES.laguito.z, radius: 6.5 });
put('rowboat', PLACES.laguito.x + 1.5, PLACES.laguito.z + 1, { r: 0.8, block: 0 });
for (let i = 0; i < 10; i++) {
  const a = random() * Math.PI * 2;
  put('lily', PLACES.laguito.x + Math.cos(a) * between(1.5, 5), PLACES.laguito.z + Math.sin(a) * between(1.5, 5));
}
for (let i = 0; i < 16; i++) {
  const a = random() * Math.PI * 2;
  put('reeds', PLACES.laguito.x + Math.cos(a) * between(6.4, 7.4), PLACES.laguito.z + Math.sin(a) * between(6.4, 7.4));
}
put('willow', PLACES.laguito.x + 7, PLACES.laguito.z + 6, { s: 1.2 });
put('bench', PLACES.laguito.x - 8.2, PLACES.laguito.z + 2, { r: Math.PI / 2 + 0.3, s: 1 });
// El árbol viejo (BQ-26), con piedras y helechos al pie.
put('tree-old', PLACES.arbol.x, PLACES.arbol.z, { s: 1, r: -Math.PI / 2 + 0.2 });
for (let i = 0; i < 10; i++) {
  const a = random() * Math.PI * 2;
  put(i < 3 ? 'rock' : 'fern', PLACES.arbol.x + Math.cos(a) * between(2.6, 5), PLACES.arbol.z + Math.sin(a) * between(2.6, 5));
}
// El tronco caído (BQ-28), al lado del sendero.
put('fallen-log', PLACES.tronco.x - 2, PLACES.tronco.z - 1, { r: 0.4, s: 1, block: 0 });
// El mirador (BQ-29): una banca mirando al borde, farolitos y velas.
put('bench', PLACES.mirador.x, PLACES.mirador.z - 2, { r: Math.PI, s: 1 });
put('hook-lantern', PLACES.mirador.x - 2.2, PLACES.mirador.z - 1.6, { s: 1 });
put('hook-lantern', PLACES.mirador.x + 2.2, PLACES.mirador.z - 1.6, { s: 1 });
put('candles', PLACES.mirador.x + 1, PLACES.mirador.z - 3.2, { s: 1 });
// El campo de luciérnagas (BQ-30): pasto alto y flores vela.
for (let i = 0; i < 260; i++) {
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(random()) * PLACES.luciernagas.r;
  const p = { x: PLACES.luciernagas.x + Math.cos(a) * r, z: PLACES.luciernagas.z + Math.sin(a) * r };
  if (!nearPath(p, 1)) put(random() < 0.65 ? 'grass' : 'flower-candle', p.x, p.z, { s: between(0.9, 1.25) });
}

// ——— Farolitos por los senderos nuevos (BQ-13) ———
for (const points of newPaths) {
  let carried = 0;
  for (let i = 1; i < points.length; i++) {
    const a = points[i - 1];
    const b = points[i];
    const length = dist(a, b);
    for (let d = 16 - carried; d < length; d += 16) {
      const t = d / length;
      const side = Math.round(d) % 2 === 0 ? 1 : -1;
      const nx = -(b.z - a.z) / length;
      const nz = (b.x - a.x) / length;
      const p = { x: a.x + (b.x - a.x) * t + nx * 1.5 * side, z: a.z + (b.z - a.z) * t + nz * 1.5 * side };
      if (free(p.x, p.z, 0.6) && !inCreek(p, 0.5)) put(random() < 0.5 ? 'lantern' : 'hook-lantern', p.x, p.z, { s: 1 });
    }
    carried = (carried + length) % 16;
  }
}

// ——— El bosque alrededor ———
const clearing = (p: Vec) => Object.values(PLACES).some((place) => dist(p, place) < place.r);
// Qué árboles crecen dónde: el pinar y los hongos más oscuros; cerca del agua, sauces; el resto, mezclado.
function treeFor(p: Vec): AssetType {
  if (dist(p, PLACES.pinar) < 18 || dist(p, PLACES.hongos) < 22) return random() < 0.85 ? 'tree-pine' : 'tree-round';
  if (inCreek(p, 4) && random() < 0.25) return 'willow';
  if (dist(p, PLACES.prado) < 28 || dist(p, PLACES.casita) < 24) return pick(['tree-blossom', 'tree-round', 'tree-blossom', 'tree-round', 'tree-pine'] as const);
  if (dist(p, PLACES.jardin) < 22) return pick(['cypress', 'tree-round', 'tree-blossom'] as const);
  return pick(['tree-round', 'tree-pine', 'tree-round', 'tree-pine', 'tree-blossom'] as const);
}
// Más tupido hacia el borde y en el pinar (BQ-40); más abierto cerca de los lugares.
function spacing(p: Vec) {
  const r = Math.hypot(p.x, p.z);
  if (dist(p, PLACES.pinar) < 16) return 3.4;
  if (r > RADIUS - 8) return 3.2;
  return 5.2;
}
let tries = 0;
let trees = 0;
while (tries++ < 60000) {
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(between((OLD_GARDEN / (RADIUS + 6)) ** 2, 1)) * (RADIUS + 6);
  const p = { x: Math.sin(a) * r, z: Math.cos(a) * r };
  const nearCasita = dist(p, PLACES.casita) < 26;
  if (r < OLD_GARDEN && !nearCasita) continue;
  if (clearing(p) || nearPath(p, 2.4) || inCreek(p, 1.2)) continue;
  if (!free(p.x, p.z, spacing(p) / 2)) continue;
  put(treeFor(p), p.x, p.z, { block: spacing(p) / 2 });
  trees++;
}
// Lo de abajo: arbustos, helechos, piedras, pasto y alguna flor, repartidos.
let under = 0;
for (let i = 0; i < 9000; i++) {
  const a = random() * Math.PI * 2;
  const r = Math.sqrt(between((OLD_GARDEN / RADIUS) ** 2, 1)) * RADIUS;
  const p = { x: Math.sin(a) * r, z: Math.cos(a) * r };
  if (r < OLD_GARDEN && dist(p, PLACES.casita) > 26) continue;
  if (nearPath(p, 1.1) || inCreek(p, 0.3) || dist(p, PLACES.casita) < 5 || dist(p, PLACES.jardin) < 13) continue;
  const roll = random();
  const type: AssetType = roll < 0.55 ? 'grass' : roll < 0.68 ? 'fern' : roll < 0.78 ? 'bush' : roll < 0.84 ? 'bush-flowering' : roll < 0.88 ? 'rock' : pick(['flower-pink', 'flower-lavender', 'flower-candle', 'flower-rose'] as const);
  const entry = CATALOG[type];
  if (entry.collide !== null && !free(p.x, p.z, entry.collide)) continue;
  put(type, p.x, p.z);
  under++;
}

const doc: WorldDoc = {
  ...base,
  // Aparecen frente a la puerta de la casita, mirándola (BQ-2).
  spawn: { ...toWorld(house, 0, COTTAGE.depth / 2 + 3), yaw: HOUSE_R + Math.PI },
  walkRadius: RADIUS,
  atmosphere: { ...base.atmosphere, fogNear: FOG.near, fogFar: FOG.far },
  objects,
  paths,
  ponds,
};
writeFileSync(outPath, JSON.stringify(doc));
const count = Object.values(objects).reduce((sum, items) => sum + items.length, 0);
console.log(`Despejados para la casita y los senderos: ${cleared} árboles y plantas de antes.`);
console.log(`Bosque: ${trees} árboles nuevos, ${under} plantas, ${ponds.length} charcos del arroyo y lagos, ${paths.length} senderos, ${count} objetos en total.`);
