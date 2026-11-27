import { createRandom } from '@shared/random.ts';
import { obstaclesNear, type World } from '@shared/simulation.ts';
import { FIND_HOME, PLACES, type PlaceId } from '@shared/world/places.ts';
import type { KeepStore } from '../keep/store';

/**
 * Encontrar, juntar y armar (SC-65, SC-79, SC-79a, SC-80, SC-85). Todo sale de la fecha y de lo que queda, así que los
 * dos teléfonos ven lo mismo: el mismo regalito en el mismo rincón, y si uno lo recoge desaparece para el otro.
 *
 * En lo que queda:
 * - 'encontrado' (clave: el regalito del día): { item } o { material, cantidad }.
 * - 'hecho' (lo armado en la mesita): { item }.
 * - 'secreto' (clave: secreto y día): que ya dio su regalo hoy.
 * - contadores: los materiales.
 */

// La recolección de recursos (materiales que se juntan en el bosque, secretos, recetas que los gastan): apagada (Jorge,
// 27 nov: «quiero desactivar lo de la recolección de recursos»). Los regalitos de muebles siguen; los adornos se hacen
// sin gastar nada, y plantar flores es gratis.
export const GATHERING = false;
// Los regalitos de muebles (las cajitas con moño en los rincones): también apagados (Jorge, 27 nov: «remover cajitas
// del mapa»). Los muebles que ya tienen siguen en la casa.
export const GIFTS = false;

export const MATERIALS = [
  { id: 'petalos', label: 'pétalos' },
  { id: 'pinas', label: 'piñas' },
  { id: 'plumas', label: 'plumas' },
  { id: 'piedritas', label: 'piedritas' },
  { id: 'flores', label: 'flores' },
] as const;
export type MaterialId = (typeof MATERIALS)[number]['id'];
export const materialLabel = (id: string) => MATERIALS.find((m) => m.id === id)?.label ?? id;

// Lo que se tiene desde el principio (la casita no empieza vacía).
export const STARTERS = Object.entries(FIND_HOME)
  .filter(([, place]) => place === 'casita')
  .map(([item]) => item);

// La mesita de manualidades (SC-85 *borrador*): materiales → adornos.
export const RECIPES: { item: string; label: string; needs: Partial<Record<MaterialId, number>> }[] = [
  { item: 'cuadro-petalos', label: 'Cuadrito de pétalos', needs: { petalos: 12, flores: 3 } },
  { item: 'corona-flores', label: 'Corona de flores', needs: { flores: 10, pinas: 4 } },
  { item: 'movil-plumas', label: 'Móvil de plumas', needs: { plumas: 6, pinas: 2 } },
  { item: 'frasco-piedritas', label: 'Frasco de piedritas', needs: { piedritas: 10 } },
  { item: 'guirnalda-flores', label: 'Guirnalda de flores', needs: { flores: 15, petalos: 5 } },
];

// Cuántos regalitos por día, y hasta cuántos días se juntan los que nadie recogió (SC-65 *borrador*).
const PER_DAY = 4;
const KEEP_DAYS = 7;
const SPOTS_PER_PLACE = 5;

/** El día del juego: cambia a medianoche de Cuba (UTC−5). */
export const dayNumber = (now = Date.now()) => Math.floor((now - 5 * 3600_000) / 86_400_000);

export type Spot = { id: string; place: PlaceId; x: number; z: number };

