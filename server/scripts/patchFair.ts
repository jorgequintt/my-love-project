// La plaza de los juegos se muda y se vuelve feria, sobre el mundo guardado (conserva lo que Jorge cambió en el editor):
// sale de la mitad del paseo y queda al principio de todo, al oeste de la salida vieja. La pareja aparece a unos pasos
// al sur del arco de entrada; como la cámara siempre mira al norte, lo primero que ven es la feria, y detrás de las
// casetas y del bosque que la rodea queda escondido el claro (la glorieta es una sorpresa). El paseo al claro sale
// ahora de la feria, por el este. Donde estaba la plaza vieja crece bosque.
// Se puede correr más de una vez: no duplica nada.
// Uso: node server/scripts/patchFair.ts server/data        (o server/data-prod)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { createRandom } from '../../shared/src/random.ts';
import { PORTAL } from '../../shared/src/portal.ts';
import { CATALOG, VARIANTS } from '../../shared/src/world/catalog.ts';
import { newId, type AssetType, type Item, type WorldDoc } from '../../shared/src/world/types.ts';

type Point = { x: number; z: number };

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta de datos (server/data o server/data-prod)');
const file = join(dir, 'world.json');
const doc = JSON.parse(readFileSync(file, 'utf8')) as WorldDoc;
const random = createRandom(`feria-${doc.revision}`);

// La plaza nueva: el portal en el centro. La vieja estaba a mitad del paseo.
const P = { x: PORTAL.x, z: PORTAL.z };
const OLD = { x: 6.5, z: 24.5 };
// Ángulos en (x, z) desde +x, como atan2(z, x): el sur (+z) es 90°.
const deg = Math.PI / 180;
const atPlaza = (angle: number, r: number) => ({ x: P.x + Math.cos(angle * deg) * r, z: P.z + Math.sin(angle * deg) * r });
// El arco, al sur; la pareja aparece a unos pasos, mirándolo (al norte, como la cámara).
const ARCH = atPlaza(90, 5.6);
const SPAWN = { x: ARCH.x, z: ARCH.z + 3.8 };
const ENTRY: Point[] = [
  { x: SPAWN.x, z: SPAWN.z + 0.8 },
  { x: ARCH.x, z: ARCH.z },
];
// La salida de la feria, por el este (entre dos postes de banderines), hasta el paseo al claro.
const EXIT: Point[] = [atPlaza(-30, 3.9), { x: -2.6, z: 33.4 }];
const BUNTING_RADIUS = 4.6;

const near = (p: Point, c: Point, radius: number) => Math.hypot(p.x - c.x, p.z - c.z) < radius;
const segmentDistance = (p: Point, a: Point, b: Point) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};
const pathDistance = (p: Point) => Math.min(...doc.paths.flatMap((path) => path.points.slice(1).map((b, i) => segmentDistance(p, path.points[i], b) - path.width / 2)));

const objects = doc.objects;
const add = (type: AssetType, x: number, z: number, r = random() * Math.PI * 2, s?: number) => {
  const [low, high] = CATALOG[type].scale;
  (objects[type] ??= []).push({ id: newId(), x, z, r, s: s ?? low + random() * (high - low), v: Math.floor(random() * VARIANTS) });
};
const removed: Record<string, number> = {};
const removeWhere = (test: (type: AssetType, item: Item) => boolean) => {
  for (const [type, items] of Object.entries(objects) as [AssetType, Item[]][]) {
    objects[type] = items.filter((item) => {
      const gone = test(type, item);
      if (gone) removed[type] = (removed[type] ?? 0) + 1;
      return !gone;
    });
  }
};
const TREES: AssetType[] = ['tree-pine', 'tree-round', 'tree-blossom'];
const isTree = (type: AssetType) => TREES.includes(type);
const trees = () => TREES.flatMap((type) => objects[type] ?? []);

if ((objects['game-floor'] ?? []).length > 0) {
  console.log('La feria ya estaba: no se cambia nada.');
  process.exit(0);
}

// --- La plaza vieja se vuelve bosque ---------------------------------------------------------------------------
doc.paths = doc.paths.filter((path) => path.id !== 'a-la-plaza');
const PLAZA_THINGS: AssetType[] = ['string-lights', 'paper-lantern', 'picnic-table', 'bench', 'picnic-blanket'];
removeWhere((type, item) => PLAZA_THINGS.includes(type) && near(item, OLD, 7.5));
for (let i = 0, placed = 0; i < 80 && placed < 11; i++) {
  const p = { x: OLD.x + (random() - 0.5) * 12, z: OLD.z + (random() - 0.5) * 12 };
  if (pathDistance(p) < 2.6 || trees().some((tree) => near(p, tree, 2.3))) continue;
  add(random() < 0.6 ? 'tree-pine' : 'tree-round', p.x, p.z);
  placed++;
}
for (let i = 0; i < 8; i++) {
  const p = { x: OLD.x + (random() - 0.5) * 10, z: OLD.z + (random() - 0.5) * 10 };
  if (pathDistance(p) > 1.4) add(random() < 0.5 ? 'bush' : 'fern', p.x, p.z);
}

