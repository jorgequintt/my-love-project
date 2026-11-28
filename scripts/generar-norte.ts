// El mapa grande (docs/juntos.md, JU-50 a JU-52): le agrega a un mundo del editor el norte (las faldas, el lago, la
// montaña): sus senderos, sus plantas, árboles y rocas, la banca de la cumbre, el muelle y los faroles del sendero.
// Lo que ya puso Jorge no se toca, salvo lo natural (pasto, flores, árboles) que queda encima del sendero nuevo.
// Se puede correr varias veces: primero quita lo que agregó la vez anterior (ids «n…», senderos «norte-…»).
// Uso: node scripts/generar-norte.ts <mundo de base> <salida>
import { readFileSync, writeFileSync } from 'node:fs';
import { createRandom } from '../shared/src/random.ts';
import { CATALOG } from '../shared/src/world/catalog.ts';
import type { AssetType, Item, WorldDoc } from '../shared/src/world/types.ts';
import { CAVE, CAVE_PATH, CRAG, LAKE, LAKE_PATH, MOUNTAIN, SUMMIT, ZIGZAG, nearestOnPath, outsideDistance, terrainHeight } from '../shared/src/world/terrain.ts';

const [, , basePath, outPath] = process.argv;
if (!basePath || !outPath) throw new Error('Uso: node scripts/generar-norte.ts <mundo de base> <salida>');
const doc = JSON.parse(readFileSync(basePath, 'utf8')) as WorldDoc;
const random = createRandom('el-norte-1');
const between = (a: number, b: number) => a + random() * (b - a);
const round = (v: number) => Math.round(v * 100) / 100;

const objects = doc.objects as Record<string, Item[]>;
// Lo de la vez anterior, fuera.
for (const type of Object.keys(objects)) objects[type] = objects[type].filter((item) => !item.id.startsWith('n'));
doc.paths = doc.paths.filter((path) => !path.id.startsWith('norte-'));

const PATHS = [ZIGZAG, CAVE_PATH, LAKE_PATH];
const nearPath = (x: number, z: number) => Math.min(...PATHS.map((path) => nearestOnPath(path, x, z).d));
// Lo natural del bosque que quedó encima del sendero nuevo (el primer tramo, del mirador hacia afuera).
const NATURAL = new Set(['tree-round', 'tree-pine', 'tree-blossom', 'bush', 'bush-flowering', 'rock', 'grass', 'fern', 'flower-rose', 'flower-candle', 'flower-pink', 'flower-lavender', 'flower-wine', 'lavender']);
let cleared = 0;
for (const type of Object.keys(objects)) {
  if (!NATURAL.has(type)) continue;
  const keep = objects[type].filter((item) => nearPath(item.x, item.z) > (CATALOG[type as AssetType].collide === null ? 1.1 : 2.2));
  cleared += objects[type].length - keep.length;
  objects[type] = keep;
}

doc.paths.push(
  { id: 'norte-zigzag', points: ZIGZAG.map((p) => ({ ...p })), width: 1.8 },
  { id: 'norte-cueva', points: CAVE_PATH.map((p) => ({ ...p })), width: 1.5 },
  { id: 'norte-lago', points: LAKE_PATH.map((p) => ({ ...p })), width: 1.5 },
);

// Lo que ocupa lugar (para no encimar).
const taken: { x: number; z: number; r: number }[] = [];
let nextId = 0;
const counts: Record<string, number> = {};
function put(type: AssetType, x: number, z: number, options: { s?: number; r?: number; block?: number } = {}) {
  const entry = CATALOG[type];
  const s = options.s ?? between(entry.scale[0], entry.scale[1]);
  const item: Item = { id: `n${(nextId++).toString(36)}`, x: round(x), z: round(z), r: round(options.r ?? random() * Math.PI * 2), s: round(s), v: Math.floor(random() * 3) };
  (objects[type] ??= []).push(item);
  counts[type] = (counts[type] ?? 0) + 1;
  const block = options.block ?? (entry.collide === null ? 0 : Math.max(entry.collide * s, 0.4));
  if (block > 0) taken.push({ x: item.x, z: item.z, r: block });
  return item;
}
const free = (x: number, z: number, r: number) => taken.every((t) => Math.hypot(t.x - x, t.z - z) > t.r + r);

// ——— Lo puesto a mano ———
// La cumbre: una banca mirando al bosque (se ve todo), con su farol de papel que alumbra de noche.
put('bench', SUMMIT.x + 1, SUMMIT.z + 4, { r: 0.15, s: 1 });
put('paper-lantern', SUMMIT.x + 2.4, SUMMIT.z + 4.6, { s: 1 });
// Una banca en la orilla del lago, mirando el agua y la cascada.
put('bench', LAKE.x - 20, LAKE.z + 15.5, { r: Math.PI + 0.55, s: 1 });
// El muelle (hacia el norte, al agua) y el bote.
put('pier', LAKE.x - 8, LAKE.z + 17.2, { r: 0, s: 1.1, block: 0 });
put('rowboat', LAKE.x - 3, LAKE.z + 9, { r: 0.6, s: 1 });
// Nenúfares en el lago, del lado tranquilo (lejos de la cascada).
for (let i = 0; i < 18; i++) {
  const a = random() * Math.PI * 2;
  const k = 0.45 + random() * 0.45;
  const x = LAKE.x + Math.cos(a) * LAKE.rx * k;
  const z = LAKE.z + Math.sin(a) * LAKE.rz * k;
  if (x > LAKE.x + 4 && z < LAKE.z) continue;
  put('lily', x, z);
}
// Faroles a lo largo del zigzag (de noche, se ve subir el sendero), en cada vuelta.
for (let i = 2; i < ZIGZAG.length - 1; i += 3) {
  const a = ZIGZAG[i];
  const b = ZIGZAG[i + 1];
  const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
  put('lantern', a.x - ((b.z - a.z) / length) * 1.6, a.z + ((b.x - a.x) / length) * 1.6, { s: 1 });
}
// La entrada de la cueva, con un farolito colgado.
put('hook-lantern', CAVE_PATH[2].x + 1.2, CAVE_PATH[2].z - 1.6, { s: 1 });