/** Los rincones de cada lugar (BQ-60): escondidos alrededor, donde no hay obstáculos. Siempre los mismos. */
export function findSpots(world: World): Spot[] {
  const spots: Spot[] = [];
  for (const [place, at] of Object.entries(PLACES) as [PlaceId, (typeof PLACES)[PlaceId]][]) {
    if (place === 'casita') continue;
    const random = createRandom(`rincones-${place}`);
    let made = 0;
    for (let tries = 0; tries < 60 && made < SPOTS_PER_PLACE; tries++) {
      const a = random() * Math.PI * 2;
      const r = Math.max(1.5, at.r * (0.4 + random() * 0.8));
      const x = at.x + Math.cos(a) * r;
      const z = at.z + Math.sin(a) * r;
      const blocked = obstaclesNear(world, x, z).some((o) => (o.kind === 'circle' ? Math.hypot(o.x - x, o.z - z) < o.radius + 0.6 : Math.hypot(o.x - x, o.z - z) < Math.max(o.halfWidth, o.halfDepth) + 0.6));
      if (blocked) continue;
      spots.push({ id: `${place}-${made}`, place, x, z });
      made++;
    }
  }
  return spots;
}

export type Find = { id: string; spot: Spot; item: string | null; material: MaterialId | null; amount: number };

/** Lo que hay para encontrar hoy (con lo de los últimos días que nadie recogió). */
export function availableFinds(spots: Spot[], keep: KeepStore, now = Date.now()): Find[] {
  if (!GIFTS && !GATHERING) return [];
  const all = allFinds(spots, keep, now);
  if (!GIFTS) return all.filter((find) => !find.item);
  return GATHERING ? all : all.filter((find) => find.item);
}

function allFinds(spots: Spot[], keep: KeepStore, now: number): Find[] {
  const today = dayNumber(now);
  const owned = ownedCounts(keep);
  const assigned = new Set<string>();
  const usedSpots = new Set<string>();
  const finds: Find[] = [];
  // Se juntan los de los días que nadie entró, pero no los de antes de que empezaran a jugar.
  const start = Number(keep.get('juego', 'inicio')?.fields.dia) || today;
  for (let day = Math.max(today - KEEP_DAYS + 1, start); day <= today; day++) {
    const random = createRandom(`hallazgos-${day}`);
    // Mezcla con semilla (no `sort` al azar: cada navegador ordena distinto y los dos teléfonos tienen que coincidir).
    const order = [...spots];
    for (let i = order.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [order[i], order[j]] = [order[j], order[i]];
    }
    let made = 0;
    for (const spot of order) {
      if (made >= PER_DAY) break;
      const id = `${day}-${spot.id}`;
      made++;
      // Un mueble de este lugar que todavía no se tiene; si ya están todos, un puñado de materiales.
      const item = Object.entries(FIND_HOME).find(([candidate, place]) => place === spot.place && !owned[candidate] && !assigned.has(candidate))?.[0] ?? null;
      const material = item ? null : MATERIALS[Math.floor(random() * MATERIALS.length)].id;
      const amount = item ? 1 : 3 + Math.floor(random() * 4);
      if (keep.get('encontrado', id)) continue;
      if (usedSpots.has(spot.id)) continue;
      if (item) assigned.add(item);
      usedSpots.add(spot.id);
      finds.push({ id, spot, item, material, amount });
    }
  }
  return finds;
}

/** Cuántos de cada mueble se tienen: los del principio, los encontrados y los armados. */
export function ownedCounts(keep: KeepStore): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const item of STARTERS) counts[item] = 1;
  for (const thing of Object.values(keep.all('encontrado'))) if (typeof thing.fields.item === 'string') counts[thing.fields.item] = (counts[thing.fields.item] ?? 0) + 1;
  for (const thing of Object.values(keep.all('hecho'))) if (typeof thing.fields.item === 'string') counts[thing.fields.item] = (counts[thing.fields.item] ?? 0) + 1;
  return counts;
}

/** Cuántos de cada uno están puestos en la casita. */
export function placedCounts(keep: KeepStore): Record<string, number> {
  const counts: Record<string, number> = {};
  for (const thing of Object.values(keep.all('mueble'))) if (typeof thing.fields.item === 'string') counts[thing.fields.item] = (counts[thing.fields.item] ?? 0) + 1;
  return counts;
}

export const materialCount = (keep: KeepStore, id: MaterialId) => Math.max(0, keep.counter(id));
