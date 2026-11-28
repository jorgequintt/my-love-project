import { BED, cabinBenches, bedSpots, cottageRoom, cottageWalls } from './cottage.ts';
import { riverFloors, riverObstacles } from './river.ts';
import { NORTH_BOUNDS, northObstacles, terrainHeight } from './terrain.ts';
import { benchSpots } from '../benches.ts';
import { PALETTE_DUSK } from './palette.ts';
import { getGardenLayout } from '../garden.ts';
import type { Obstacle, World } from '../simulation.ts';
import { CATALOG } from './catalog.ts';
import { WORLD_FORMAT, type AssetType, type Atmosphere, type Item, type WorldDoc, type Zone } from './types.ts';

// Entorno oscuro (19 sep): antes el cielo y la luz ambiente eran casi tan claros como de día, y los
// farolitos y velas —que no reciben luz de la escena, brillan siempre con el mismo color— apenas se
// notaban contra un fondo ya de por sí brillante. Bajando el cielo y las luces de la escena, esos
// puntos de luz quedan igual de intensos que siempre pero ahora resaltan por contraste: es más barato
// y con menos riesgo que un bloom real (un paso de render aparte, con su propio render target — hay
// que probarlo con cuidado en el iPhone 7 antes de sumarlo; ver nota de rendimiento en Notion).
//
// Deshecho a medias (19 sep, mismo día): a Jorge le gustó el efecto de atardecer que salió de cruzar
// el cielo oscuro con el resplandor cálido del horizonte, pero el suelo y el pasto quedaban demasiado
// oscuros para caminar cómodo. El cielo (`skyTop`, `skyHorizon`, el resplandor) es justo lo que hace
// el atardecer: se queda igual. Lo que se devuelve a medio camino es solo la luz que ilumina lo que
// pisan —el sol y la ambiental—, para que el jardín se vea otra vez sin perder el cielo de noche.
export const DEFAULT_ATMOSPHERE: Atmosphere = {
  skyTop: PALETTE_DUSK.dusk,
  skyHorizon: PALETTE_DUSK.roseDeep,
  skyGlow: PALETTE_DUSK.candle,
  fogNear: 18,
  fogFar: 80,
  sunColor: '#f3c29a',
  sunIntensity: 1.2,
  ambientColor: '#f2c9dc',
  ambientIntensity: 0.9,
};

const round = (value: number, decimals = 2) => Math.round(value * 10 ** decimals) / 10 ** decimals;

// El jardín generado por semilla, convertido en documento: el punto de partida del editor.
export function worldFromGarden(): WorldDoc {
  const layout = getGardenLayout();
  const objects: WorldDoc['objects'] = {};
  let counter = 0;
  const add = (type: AssetType, placement: { x: number; z: number; spin: number; scale: number; variant: number }) => {
    const item: Item = { id: (counter++).toString(36), x: round(placement.x), z: round(placement.z), r: round(placement.spin), s: round(placement.scale), v: placement.variant };
    (objects[type] ??= []).push(item);
  };
  for (const tree of layout.trees) add(`tree-${tree.kind}`, tree);
  for (const bush of layout.bushes) add(bush.flowering ? 'bush-flowering' : 'bush', bush);
  for (const rock of layout.rocks) add('rock', rock);
  for (const grass of layout.grass) add('grass', grass);
  for (const reed of layout.reeds) add('reeds', reed);
  for (const lily of layout.lilies) add('lily', lily);
  for (const flower of layout.flowers) add(`flower-${flower.color}`, flower);
  for (const bench of layout.benches) add('bench', bench);
  for (const lantern of layout.lanterns) add('lantern', lantern);

  const spawn = layout.spawn;
  return {
    format: WORLD_FORMAT,
    revision: 0,
    updatedAt: 0,
    spawn: { x: round((spawn.leader.x + spawn.follower.x) / 2), z: round(spawn.leader.z), yaw: spawn.yaw },
    walkRadius: layout.world.boundsRadius ?? 30,
    atmosphere: DEFAULT_ATMOSPHERE,
    objects,
    paths: [
      { id: 'sendero', points: layout.path.map((p) => ({ ...p })), width: 1.4 },
      { id: 'ramal', points: layout.pondPath.map((p) => ({ ...p })), width: 1.4 },
    ],
    ponds: [{ id: 'estanque', ...layout.pond }],
    zones: [],
    media: [],
  };
}

// Los pisos sobre el pasto (el de la glorieta): quien está encima se para a esa altura, sin hundir los pies.
export type Floor = { x: number; z: number; radius: number; height: number };
export function floorsOf(doc: WorldDoc): Floor[] {
  return (Object.entries(doc.objects) as [AssetType, Item[]][]).flatMap(([type, items]) => {
    const floor = CATALOG[type].floor;
    return floor ? items.map((item) => ({ x: item.x, z: item.z, radius: floor.radius * item.s, height: floor.height * item.s })) : [];
  }).concat(riverFloors(doc));
}
// El bosque grande (BQ-10, 110 m) es el que tiene el mapa grande al norte (JU-50): los mundos chicos (las vistas
// previas, las pruebas) no.
export const hasNorth = (doc: Pick<WorldDoc, 'walkRadius'>) => doc.walkRadius >= 100;

/** La altura donde se para quien está en (x, z): el relieve (el norte, JU-52) o un piso encima. */
export function floorHeightAt(floors: readonly Floor[], x: number, z: number) {
  let height = terrainHeight(x, z);
  for (const floor of floors) if (Math.hypot(x - floor.x, z - floor.z) < floor.radius) height = Math.max(height, floor.height);
  return height;
}

