import { createRandom } from './random.ts';
import type { Obstacle, Vec2, World } from './simulation.ts';

/**
 * Jardín natural: un claro para el baile en el centro, un sendero de tierra que llega desde el sur,
 * un estanque al oeste y vegetación alrededor que se vuelve bosque hacia el borde.
 * Más vegetación que estructuras: solo dos bancos y unos farolitos a lo largo del sendero.
 *
 * Todo sale de una semilla, así el servidor (colisiones) y los teléfonos (dibujo) generan exactamente lo mismo
 * y no hay nada que descargar.
 */

export const GARDEN_SEED = 'jardin-crepusculo';
export const GARDEN_RADIUS = 40;
// Hasta dónde se puede caminar. Más allá, el bosque.
export const WALK_RADIUS = 30;
export const CLEARING_RADIUS = 12;

export type TreeKind = 'round' | 'pine' | 'blossom';
export type FlowerColor = 'rose' | 'candle' | 'pink' | 'lavender' | 'wine';

// `variant` elige una de las variantes de geometría de cada asset; `spin` es la rotación en Y.
export type Placement = { x: number; z: number; scale: number; spin: number; variant: number };

export type GardenLayout = {
  spawn: { leader: Vec2; follower: Vec2; yaw: number };
  path: Vec2[];
  pondPath: Vec2[];
  pond: { x: number; z: number; radius: number };
  trees: (Placement & { kind: TreeKind })[];
  bushes: (Placement & { flowering: boolean })[];
  rocks: Placement[];
  flowers: (Placement & { color: FlowerColor })[];
  grass: Placement[];
  reeds: Placement[];
  lilies: Placement[];
  benches: Placement[];
  lanterns: Placement[];
  world: World;
};

const PATH: Vec2[] = [
  { x: 0.5, z: 38 },
  { x: -1.5, z: 28 },
  { x: 1.8, z: 19 },
  { x: -1.2, z: 11 },
  { x: 0, z: 4 },
];
const POND = { x: -15, z: -8, radius: 4.6 };
const POND_PATH: Vec2[] = [
  { x: -4.5, z: -2.5 },
  { x: -8, z: -5.5 },
  { x: -10.2, z: -6.8 },
];
// Donde empieza la experiencia: sobre el sendero, mirando hacia el claro.
const SPAWN = { x: 1.1, z: 21 };

const FLOWER_COLORS: FlowerColor[] = ['rose', 'candle', 'pink', 'lavender', 'wine'];

let cached: GardenLayout | null = null;

export function getGardenLayout(): GardenLayout {
  cached ??= generateGarden();
  return cached;
}

// Distancia de un punto a una polilínea.
function distanceToPath(x: number, z: number, path: Vec2[]) {
  let best = Infinity;
  for (let i = 0; i < path.length - 1; i++) {
    const a = path[i];
    const b = path[i + 1];
    const abx = b.x - a.x;
    const abz = b.z - a.z;
    const t = Math.max(0, Math.min(1, ((x - a.x) * abx + (z - a.z) * abz) / (abx * abx + abz * abz)));
    best = Math.min(best, Math.hypot(x - (a.x + abx * t), z - (a.z + abz * t)));
  }
  return best;
}