// ——— Lo natural ———
type Zone = 'faldas' | 'ladera' | 'alto';
function zoneAt(x: number, z: number, h: number): Zone {
  const t = Math.hypot(x - MOUNTAIN.x, z - MOUNTAIN.z) / MOUNTAIN.r;
  if (t > 0.82 || h < 11) return 'faldas';
  return h < 25 ? 'ladera' : 'alto';
}
// Manchas de flores (no un tapiz parejo).
const patch = (x: number, z: number) => 0.5 + 0.5 * Math.sin(x * 0.11 + Math.sin(z * 0.07) * 2.3) * Math.cos(z * 0.09 - x * 0.04);
const FLOWERS: AssetType[] = ['flower-rose', 'flower-candle', 'flower-pink', 'flower-lavender', 'flower-wine'];
const lakeE = (x: number, z: number) => Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);

const STEP = 1.6;
for (let gz = -350; gz < -90; gz += STEP) {
  for (let gx = -120; gx < 120; gx += STEP) {
    const x = gx + (random() - 0.5) * STEP;
    const z = gz + (random() - 0.5) * STEP;
    if (Math.hypot(x, z) < 109) continue;
    const out = outsideDistance(x, z);
    if (out > 6) continue;
    const e = lakeE(x, z);
    if (e < 1.08) continue;
    const crag = Math.hypot(x - CRAG.x, z - CRAG.z);
    if (crag < CRAG.r + 2) {
      // Arriba de la peña, unos pinos; al pie, piedras grandes.
      if (crag < CRAG.r - 3 && random() < 0.05 && free(x, z, 2)) put('tree-pine', x, z, { s: between(0.8, 1.1) });
      continue;
    }
    if (crag < CRAG.r + 5 && lakeE(x, z) > 1.3 && random() < 0.08) {
      if (free(x, z, 1.2)) put('rock', x, z, { s: between(1.2, 2.2) });
      continue;
    }
    if (Math.hypot(x - CAVE.x, z - CAVE.z) < CAVE.r + 2.5) continue;
    const path = nearPath(x, z);
    const summit = Math.hypot(x - SUMMIT.x, z - SUMMIT.z);
    const h = terrainHeight(x, z);
    const zone = zoneAt(x, z, h);
    const roll = random();
    // Junto al agua: juncos.
    if (e < 1.3) {
      if (roll < 0.22 && path > 1.2) put('reeds', x, z);
      continue;
    }
    // Lo grande (árboles, arbustos, rocas), lejos de los senderos, la cumbre y lo que ya ocupa lugar.
    if (path > 3 && summit > SUMMIT.r + 2) {
      const tree = zone === 'faldas' ? 0.012 : zone === 'ladera' ? 0.05 : 0.008 * (h < 30 ? 1 : 0);
      // Afuera del borde, más tupido: un borde de bosque (lo de más lejos lo pone el horizonte).
      const edge = out > -6 ? 3 : 1;
      if (roll < tree * edge) {
        const type: AssetType = zone === 'faldas' ? (random() < 0.45 ? 'tree-blossom' : random() < 0.5 ? 'tree-round' : 'tree-pine') : 'tree-pine';
        if (free(x, z, 2.2)) put(type, x, z, { s: zone === 'alto' ? between(0.7, 0.9) : undefined });
        continue;
      }
      if (roll < tree * edge + (zone === 'faldas' ? 0.012 : 0.006)) {
        if (free(x, z, 1.2)) put(random() < 0.6 ? 'bush-flowering' : 'bush', x, z);
        continue;
      }
      if (roll < tree * edge + 0.02 + (zone === 'alto' ? 0.03 : zone === 'ladera' ? 0.014 : 0.004)) {
        if (free(x, z, 1)) put('rock', x, z, { s: between(0.5, zone === 'faldas' ? 1.2 : 1.9) });
        continue;
      }
    }
    if (out > 1 || path < 1.1) continue;
    // Lo chico: flores en manchas (muchas en las faldas), pasto, helechos en la ladera, lavanda.
    const p = patch(x, z);
    const small = random();
    if (zone === 'faldas') {
      if (small < 0.4 * p * p) put(FLOWERS[Math.floor(random() * FLOWERS.length)], x, z);
      else if (small < 0.4 * p * p + 0.12) put('grass', x, z);
      else if (small < 0.4 * p * p + 0.14 && p > 0.6) put('lavender', x, z);
    } else if (zone === 'ladera') {
      if (small < 0.05) put('fern', x, z);
      else if (small < 0.1) put('grass', x, z);
      else if (small < 0.12) put(random() < 0.6 ? 'flower-lavender' : 'flower-pink', x, z);
    } else {
      if (small < 0.06) put('grass', x, z);
      else if (small < 0.085 * (summit < SUMMIT.r ? 0.4 : 1)) put(random() < 0.5 ? 'flower-candle' : 'flower-lavender', x, z);
    }
  }
}

doc.walkRadius = Math.max(doc.walkRadius, 110);
writeFileSync(outPath, JSON.stringify(doc));
const total = Object.values(counts).reduce((a, b) => a + b, 0);
console.log(`norte: ${total} cosas nuevas (despejadas del sendero: ${cleared})`);
console.log(Object.entries(counts).sort((a, b) => b[1] - a[1]).map(([k, v]) => `${k} ${v}`).join(', '));
