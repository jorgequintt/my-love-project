import { createRandom } from './random.ts';
import type { Obstacle, World } from './simulation.ts';

// Jardín de noche a la luz de la luna: la misma familia de azules de la ciudad, llevada al verde.
export const GARDEN_COLORS = {
  sky: '#2a6594',
  grass: '#21463f',
  path: '#8b9ea3',
  hedge: '#1f443d',
  stone: '#7d8b96',
  wood: '#3a3f4d',
  iron: '#2b2f3a',
  trunk: '#2b2c35',
  canopy: '#2d5953',
  blossom: '#cdd9ea',
  distant: '#173532',
  water: '#123a5e',
  lamp: '#ffd9a0',
  moon: '#eef3fa',
  flowers: ['#e3eaf3', '#9cc3e6', '#e2b8c8'],
} as const;

export type GardenBox = { x: number; z: number; y: number; width: number; height: number; depth: number; angle: number; color: string };
export type GardenCylinder = { x: number; z: number; y: number; radius: number; height: number; color: string };
export type GardenTree = { x: number; z: number; trunkHeight: number; canopyRadius: number; kind: 'green' | 'blossom'; spin: number };
export type DistantTree = { x: number; z: number; height: number; radius: number };
export type GardenFlower = { x: number; z: number; y: number; size: number; color: string };

export type GardenLayout = {
  boxes: GardenBox[];
  cylinders: GardenCylinder[];
  trees: GardenTree[];
  distantTrees: DistantTree[];
  flowers: GardenFlower[];
  lamps: { x: number; z: number; y: number }[];
  world: World;
  spawnZ: number;
};

const CLEARING_RADIUS = 16;
const RING_SEGMENTS = 32;
const ROOM_DISTANCE = 70;
const ROOM_HALF = 13;
const ROOM_GAP = 4;
const LOW_HEDGE = 1.0;
const ROOM_HEDGE = 1.3;
const HEDGE_THICKNESS = 0.9;
const PATH_WIDTH = 3;
const BOUNDS_RADIUS = 97;
const LAMP_HEIGHT = 2.6;

// Norte (-Z) queda enfrente de la vista inicial. Cada eje lleva del claro a una habitación.
const AXES = {
  north: { x: 0, z: -1 },
  east: { x: 1, z: 0 },
  south: { x: 0, z: 1 },
  west: { x: -1, z: 0 },
} as const;
type Axis = (typeof AXES)[keyof typeof AXES];

let cached: GardenLayout | null = null;

export function getGardenLayout(): GardenLayout {
  cached ??= createGardenLayout();
  return cached;
}