function generateGarden(): GardenLayout {
  const random = createRandom(GARDEN_SEED);
  const between = (min: number, max: number) => min + (max - min) * random();
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];
  const placement = (x: number, z: number, scale: number, variants: number): Placement => ({
    x,
    z,
    scale,
    spin: random() * Math.PI * 2,
    variant: Math.floor(random() * variants),
  });

  const nearPath = (x: number, z: number) => Math.min(distanceToPath(x, z, PATH), distanceToPath(x, z, POND_PATH));
  const fromCenter = (x: number, z: number) => Math.hypot(x, z);
  const fromPond = (x: number, z: number) => Math.hypot(x - POND.x, z - POND.z);
  const fromSpawn = (x: number, z: number) => Math.hypot(x - SPAWN.x, z - SPAWN.z);

  const trees: GardenLayout['trees'] = [];
  const bushes: GardenLayout['bushes'] = [];
  const rocks: Placement[] = [];
  const flowers: GardenLayout['flowers'] = [];
  const grass: Placement[] = [];
  const reeds: Placement[] = [];
  const lilies: Placement[] = [];
  const obstacles: Obstacle[] = [];

  // Muestreo por rechazo con separación mínima: se ve natural, sin filas.
  const scatter = (
    count: number,
    tries: number,
    sample: () => Vec2,
    accept: (x: number, z: number) => boolean,
    spacing: (x: number, z: number) => number,
    taken: Vec2[],
  ) => {
    const found: Vec2[] = [];
    for (let i = 0; i < tries && found.length < count; i++) {
      const { x, z } = sample();
      if (!accept(x, z)) continue;
      const gap = spacing(x, z);
      if (taken.some((p) => Math.hypot(p.x - x, p.z - z) < gap)) continue;
      taken.push({ x, z });
      found.push({ x, z });
    }
    return found;
  };
  const inDisc = (min: number, max: number) => () => {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(between((min / max) ** 2, 1)) * max;
    return { x: Math.cos(angle) * r, z: Math.sin(angle) * r };
  };

  // Árboles: un anillo de bosque cercano y denso justo pasando el claro, para que se sienta
  // como un pequeño jardín en un claro de bosque, no como un prado que se pierde de vista.
  const TREELINE_START = CLEARING_RADIUS + 3;
  const trunkSpots: Vec2[] = [];
  const treeSpots = scatter(
    210,
    7000,
    inDisc(TREELINE_START, GARDEN_RADIUS + 8),
    (x, z) => fromCenter(x, z) > TREELINE_START && nearPath(x, z) > 3 && fromPond(x, z) > POND.radius + 3 && fromSpawn(x, z) > 5,
    (x, z) => (fromCenter(x, z) > TREELINE_START + 10 ? 3 : 6.5),
    trunkSpots,
  );
  for (const { x, z } of treeSpots) {
    const r = fromCenter(x, z);
    const roll = random();
    // Los árboles en flor se quedan cerca del claro; los pinos, hacia el bosque.
    const kind: TreeKind = r < 22 ? (roll < 0.45 ? 'blossom' : roll < 0.85 ? 'round' : 'pine') : roll < 0.08 ? 'blossom' : roll < 0.55 ? 'round' : 'pine';
    const scale = between(0.85, 1.25) * (r > 27 ? 1.1 : 1);
    trees.push({ ...placement(x, z, scale, 3), kind });
    if (r < WALK_RADIUS + 3) obstacles.push({ kind: 'circle', x, z, radius: 0.3 * scale });
  }
  // Un árbol en flor grande justo pasando el claro, con un banco a su sombra.
  trees.push({ x: 10.5, z: -7.7, scale: 1.45, spin: 0.6, variant: 0, kind: 'blossom' });
  obstacles.push({ kind: 'circle', x: 10.5, z: -7.7, radius: 0.45 });

  const benches: Placement[] = [
    // Mirando al claro bajo el árbol en flor, y mirando al estanque.
    { x: 7.6, z: -5, scale: 1, spin: Math.atan2(-7.6, 5), variant: 0 },
    { x: -10.4, z: -4.6, scale: 1, spin: Math.atan2(POND.x + 10.4, POND.z + 4.6), variant: 0 },
  ];
  for (const bench of benches) {
    obstacles.push({ kind: 'box', x: bench.x, z: bench.z, halfWidth: 0.75, halfDepth: 0.3, angle: bench.spin });
  }

  // Farolitos a lo largo del sendero, alternando lados, y dos a la entrada del claro.
  const lanterns: Placement[] = [];
  const lanternAt = (t: number, side: number) => {
    const index = Math.min(Math.floor(t * (PATH.length - 1)), PATH.length - 2);
    const local = t * (PATH.length - 1) - index;
    const a = PATH[index];
    const b = PATH[index + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    const x = a.x + (b.x - a.x) * local + (-(b.z - a.z) / length) * side * 1.6;
    const z = a.z + (b.z - a.z) * local + ((b.x - a.x) / length) * side * 1.6;
    if (fromSpawn(x, z) < 4) return;
    lanterns.push({ x, z, scale: 1, spin: random() * Math.PI, variant: 0 });
    obstacles.push({ kind: 'circle', x, z, radius: 0.12 });
  };
  [0.28, 0.46, 0.64, 0.8].forEach((t, i) => lanternAt(t, i % 2 === 0 ? 1 : -1));
  lanternAt(0.97, 1);
  lanternAt(0.97, -1);

  // Arbustos: en grupos, a los pies de los árboles y bordeando el claro y el sendero sin taparlos.
  const bushSpots = scatter(
    95,
    5000,
    inDisc(CLEARING_RADIUS + 1.5, WALK_RADIUS + 6),
    (x, z) => nearPath(x, z) > 1.8 && fromPond(x, z) > POND.radius + 1.6 && fromSpawn(x, z) > 3.5,
    () => 1.9,
    [...trunkSpots.map((p) => ({ x: p.x + 0.9, z: p.z + 0.9 })), ...benches, ...lanterns],
  );
  for (const { x, z } of bushSpots) {
    const scale = between(0.7, 1.3);
    bushes.push({ ...placement(x, z, scale, 3), flowering: random() < 0.35 });
    if (fromCenter(x, z) < WALK_RADIUS + 2) obstacles.push({ kind: 'circle', x, z, radius: 0.55 * scale });
  }

  // Rocas: pequeñas sueltas, y piedras en la orilla del estanque.
  const rockSpots = scatter(
    18,
    2000,
    inDisc(CLEARING_RADIUS + 2, WALK_RADIUS),
    (x, z) => nearPath(x, z) > 1.5 && fromPond(x, z) > POND.radius + 2,
    () => 3,
    [...trunkSpots, ...bushSpots],
  );
  for (const { x, z } of rockSpots) {
    const scale = between(0.25, 0.8);
    rocks.push(placement(x, z, scale, 3));
    if (scale > 0.45) obstacles.push({ kind: 'circle', x, z, radius: 0.55 * scale });
  }
  for (let i = 0; i < 14; i++) {
    const angle = (i / 14) * Math.PI * 2 + between(-0.15, 0.15);
    const r = POND.radius + between(0.1, 0.5);
    const x = POND.x + Math.cos(angle) * r;
    const z = POND.z + Math.sin(angle) * r;
    if (distanceToPath(x, z, POND_PATH) < 1) continue;
    rocks.push(placement(x, z, between(0.25, 0.5), 3));
  }
  obstacles.push({ kind: 'circle', x: POND.x, z: POND.z, radius: POND.radius - 0.2 });

  // Juncos en la orilla y nenúfares en el agua.
  for (let i = 0; i < 40; i++) {
    const angle = random() * Math.PI * 2;
    const r = POND.radius + between(-0.5, 0.7);
    const x = POND.x + Math.cos(angle) * r;
    const z = POND.z + Math.sin(angle) * r;
    if (distanceToPath(x, z, POND_PATH) < 1.4) continue;
    reeds.push(placement(x, z, between(0.7, 1.2), 3));
  }
  for (let i = 0; i < 11; i++) {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * (POND.radius - 1.2);
    lilies.push(placement(POND.x + Math.cos(angle) * r, POND.z + Math.sin(angle) * r, between(0.7, 1.2), 3));
  }

  // Flores: un anillo alrededor del claro y manchas sueltas por el prado.
  const addPatch = (cx: number, cz: number, count: number, spread: number, color: FlowerColor) => {
    for (let i = 0; i < count; i++) {
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * spread;
      const x = cx + Math.cos(angle) * r;
      const z = cz + Math.sin(angle) * r;
      if (nearPath(x, z) < 0.8 || fromPond(x, z) < POND.radius + 0.3) continue;
      flowers.push({ ...placement(x, z, between(0.8, 1.25), 3), color: random() < 0.8 ? color : pick(FLOWER_COLORS) });
    }
  };
  for (let i = 0; i < 22; i++) {
    const angle = (i / 22) * Math.PI * 2;
    const r = CLEARING_RADIUS + between(-0.4, 0.6);
    addPatch(Math.cos(angle) * r, Math.sin(angle) * r, 5, 0.8, FLOWER_COLORS[i % FLOWER_COLORS.length]);
  }
  const patchSpots = scatter(32, 1500, inDisc(CLEARING_RADIUS + 3, WALK_RADIUS + 4), (x, z) => nearPath(x, z) > 1.2, () => 3.5, []);
  for (const { x, z } of patchSpots) addPatch(x, z, Math.floor(between(5, 13)), between(0.7, 1.4), pick(FLOWER_COLORS));

  // Pasto: matas por todo el jardín, más ralo en el claro y nunca sobre el sendero ni en el agua.
  for (let i = 0; i < 2600; i++) {
    const { x, z } = inDisc(0, GARDEN_RADIUS + 6)();
    if (nearPath(x, z) < 0.9 || fromPond(x, z) < POND.radius + 0.2) continue;
    if (fromCenter(x, z) < CLEARING_RADIUS - 1 && random() < 0.7) continue;
    grass.push(placement(x, z, between(0.55, 1.05), 3));
  }

  return {
    spawn: { leader: { x: SPAWN.x - 0.4, z: SPAWN.z }, follower: { x: SPAWN.x + 0.4, z: SPAWN.z }, yaw: Math.PI },
    path: PATH,
    pondPath: POND_PATH,
    pond: POND,
    trees,
    bushes,
    rocks,
    flowers,
    grass,
    reeds,
    lilies,
    benches,
    lanterns,
    world: { obstacles, boundsRadius: WALK_RADIUS },
  };
}

// Solo para pruebas y ajustes: un resumen de cuánto hay de cada cosa.
export function describeGarden(layout: GardenLayout = getGardenLayout()) {
  return {
    trees: layout.trees.length,
    bushes: layout.bushes.length,
    rocks: layout.rocks.length,
    flowers: layout.flowers.length,
    grass: layout.grass.length,
    reeds: layout.reeds.length,
    lilies: layout.lilies.length,
    benches: layout.benches.length,
    lanterns: layout.lanterns.length,
    obstacles: layout.world.obstacles.length,
  };
}

