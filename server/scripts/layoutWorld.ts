// Arma la distribución del jardín, de sur a norte, en el orden en que se recorre: la salida; el paseo, con la plaza
// de los juegos a un costado a mitad de camino; el claro de la luna, donde bailan, apartado en su propio bosque; y por
// otro paseo que serpentea, el banco frente a la fuente, mirando las estrellas. Deja copia de la versión anterior en el historial.
// Uso: node server/scripts/layoutWorld.ts server/data [--from mundo-base.json]
//   --from: arma sobre ese mundo (uno sin distribución, el original) en vez del guardado; las zonas (y sus textos)
//   se toman igual del guardado, y el claro del baile se muda a su lugar nuevo.
import { copyFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRandom } from '../../shared/src/random.ts';
import { CATALOG, VARIANTS } from '../../shared/src/world/catalog.ts';
import { newId, type AssetType, type Item, type WorldDoc } from '../../shared/src/world/types.ts';
import { PORTAL } from '../../shared/src/portal.ts';

type Point = { x: number; z: number };

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta de datos (server/data o server/data-prod)');
const file = join(dir, 'world.json');
const saved = JSON.parse(readFileSync(file, 'utf8')) as WorldDoc;
const fromIndex = process.argv.indexOf('--from');
const doc: WorldDoc = fromIndex > 0 ? JSON.parse(readFileSync(process.argv[fromIndex + 1], 'utf8')) : structuredClone(saved);
// Lo que no es la distribución se conserva del guardado: el cielo, las zonas con sus textos y la versión.
doc.atmosphere = saved.atmosphere;
doc.zones = saved.zones;
doc.revision = saved.revision;
const random = createRandom(`layout-${doc.revision}`);

// --- Dónde va cada cosa -----------------------------------------------------------------------------------------

const START: Point = { x: 0, z: 36 };
// El paseo serpenteante hasta el claro de la luna. Entra al claro por el sudeste: desde la salida no se ve el claro
// de frente, ni la fuente a través de él.
const MIDDLE_PATH: Point[] = [START, { x: 1.2, z: 31 }, { x: 0.3, z: 26.5 }, { x: -1.2, z: 21.5 }, { x: 1.5, z: 16.5 }, { x: 3.4, z: 12.6 }, { x: 4.2, z: 9.6 }];
// La plaza de los juegos, a mitad del paseo, a la derecha: primero juegan, después el claro y la fuente. El camino
// pasa por su borde (a 5 m del portal, que no se abre solo al pasar) y un ramal corto entra a la plaza.
const PLAZA = { x: PORTAL.x, z: PORTAL.z + 0.5, radius: 6.5 };
const RIGHT_PATH: Point[] = [{ x: 0.6, z: 26.2 }, { x: 2.6, z: 25.4 }];
// El claro de la luna: amplio y apartado, rodeado de su propio bosque.
const GLADE = { x: 0, z: 3, radius: 7.5 };
const GLADE_CLEARING = 10;
// Del claro, por el noroeste, un paseo que serpentea entre los árboles hasta el banco frente a la fuente. El banco
// mira al norte (como la cámara, que mira desde atrás): la fuente adelante y, más allá, el prado abierto hasta las
// montañas y el cielo.
const NORTH_PATH: Point[] = [{ x: -5, z: -3.8 }, { x: -6.8, z: -8.5 }, { x: -5.6, z: -13.5 }, { x: -2.2, z: -17.4 }, { x: 1.4, z: -20.3 }, { x: 0.3, z: -22.7 }];
const BENCH: Point = { x: 0, z: -24 };
const FOUNTAIN = { x: 0, z: -31, clearing: 8 };
const PATH_WIDTH = 1.6;

// --- Ayudas -----------------------------------------------------------------------------------------------------

const distanceToSegment = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};
const distanceToPath = (p: Point, path: Point[]) => Math.min(...path.slice(1).map((b, i) => distanceToSegment(p, path[i], b)));
const near = (p: Point, c: Point, radius: number) => Math.hypot(p.x - c.x, p.z - c.z) < radius;