// --- Lugar para la feria -----------------------------------------------------------------------------------------
doc.paths.push({ id: 'a-la-feria', points: ENTRY, width: 1.6 });
// El paseo al claro ahora empieza en la salida de la feria (en vez de en la salida vieja).
const walk = doc.paths.find((path) => path.id === 'paseo-luna');
if (walk) walk.points = [...EXIT, ...walk.points.slice(1)];
const newPaths = [ENTRY, walk?.points.slice(0, 3) ?? EXIT];
const nearNewPath = (p: Point, room: number) => newPaths.some((path) => path.slice(1).some((b, i) => segmentDistance(p, path[i], b) < room));
removeWhere((type, item) => {
  const d = Math.hypot(item.x - P.x, item.z - P.z);
  if (isTree(type)) return d < 8.2 || nearNewPath(item, 2.6) || near(item, SPAWN, 3.5);
  if (type === 'grass' || type.startsWith('flower')) return d < 5 || nearNewPath(item, 0.9);
  return d < 7.4 || nearNewPath(item, 1.4) || near(item, SPAWN, 2);
});
doc.spawn = { x: SPAWN.x, z: SPAWN.z, yaw: Math.PI };

// --- La feria ------------------------------------------------------------------------------------------------------
// Que el +z del objeto mire al centro.
const facingCenter = (p: Point) => Math.atan2(P.x - p.x, P.z - p.z);

add('game-floor', P.x, P.z, 0, 1);
// El arco: sus postes van a lo largo de su z, así que girado un cuarto queda de este a oeste y se pasa hacia el norte.
add('fair-arch', ARCH.x, ARCH.z, Math.PI / 2, 1);
// Los banderines en ronda: un hexágono, con un lado sobre el arco y otro sobre la salida. Cada uno con su poste en
// una esquina y la cuerda hasta la siguiente.
for (let i = 0; i < 6; i++) {
  const a = atPlaza(60 * i, BUNTING_RADIUS);
  const b = atPlaza(60 * (i + 1), BUNTING_RADIUS);
  add('bunting', a.x, a.z, Math.atan2(-(b.z - a.z), b.x - a.x), 1);
}
// Tres casetas detrás de los banderines, del lado del claro (norte) y al oeste: lo tapan.
for (const angle of [-90, -145, 165]) {
  const p = atPlaza(angle, 6.3);
  add('fair-booth', p.x, p.z, facingCenter(p), 1);
}
// Globos a los dos lados del arco y entre las casetas; dados gigantes; un banco para mirar.
for (const [angle, r] of [
  [68, 6.4],
  [112, 6.4],
  [-60, 6.6],
  [-118, 6.9],
  [140, 6.4],
]) {
  const p = atPlaza(angle, r);
  add('balloons', p.x, p.z);
}
for (const [angle, r, s] of [
  [30, 6.1, 1.1],
  [42, 6.7, 0.85],
  [130, 3.9, 0.9],
]) {
  const p = atPlaza(angle, r);
  add('dice', p.x, p.z, random() * Math.PI * 2, s);
}
{
  const p = atPlaza(8, 6.5);
  add('bench', p.x, p.z, facingCenter(p), 1);
}
// Flores alrededor, afuera de la ronda (menos en la entrada y la salida).
const open = (angle: number) => Math.abs(angle - 90) < 22 || Math.abs(angle + 30) < 22;
for (let i = 0; i < 14; i++) {
  const angle = (i / 14) * 360 - 180 + 8;
  if (open(angle)) continue;
  const p = atPlaza(angle, 7.2);
  const type = (['flower-rose', 'flower-pink', 'flower-candle', 'flower-lavender'] as AssetType[])[i % 4];
  for (let j = 0; j < 4; j++) add(type, p.x + (random() - 0.5) * 0.9, p.z + (random() - 0.5) * 0.9);
}
// El bosque que la rodea, tupido; abierto solo hacia el sur (por donde llegan) y por los caminos.
for (let i = 0, placed = 0; i < 500 && placed < 40; i++) {
  const angle = random() * 360 - 180;
  const r = 8.4 + random() * 5.5;
  const p = atPlaza(angle, r);
  if (Math.abs(angle - 90) < 30) continue;
  if (pathDistance(p) < 2.6 || trees().some((tree) => near(p, tree, 2.1)) || near(p, SPAWN, 4)) continue;
  add(random() < 0.6 ? 'tree-pine' : 'tree-round', p.x, p.z);
  placed++;
}
for (let i = 0; i < 16; i++) {
  const angle = random() * 360 - 180;
  const p = atPlaza(angle, 7.7 + random() * 1.2);
  if (open(angle) || pathDistance(p) < 1.4) continue;
  add(random() < 0.5 ? 'bush-flowering' : 'bush', p.x, p.z);
}

// --- Guardar ----------------------------------------------------------------------------------------------------
const history = join(dir, 'world-history');
mkdirSync(history, { recursive: true });
copyFileSync(file, join(history, `${String(doc.revision).padStart(6, '0')}.json`));
doc.revision += 1;
doc.updatedAt = Date.now();
writeFileSync(file, JSON.stringify(doc));
console.log(`Mundo ${file}: versión ${doc.revision}. Feria en (${P.x}, ${P.z}). Quitados:`, removed);