function createGardenLayout(): GardenLayout {
  const random = createRandom('jardin');
  const between = (min: number, max: number) => min + (max - min) * random();
  const pick = <T,>(items: readonly T[]) => items[Math.floor(random() * items.length)];

  const boxes: GardenBox[] = [];
  const cylinders: GardenCylinder[] = [];
  const trees: GardenTree[] = [];
  const distantTrees: DistantTree[] = [];
  const flowers: GardenFlower[] = [];
  const lamps: GardenLayout['lamps'] = [];
  const obstacles: Obstacle[] = [];

  const addBox = (box: Omit<GardenBox, 'angle'> & { angle?: number }, solid = true) => {
    const placed = { angle: 0, ...box };
    boxes.push(placed);
    if (solid) obstacles.push({ kind: 'box', x: placed.x, z: placed.z, halfWidth: placed.width / 2, halfDepth: placed.depth / 2, angle: placed.angle });
  };
  const addTree = (x: number, z: number, kind: GardenTree['kind'], scale = 1) => {
    trees.push({ x, z, kind, trunkHeight: between(1.6, 2.4) * scale, canopyRadius: between(1.8, 2.6) * scale, spin: random() * Math.PI });
    obstacles.push({ kind: 'circle', x, z, radius: 0.35 * scale });
  };
  const addFlower = (x: number, z: number, y = 0.22, size = between(0.12, 0.2)) => {
    flowers.push({ x, z, y, size, color: pick(GARDEN_COLORS.flowers) });
  };

  // En coordenadas de habitación: u es lateral al eje, v avanza a lo largo del eje, alejándose del claro.
  const toWorld = (axis: Axis, center: number, u: number, v: number) => ({
    x: -axis.z * u + axis.x * (center + v),
    z: axis.x * u + axis.z * (center + v),
  });
  const extent = (axis: Axis, alongU: number, alongV: number) => ({
    width: Math.abs(axis.z) * alongU + Math.abs(axis.x) * alongV,
    depth: Math.abs(axis.x) * alongU + Math.abs(axis.z) * alongV,
  });

  // El claro del baile: un círculo de césped rodeado por un seto bajo, abierto hacia los cuatro senderos.
  for (let k = 0; k < RING_SEGMENTS; k++) {
    if (k % (RING_SEGMENTS / 4) === 0) continue;
    const angle = (k / RING_SEGMENTS) * Math.PI * 2;
    addBox({
      x: CLEARING_RADIUS * Math.cos(angle),
      z: CLEARING_RADIUS * Math.sin(angle),
      y: 0,
      width: (2 * Math.PI * CLEARING_RADIUS) / RING_SEGMENTS + 0.15,
      height: LOW_HEDGE,
      depth: HEDGE_THICKNESS,
      angle: -angle - Math.PI / 2,
      color: GARDEN_COLORS.hedge,
    });
  }
  for (let i = 0, count = Math.round((2 * Math.PI * (CLEARING_RADIUS - 1.1)) / 0.35); i < count; i++) {
    const angle = (i / count) * Math.PI * 2;
    const offAxis = Math.abs(((angle + Math.PI / 4) % (Math.PI / 2)) - Math.PI / 4);
    if (offAxis < 0.14) continue;
    addFlower((CLEARING_RADIUS - 1.1) * Math.cos(angle), (CLEARING_RADIUS - 1.1) * Math.sin(angle));
  }
  for (let k = 0; k < 8; k++) {
    const angle = Math.PI / 8 + (k * Math.PI) / 4;
    addTree(21 * Math.cos(angle), 21 * Math.sin(angle), 'blossom');
  }
  for (let k = 0; k < 4; k++) {
    const angle = Math.PI / 4 + (k * Math.PI) / 2;
    const boxAngle = -angle - Math.PI / 2;
    const r = 12;
    addBox({ x: r * Math.cos(angle), z: r * Math.sin(angle), y: 0, width: 1.6, height: 0.4, depth: 0.45, angle: boxAngle, color: GARDEN_COLORS.wood });
    addBox({ x: (r + 0.28) * Math.cos(angle), z: (r + 0.28) * Math.sin(angle), y: 0.4, width: 1.6, height: 0.5, depth: 0.08, angle: boxAngle, color: GARDEN_COLORS.wood }, false);
  }

  for (const axis of Object.values(AXES)) {
    // Sendero de grava hasta el centro de la habitación.
    const pathStart = CLEARING_RADIUS - 1;
    const pathEnd = ROOM_DISTANCE + (axis === AXES.south ? ROOM_HALF - 1 : 0);
    const middle = toWorld(axis, 0, 0, (pathStart + pathEnd) / 2);
    addBox({ ...middle, y: 0.005, height: 0.03, ...extent(axis, PATH_WIDTH, pathEnd - pathStart), color: GARDEN_COLORS.path }, false);

    // Faroles a ambos lados del sendero.
    for (let v = 22; v <= 54; v += 8) {
      for (const side of [-1, 1]) {
        const at = toWorld(axis, 0, side * (PATH_WIDTH / 2 + 0.8), v);
        addBox({ ...at, y: 0, width: 0.12, height: LAMP_HEIGHT, depth: 0.12, color: GARDEN_COLORS.iron });
        lamps.push({ ...at, y: LAMP_HEIGHT + 0.12 });
      }
    }

    // Habitación de setos, abierta solo hacia el claro.
    const wall = (u: number, v: number, alongU: number, alongV: number) =>
      addBox({ ...toWorld(axis, ROOM_DISTANCE, u, v), y: 0, height: ROOM_HEDGE, ...extent(axis, alongU, alongV), color: GARDEN_COLORS.hedge });
    const side = ROOM_HALF * 2 + HEDGE_THICKNESS;
    const halfGap = ROOM_GAP / 2;
    const piece = ROOM_HALF + HEDGE_THICKNESS / 2 - halfGap;
    wall(-(halfGap + piece / 2), -ROOM_HALF, piece, HEDGE_THICKNESS);
    wall(halfGap + piece / 2, -ROOM_HALF, piece, HEDGE_THICKNESS);
    wall(0, ROOM_HALF, side, HEDGE_THICKNESS);
    wall(-ROOM_HALF, 0, HEDGE_THICKNESS, side);
    wall(ROOM_HALF, 0, HEDGE_THICKNESS, side);
  }

  // Norte: la fuente.
  {
    const c = toWorld(AXES.north, ROOM_DISTANCE, 0, 0);
    cylinders.push({ ...c, y: 0, radius: 3.2, height: 0.55, color: GARDEN_COLORS.stone });
    cylinders.push({ ...c, y: 0.5, radius: 2.85, height: 0.08, color: GARDEN_COLORS.water });
    cylinders.push({ ...c, y: 0.55, radius: 0.32, height: 1.5, color: GARDEN_COLORS.stone });
    cylinders.push({ ...c, y: 2.0, radius: 1.1, height: 0.22, color: GARDEN_COLORS.stone });
    obstacles.push({ kind: 'circle', ...c, radius: 3.3 });
    for (let i = 0; i < 70; i++) {
      const angle = (i / 70) * Math.PI * 2;
      addFlower(c.x + 4.2 * Math.cos(angle), c.z + 4.2 * Math.sin(angle));
    }
    for (const u of [-8.5, 8.5]) for (const v of [-8.5, 8.5]) addTree(...xz(toWorld(AXES.north, ROOM_DISTANCE, u, v)), 'blossom');
  }

  // Este: el parterre, canteros de flores a ambos lados del sendero.
  for (const u of [-6.5, 6.5]) {
    for (const v of [-6, 0, 6]) {
      const at = toWorld(AXES.east, ROOM_DISTANCE, u, v);
      const bed = extent(AXES.east, 4.5, 4);
      addBox({ ...at, y: 0, height: 0.45, ...bed, color: GARDEN_COLORS.hedge });
      for (let i = 0; i < 30; i++) {
        addFlower(at.x + between(-0.45, 0.45) * bed.width, at.z + between(-0.45, 0.45) * bed.depth, 0.52);
      }
    }
  }

  // Oeste: el huerto.
  for (const u of [-9, -4.5, 4.5, 9]) {
    for (const v of [-7.5, -2.5, 2.5, 7.5]) addTree(...xz(toWorld(AXES.west, ROOM_DISTANCE, u, v)), 'green', 0.65);
  }

  // Sur: túnel de arcos con rosas. Aquí empieza la experiencia.
  for (let v = -12; v <= 12; v += 3) {
    for (const u of [-1.9, 1.9]) {
      addBox({ ...toWorld(AXES.south, ROOM_DISTANCE, u, v), y: 0, width: 0.18, height: 2.7, depth: 0.18, color: GARDEN_COLORS.iron });
    }
    const top = toWorld(AXES.south, ROOM_DISTANCE, 0, v);
    addBox({ ...top, y: 2.6, height: 0.2, ...extent(AXES.south, 4.2, 0.25), color: GARDEN_COLORS.iron }, false);
    for (let i = 0; i < 16; i++) addFlower(top.x + between(-2, 2), top.z + between(-0.15, 0.15), 2.76, between(0.05, 0.09));
  }
  for (const u of [-8.5, 8.5]) for (const v of [-8.5, 8.5]) addTree(...xz(toWorld(AXES.south, ROOM_DISTANCE, u, v)), 'blossom');

  // Árboles sueltos entre las habitaciones, sin invadir senderos ni setos.
  const scattered: { x: number; z: number }[] = [];
  for (let attempt = 0; attempt < 400 && scattered.length < 45; attempt++) {
    const r = between(26, 94);
    const angle = random() * Math.PI * 2;
    const x = r * Math.cos(angle);
    const z = r * Math.sin(angle);
    const inCorridor = Object.values(AXES).some((a) => x * a.x + z * a.z > 10 && Math.abs(-x * a.z + z * a.x) < ROOM_HALF + 3);
    const crowded = scattered.some((t) => Math.hypot(t.x - x, t.z - z) < 5);
    if (inCorridor || crowded) continue;
    scattered.push({ x, z });
    addTree(x, z, random() < 0.3 ? 'blossom' : 'green', between(0.9, 1.3));
  }

  // El bosque que cierra el jardín, fuera del área caminable.
  for (let i = 0; i < 150; i++) {
    const angle = (i / 150) * Math.PI * 2 + between(-0.02, 0.02);
    const r = between(102, 130);
    trees.push({ x: r * Math.cos(angle), z: r * Math.sin(angle), kind: 'green', trunkHeight: between(2, 3.2), canopyRadius: between(2.8, 4.5), spin: random() * Math.PI });
  }

  // Siluetas lejanas de coníferas: el "skyline" del jardín, que la niebla funde con el cielo.
  for (let i = 0; i < 220; i++) {
    const angle = random() * Math.PI * 2;
    const r = between(170, 420);
    distantTrees.push({ x: r * Math.cos(angle), z: r * Math.sin(angle), height: between(14, 30), radius: between(4, 8) });
  }

  return {
    boxes,
    cylinders,
    trees,
    distantTrees,
    flowers,
    lamps,
    world: { obstacles, boundsRadius: BOUNDS_RADIUS },
    // Dentro del túnel, lo bastante adentro para que la cámara quede delante del seto del fondo.
    spawnZ: ROOM_DISTANCE + ROOM_HALF - 9,
  };
}

function xz(point: { x: number; z: number }): [number, number] {
  return [point.x, point.z];
}
