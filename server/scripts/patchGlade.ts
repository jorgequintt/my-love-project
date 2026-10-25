// Retoques del claro sobre el mundo guardado, sin rehacer la distribución (conserva todo lo que Jorge cambió en el
// editor): la glorieta en el centro del claro (en lugar del kiosco, si había uno), faroles de gancho, altos, entre los
// faroles de papel; y las luciérnagas del baile más tarde.
// Se puede correr más de una vez: no duplica nada.
// Uso: node server/scripts/patchGlade.ts server/data        (o server/data-prod)
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { join } from 'node:path';
import { newId, type WorldDoc } from '../../shared/src/world/types.ts';

const dir = process.argv[2];
if (!dir) throw new Error('Falta la carpeta de datos (server/data o server/data-prod)');
const file = join(dir, 'world.json');
const doc = JSON.parse(readFileSync(file, 'utf8')) as WorldDoc;
const glade = doc.zones.find((zone) => zone.trigger === 'dance');
if (!glade) throw new Error('El mundo no tiene el claro del baile');

// --- Faroles de gancho ---------------------------------------------------------------------------------------------
const RING = 10.5;
const RADIUS = 7.6;
const PATH_ROOM = 1.5;
const segmentDistance = (p: { x: number; z: number }, a: { x: number; z: number }, b: { x: number; z: number }) => {
  const dx = b.x - a.x;
  const dz = b.z - a.z;
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.z - a.z) * dz) / (dx * dx + dz * dz)));
  return Math.hypot(p.x - (a.x + dx * t), p.z - (a.z + dz * t));
};
const nearPath = (p: { x: number; z: number }) =>
  doc.paths.some((path) => path.points.slice(1).some((b, i) => segmentDistance(p, path.points[i], b) < path.width / 2 + PATH_ROOM));

const hooks = (doc.objects['hook-lantern'] ??= []);
const inGlade = (item: { x: number; z: number }) => Math.hypot(item.x - glade.x, item.z - glade.z) < RING;
let added = 0;
if (!hooks.some(inGlade)) {
  const angles = (doc.objects['paper-lantern'] ?? [])
    .filter(inGlade)
    .map((lantern) => Math.atan2(lantern.z - glade.z, lantern.x - glade.x))
    .sort((a, b) => a - b);
  angles.forEach((angle, i) => {
    const next = angles[(i + 1) % angles.length] + (i === angles.length - 1 ? Math.PI * 2 : 0);
    const middle = (angle + next) / 2;
    const p = { x: glade.x + Math.cos(middle) * RADIUS, z: glade.z + Math.sin(middle) * RADIUS };
    if (nearPath(p)) return;
    // El gancho (el +x del farol) mira hacia el centro del claro.
    const dx = glade.x - p.x;
    const dz = glade.z - p.z;
    hooks.push({ id: newId(), x: p.x, z: p.z, r: Math.atan2(-dz, dx), s: 1, v: 0 });
    added++;
  });
}

// --- La glorieta -------------------------------------------------------------------------------------------------
// En el centro exacto del claro, que es donde bailan: debajo de su cúpula. El kiosco que estaba ahí se va.
let glorieta = 'ya estaba';
if (!(doc.objects.glorieta ?? []).some(inGlade)) {
  const kiosks = doc.objects.gazebo ?? [];
  const before = kiosks.length;
  doc.objects.gazebo = kiosks.filter((kiosk) => Math.hypot(kiosk.x - glade.x, kiosk.z - glade.z) > 4);
  (doc.objects.glorieta ??= []).push({ id: newId(), x: glade.x, z: glade.z, r: Math.PI / 8, s: 1, v: 0 });
  glorieta = before > doc.objects.gazebo.length ? 'en lugar del kiosco' : 'nueva';
}

// --- Luciérnagas más tarde ------------------------------------------------------------------------------------------
// Las primeras cuando la canción ya creció (0:30), la segunda tanda cuando está llena (1:02).
const LATER: Record<number, number> = { 4: 30, 38: 62 };
let moved = 0;
for (const action of glade.actions) {
  if (action.type === 'fireflies' && LATER[action.at] !== undefined) {
    action.at = LATER[action.at];
    moved++;
  }
}

const history = join(dir, 'world-history');
mkdirSync(history, { recursive: true });
copyFileSync(file, join(history, `${String(doc.revision).padStart(6, '0')}.json`));
doc.revision += 1;
doc.updatedAt = Date.now();
writeFileSync(file, JSON.stringify(doc));
console.log(`Mundo ${file}: versión ${doc.revision}. Glorieta: ${glorieta}. Faroles de gancho: ${added}. Luciérnagas movidas: ${moved}.`);