// Obstáculos para caminar: troncos, arbustos, rocas, bancos, farolitos y el agua.
export function worldCollision(doc: WorldDoc): World {
  const obstacles: Obstacle[] = [];
  for (const [type, items] of Object.entries(doc.objects) as [AssetType, Item[]][]) {
    // Lo que tiene un anillo de postes (la glorieta): solo los postes son sólidos, y adentro se camina y se baila.
    const ring = CATALOG[type].ring;
    if (ring) {
      for (const item of items) {
        for (let i = 0; i < ring.count; i++) {
          // Como los dibuja el jardín: a (sin a, cos a) en la base del objeto, girada por su `r`.
          const a = (i / ring.count) * Math.PI * 2;
          const lx = Math.sin(a) * ring.radius * item.s;
          const lz = Math.cos(a) * ring.radius * item.s;
          const x = item.x + lx * Math.cos(item.r) + lz * Math.sin(item.r);
          const z = item.z - lx * Math.sin(item.r) + lz * Math.cos(item.r);
          obstacles.push({ kind: 'circle', x, z, radius: ring.post * item.s });
        }
      }
      continue;
    }
    // La casita: sus paredes (con el hueco de la puerta). La cama: una caja (acostarse queda adentro, como el banco).
    if (type === 'cottage') {
      for (const item of items) obstacles.push(...cottageWalls(item));
      continue;
    }
    if (type === 'bed') {
      for (const item of items) obstacles.push({ kind: 'box', x: item.x, z: item.z, halfWidth: (BED.width / 2) * item.s, halfDepth: (BED.length / 2) * item.s, angle: item.r });
      continue;
    }
    const radius = CATALOG[type].collide;
    if (radius === null) continue;
    for (const item of items) {
      if (type === 'rock' && item.s < 0.45) continue;
      if (type === 'bench') {
        obstacles.push({ kind: 'box', x: item.x, z: item.z, halfWidth: 0.75, halfDepth: 0.3, angle: item.r });
        continue;
      }
      // El tronco caído es largo: una caja de 7 m.
      if (type === 'fallen-log') {
        obstacles.push({ kind: 'box', x: item.x, z: item.z, halfWidth: 3.5 * item.s, halfDepth: 0.6 * item.s, angle: item.r });
        continue;
      }
      obstacles.push({ kind: 'circle', x: item.x, z: item.z, radius: radius * item.s });
    }
  }
  // El agua no se cruza.
  for (const pond of doc.ponds) if (!pond.shallow) obstacles.push({ kind: 'circle', x: pond.x, z: pond.z, radius: pond.radius - 0.2 });
  // El río ya no se cruza caminando (JU-88): solo por el puente.
  obstacles.push(...riverObstacles(doc));
  if (hasNorth(doc)) obstacles.push(...northObstacles());
  const benches = doc.objects.bench ?? [];
  // Los lugares: los de los bancos y los de las camas (cada cama cuenta como un «banco» de dos).
  const seats = [...benchSpots(benches), ...(doc.objects.bed ?? []).flatMap((bed, i) => bedSpots(bed).map((spot) => ({ ...spot, bench: benches.length + i })))];
  const lounge = (doc.objects.cottage ?? []).flatMap(cabinBenches);
  seats.push(...benchSpots(lounge).map(spot => ({ ...spot, bench: spot.bench + benches.length + (doc.objects.bed?.length ?? 0) })));
  return { obstacles, boundsRadius: doc.walkRadius, extraBounds: hasNorth(doc) ? NORTH_BOUNDS : undefined, seats, rooms: (doc.objects.cottage ?? []).map(cottageRoom) };
}

export function spawnOf(doc: WorldDoc) {
  const { x, z, yaw } = doc.spawn;
  // Lado a lado: él a la izquierda de la pareja (según hacia dónde miran), ella a la derecha.
  const lx = Math.cos(yaw) * 0.4;
  const lz = -Math.sin(yaw) * 0.4;
  return { leader: { x: x + lx, z: z + lz }, follower: { x: x - lx, z: z - lz }, yaw };
}

export function insideZone(zone: Zone, x: number, z: number) {
  return Math.hypot(x - zone.x, z - zone.z) <= zone.radius;
}

type BodyAt = { pos: { x: number; z: number } };

// Zonas cuyas condiciones se cumplen ahora mismo.
export function satisfiedZones(zones: readonly Zone[], bodies: readonly [BodyAt, BodyAt], holding: boolean) {
  const result: string[] = [];
  for (const zone of zones) {
    const inside = bodies.map((b) => insideZone(zone, b.pos.x, b.pos.z));
    if (zone.trigger === 'dance') continue;
    const ok = zone.trigger === 'anyone' ? inside[0] || inside[1] : inside[0] && inside[1] && (zone.trigger === 'together' || holding);
    if (ok) result.push(zone.id);
  }
  return result;
}

/**
 * Lleva la cuenta de qué zonas ya se activaron. Una zona se activa al empezar a cumplirse su condición;
 * las que se repiten vuelven a activarse solo después de salir y volver a entrar.
 */
export class ZoneTracker {
  private inside = new Set<string>();
  private fired = new Set<string>();

  update(zones: readonly Zone[], bodies: readonly [BodyAt, BodyAt], holding: boolean) {
    const now = satisfiedZones(zones, bodies, holding);
    const triggered: Zone[] = [];
    for (const id of now) {
      if (this.inside.has(id)) continue;
      const zone = zones.find((z) => z.id === id)!;
      if (this.fired.has(id) && !zone.repeat) continue;
      this.fired.add(id);
      triggered.push(zone);
    }
    this.inside = new Set(now);
    return triggered;
  }

  reset() {
    this.inside.clear();
    this.fired.clear();
  }
}