// Puntos cada `step` metros a lo largo del camino, con la dirección en ese tramo.
function along(path: Point[], step: number) {
  const out: { x: number; z: number; dx: number; dz: number }[] = [];
  let carry = step / 2;
  for (let i = 1; i < path.length; i++) {
    const a = path[i - 1];
    const b = path[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const dx = (b.x - a.x) / length;
    const dz = (b.z - a.z) / length;
    for (let d = carry; d < length; d += step) out.push({ x: a.x + dx * d, z: a.z + dz * d, dx, dz });
    carry = (carry - length) % step;
    if (carry < 0) carry += step;
  }
  return out;
}

const objects = doc.objects;
const add = (type: AssetType, x: number, z: number, r = random() * Math.PI * 2, s?: number) => {
  const [low, high] = CATALOG[type].scale;
  (objects[type] ??= []).push({ id: newId(), x, z, r, s: s ?? low + random() * (high - low), v: Math.floor(random() * VARIANTS) });
};
const FLOWERS: AssetType[] = ['flower-rose', 'flower-pink', 'flower-lavender', 'flower-candle', 'flower-wine'];
const flowerPatch = (x: number, z: number, count: number, spread: number) => {
  const type = FLOWERS[Math.floor(random() * FLOWERS.length)];
  for (let i = 0; i < count; i++) add(type, x + (random() - 0.5) * spread, z + (random() - 0.5) * spread);
};

// --- Despejar ---------------------------------------------------------------------------------------------------

// Cuánto lugar deja cada tipo a los caminos y claros: los árboles se apartan más que el pasto.
const MARGIN: Partial<Record<AssetType, number>> = {
  'tree-round': 2.6,
  'tree-pine': 2.4,
  'tree-blossom': 2.2,
  bush: 1.5,
  'bush-flowering': 1.5,
  rock: 1.2,
  grass: 0.4,
};
const removed: Record<string, number> = {};
for (const [type, items] of Object.entries(objects) as [AssetType, Item[]][]) {
  const margin = MARGIN[type] ?? 0.6;
  const keep = items.filter((item) => {
    const p = { x: item.x, z: item.z };
    const blocked =
      [MIDDLE_PATH, RIGHT_PATH, NORTH_PATH].some((path) => distanceToPath(p, path) < PATH_WIDTH / 2 + margin) ||
      near(p, START, 4 + margin) ||
      near(p, GLADE, GLADE_CLEARING + (type.startsWith('tree') ? 1 : 0)) ||
      near(p, PLAZA, PLAZA.radius + margin * 0.5) ||
      // El banco y la fuente, en su plazoleta.
      near(p, BENCH, 2.5 + margin) ||
      near(p, FOUNTAIN, FOUNTAIN.clearing + margin * 0.5) ||
      // Detrás de la fuente, el prado abierto que se ve desde el banco: sin árboles ni arbustos, cada vez más ancho.
      (type !== 'grass' && !type.startsWith('flower') && p.z < FOUNTAIN.z && Math.abs(p.x - FOUNTAIN.x) < 7 + (FOUNTAIN.z - p.z) * 0.35) ||
      // Lo de la distribución vieja (el estanque y sus cosas, los bancos y farolitos de antes) deja lugar a lo nuevo.
      ['bench', 'lantern', 'reeds', 'lily', 'pier', 'rowboat'].includes(type);
    if (blocked) removed[type] = (removed[type] ?? 0) + 1;
    return !blocked;
  });
  objects[type] = keep;
}

// --- Construir --------------------------------------------------------------------------------------------------

doc.spawn = { x: START.x, z: START.z, yaw: Math.PI };
doc.paths = [
  { id: 'paseo-luna', points: MIDDLE_PATH, width: PATH_WIDTH },
  { id: 'a-la-plaza', points: RIGHT_PATH, width: PATH_WIDTH },
  { id: 'a-la-fuente', points: NORTH_PATH, width: PATH_WIDTH },
];
doc.ponds = [];
// El claro del baile se muda con su línea de tiempo (los textos de Jorge incluidos).
for (const zone of doc.zones) {
  if (zone.trigger !== 'dance') continue;
  zone.x = GLADE.x;
  zone.z = GLADE.z;
  zone.radius = GLADE.radius;
}

// La salida: dos farolitos donde se abren los caminos.
add('lantern', START.x - 2.2, START.z - 1.5, Math.PI);
add('lantern', START.x + 2.2, START.z - 1.5, Math.PI);

// La fuente y su banco: el banco mirándola, dos faroles de papel a sus lados y velitas; alrededor de la fuente, un
// anillo de flores y cuatro farolitos (no del lado del banco, para no tapar la vista).
add('grand-fountain', FOUNTAIN.x, FOUNTAIN.z, 0, 1);
add('bench', BENCH.x, BENCH.z, Math.PI, 1);
add('paper-lantern', BENCH.x - 1.5, BENCH.z + 0.3);
add('paper-lantern', BENCH.x + 1.5, BENCH.z + 0.3);
add('candles', BENCH.x - 2, BENCH.z - 0.5);
add('candles', BENCH.x + 2, BENCH.z - 0.3);
for (let i = 0; i < 12; i++) {
  const angle = (i / 12) * Math.PI * 2;
  flowerPatch(FOUNTAIN.x + Math.cos(angle) * 4.3, FOUNTAIN.z + Math.sin(angle) * 4.3, 4, 0.9);
}
// Ángulos en (x, z) desde +x: el banco queda hacia +z (π/2); dos farolitos a los costados y dos del lado de atrás.
for (const angle of [0.1, Math.PI - 0.1, -Math.PI / 4, (-3 * Math.PI) / 4]) {
  add('lantern', FOUNTAIN.x + Math.cos(angle) * 5.6, FOUNTAIN.z + Math.sin(angle) * 5.6);
}
// Flores sueltas en el prado de detrás, donde juegan los animalitos.
for (let i = 0; i < 10; i++) flowerPatch(FOUNTAIN.x + (random() - 0.5) * 16, FOUNTAIN.z - 6 - random() * 12, 3, 1);

// Los paseos: farolitos a los lados, alternando, y matas de flores en las orillas.
[...along(MIDDLE_PATH, 9), ...along(NORTH_PATH, 9)].forEach((p, i) => {
  const side = i % 2 === 0 ? 1 : -1;
  add('lantern', p.x - p.dz * side * 1.5, p.z + p.dx * side * 1.5, Math.atan2(p.dx, p.dz));
});
[...along(MIDDLE_PATH, 3.5), ...along(NORTH_PATH, 3.5)].forEach((p) => {
  const side = random() < 0.5 ? 1 : -1;
  const out = 1.6 + random() * 1.2;
  flowerPatch(p.x - p.dz * side * out, p.z + p.dx * side * out, 4, 0.8);
});
// El claro, de adentro hacia afuera: la pista (un círculo de flores pálidas con velas encima), faroles de papel,
// matas de flores, arbustos floridos, un anillo de árboles en flor y, más allá, un bosque tupido que lo separa del
// resto del jardín. Todo deja libres la entrada (sudeste) y la salida (noroeste) de los caminos.
const G = GLADE;
// En el centro, la glorieta: bailan debajo de su cúpula.
add('glorieta', G.x, G.z, Math.PI / 8, 1);
const atGlade = (angle: number, r: number) => ({ x: G.x + Math.cos(angle) * r, z: G.z + Math.sin(angle) * r });
const clearOfPaths = (p: Point, room: number) => [MIDDLE_PATH, NORTH_PATH].every((path) => distanceToPath(p, path) > PATH_WIDTH / 2 + room);
for (let i = 0; i < 44; i++) {
  const p = atGlade((i / 44) * Math.PI * 2 + (random() - 0.5) * 0.05, 4.8 + (random() - 0.5) * 0.25);
  if (clearOfPaths(p, 0.2)) add('flower-pink', p.x, p.z);
}
for (let i = 0; i < 8; i++) {
  const p = atGlade((i / 8) * Math.PI * 2 + 0.2, 4.3);
  if (clearOfPaths(p, 0.3)) add('candles', p.x, p.z);
}
for (let i = 0; i < 7; i++) {
  const p = atGlade((i / 7) * Math.PI * 2 + 0.4, 7.6);
  if (clearOfPaths(p, 0.6)) add('paper-lantern', p.x, p.z);
}
// Entre farol y farol de papel, un farol de gancho, más alto, con el farolito colgando hacia el centro.
for (let i = 0; i < 7; i++) {
  const angle = ((i + 0.5) / 7) * Math.PI * 2 + 0.4;
  const p = atGlade(angle, 7.6);
  if (clearOfPaths(p, 1.5)) add('hook-lantern', p.x, p.z, Math.atan2(Math.sin(angle), -Math.cos(angle)), 1);
}
for (let i = 0; i < 16; i++) {
  const p = atGlade((i / 16) * Math.PI * 2 + random() * 0.2, 6.3 + random() * 0.6);
  if (clearOfPaths(p, 0.4)) flowerPatch(p.x, p.z, 4, 0.9);
}
for (let i = 0; i < 9; i++) {
  const p = atGlade((i / 9) * Math.PI * 2 + 0.75, 8.9 + random() * 0.4);
  if (clearOfPaths(p, 0.8)) add('bush-flowering', p.x, p.z);
}
for (let i = 0; i < 11; i++) {
  const p = atGlade((i / 11) * Math.PI * 2 + 0.1, 10.6 + random() * 0.6);
  if (clearOfPaths(p, 1.6)) add('tree-blossom', p.x, p.z);
}
// El bosque que lo aparta: pinos y árboles redondos, tupido, de 12,5 a 17 m del centro.
for (let i = 0; i < 70; i++) {
  const p = atGlade(random() * Math.PI * 2, 12.5 + random() * 4.5);
  const crowded = (objects['tree-pine'] ?? []).concat(objects['tree-round'] ?? []).some((tree) => Math.hypot(tree.x - p.x, tree.z - p.z) < 2.2);
  if (!clearOfPaths(p, 2.4) || crowded || near(p, PLAZA, PLAZA.radius + 2)) continue;
  add(random() < 0.55 ? 'tree-pine' : 'tree-round', p.x, p.z);
}

// La plaza de los juegos: el portal en el centro, enmarcado por cuatro guirnaldas, faroles, una mesa y un banco.
const P = PLAZA;
add('string-lights', P.x, P.z + 4.6, 0, 1);
add('string-lights', P.x, P.z - 4.6, 0, 1);
add('string-lights', P.x - 4.6, P.z, Math.PI / 2, 1);
add('string-lights', P.x + 4.6, P.z, Math.PI / 2, 1);
for (const [dx, dz] of [
  [-4, -4],
  [4, -4],
  [-4, 4],
  [4, 4],
]) {
  add('paper-lantern', P.x + dx, P.z + dz);
}
add('picnic-table', P.x + 3.2, P.z - 2.8, 0.3, 1);
add('bench', P.x - 3.4, P.z - 2.6, Math.atan2(3.4, 2.6), 1);
for (let i = 0; i < 10; i++) {
  const angle = (i / 10) * Math.PI * 2;
  flowerPatch(P.x + Math.cos(angle) * (P.radius - 0.3), P.z + Math.sin(angle) * (P.radius - 0.3), 3, 0.8);
}

// --- Guardar ----------------------------------------------------------------------------------------------------

const history = join(dir, 'world-history');
mkdirSync(history, { recursive: true });
if (existsSync(file)) copyFileSync(file, join(history, `${String(doc.revision).padStart(6, '0')}.json`));
doc.revision += 1;
doc.updatedAt = Date.now();
writeFileSync(file, JSON.stringify(doc));
console.log(`Mundo ${file}: versión ${doc.revision}. Quitados:`, removed);
