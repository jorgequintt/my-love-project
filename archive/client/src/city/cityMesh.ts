import { buildMeshBuffers, generateFaces, type NestedSparseArray3D } from 'greedy-mesh';
import type { Building, CityPlan } from 'citygrid';

// Detalle fijo por distancia al centro de la plaza: la cámara nunca sale de ella.
export const LOD_BANDS = [
  { maxDistance: 1300, snap: 3 },
  { maxDistance: 1780, snap: 6 },
  { maxDistance: Infinity, snap: 12 },
] as const;

const CHUNK_COLUMNS = 4;
const CHUNK_ROWS = 6;

const OWN = 1;
const NEIGHBOR = 2;
type Cell = typeof OWN | typeof NEIGHBOR;

type Box = { x0: number; x1: number; z0: number; z1: number; y0: number; y1: number };

// Sombreado horneado por orientación de la cara: el material de los edificios no usa luces.
const FACE_SHADE: Record<string, number> = { '1,0,0': 1, '-1,0,0': 0.82, '0,1,0': 1.25, '0,0,1': 0.92, '0,0,-1': 0.74 };

export type CityChunk = {
  positions: Float32Array;
  normals: Float32Array;
  colors: Float32Array;
};

export type CityMeshStats = {
  buildings: number;
  buildingsPerBand: number[];
  triangles: number;
  voxelCells: number;
  chunks: number;
};

const snapTo = (value: number, step: number) => Math.round(value / step) * step;

function snapBuilding(building: Building, snap: number): Box[] {
  const boxes: Box[] = [];
  for (const tier of building.tiers) {
    const box = {
      x0: snapTo(tier.x, snap),
      x1: snapTo(tier.x + tier.width, snap),
      z0: snapTo(tier.z, snap),
      z1: snapTo(tier.z + tier.depth, snap),
      y0: snapTo(tier.bottom, snap),
      y1: snapTo(tier.top, snap),
    };
    if (box.x1 > box.x0 && box.z1 > box.z0 && box.y1 > box.y0) boxes.push(box);
  }
  return boxes;
}

// Los volúmenes nacen del suelo y se estrechan hacia arriba, así que cada columna es sólida hasta su techo.
function heightAt(boxes: Box[], x: number, z: number) {
  let height = 0;
  for (const b of boxes) {
    if (x > b.x0 && x < b.x1 && z > b.z0 && z < b.z1 && b.y1 > height) height = b.y1;
  }
  return height;
}

const sortedUnique = (values: number[]) => [...new Set(values)].sort((a, b) => a - b);

/**
 * Malla de un edificio con greedy-mesh sobre una cuadrícula comprimida: en vez de un vóxel por metro,
 * una celda por cada franja entre bordes reales de sus volúmenes. Alrededor se agrega un anillo con
 * la ocupación de los edificios vecinos de la manzana, para que las medianeras queden ocultas; las
 * caras de ese anillo se descartan.
 */
function meshBuilding(own: Box[], neighbors: Box[], ring: number, output: number[][], color: [number, number, number]) {
  const minX = Math.min(...own.map((b) => b.x0));
  const maxX = Math.max(...own.map((b) => b.x1));
  const minZ = Math.min(...own.map((b) => b.z0));
  const maxZ = Math.max(...own.map((b) => b.z1));
  const top = Math.max(...own.map((b) => b.y1));

  const inRing = (v: number, lo: number, hi: number) => v > lo - ring && v < hi + ring;
  const xs = sortedUnique([minX - ring, maxX + ring, ...own.flatMap((b) => [b.x0, b.x1]), ...neighbors.flatMap((b) => [b.x0, b.x1]).filter((v) => inRing(v, minX, maxX))]);
  const zs = sortedUnique([minZ - ring, maxZ + ring, ...own.flatMap((b) => [b.z0, b.z1]), ...neighbors.flatMap((b) => [b.z0, b.z1]).filter((v) => inRing(v, minZ, maxZ))]);
  const ys = sortedUnique([0, ...own.map((b) => b.y1), ...neighbors.map((b) => b.y1).filter((v) => v < top)]);

  const grid: NestedSparseArray3D<Cell> = [];
  let cells = 0;
  for (let i = 0; i < xs.length - 1; i++) {
    const cx = (xs[i] + xs[i + 1]) / 2;
    for (let k = 0; k < zs.length - 1; k++) {
      const cz = (zs[k] + zs[k + 1]) / 2;
      const inside = cx > minX && cx < maxX && cz > minZ && cz < maxZ;
      const height = heightAt(inside ? own : neighbors, cx, cz);
      for (let j = 0; j < ys.length - 1 && (ys[j] + ys[j + 1]) / 2 < height; j++) {
        ((grid[i] ??= [])[j] ??= [])[k] = inside ? OWN : NEIGHBOR;
        cells++;
      }
    }
  }

  const faces = generateFaces(grid);
  const ownFaces = faces.get(OWN);
  if (!ownFaces) return cells;
  // La base nunca se ve: queda al ras del agua.
  const buffers = buildMeshBuffers(new Map([[OWN, { ...ownFaces, '-y': [] }]]), () => [1, 1, 1]);

  const [positions, normals, colors] = output;
  const p = buffers.positions;
  const n = buffers.normals;
  for (let v = 0; v < p.length; v += 9) {
    const shade = FACE_SHADE[`${n[v]},${n[v + 1]},${n[v + 2]}`] ?? 1;
    // greedy-mesh ya emite triángulos antihorarios vistos desde fuera (frente en three.js).
    for (const corner of [0, 3, 6]) {
      const y = ys[p[v + corner + 1]];
      positions.push(xs[p[v + corner]], y, zs[p[v + corner + 2]]);
      normals.push(n[v], n[v + 1], n[v + 2]);
      // Las bases se oscurecen un poco, como si la niebla se asentara al nivel del agua.
      const fade = 0.7 + 0.3 * Math.min(y / 180, 1);
      colors.push(color[0] * shade * fade, color[1] * shade * fade, color[2] * shade * fade);
    }
  }
  return cells;
}

// Variación sutil y estable por edificio para que las masas contiguas se distingan.
function buildingTint(id: number): [number, number, number] {
  const t = Math.sin(id * 12.9898) * 43758.5453;
  const v = 0.88 + 0.24 * (t - Math.floor(t));
  return [v, v, v];
}

export function buildCityChunks(plan: CityPlan, origin: { x: number; z: number }): { chunks: CityChunk[]; stats: CityMeshStats } {
  const byBlock = new Map<string, Building[]>();
  for (const b of plan.buildings) {
    const key = `${b.block.col},${b.block.row}`;
    if (!byBlock.has(key)) byBlock.set(key, []);
    byBlock.get(key)!.push(b);
  }

  const chunkData = new Map<string, number[][]>();
  const stats: CityMeshStats = { buildings: plan.buildings.length, buildingsPerBand: LOD_BANDS.map(() => 0), triangles: 0, voxelCells: 0, chunks: 0 };

  for (const building of plan.buildings) {
    const distance = Math.hypot(building.x + building.width / 2 - origin.x, building.z + building.depth / 2 - origin.z);
    const band = LOD_BANDS.findIndex((b) => distance <= b.maxDistance);
    const { snap } = LOD_BANDS[band];
    stats.buildingsPerBand[band]++;

    const own = snapBuilding(building, snap).map((b) => ({ ...b, x0: b.x0 - origin.x, x1: b.x1 - origin.x, z0: b.z0 - origin.z, z1: b.z1 - origin.z }));
    if (own.length === 0) continue;
    const neighbors = byBlock
      .get(`${building.block.col},${building.block.row}`)!
      .filter((other) => other !== building)
      .flatMap((other) => snapBuilding(other, snap))
      .map((b) => ({ ...b, x0: b.x0 - origin.x, x1: b.x1 - origin.x, z0: b.z0 - origin.z, z1: b.z1 - origin.z }));

    const chunkKey = `${Math.floor(building.block.col / CHUNK_COLUMNS)},${Math.floor(building.block.row / CHUNK_ROWS)}`;
    if (!chunkData.has(chunkKey)) chunkData.set(chunkKey, [[], [], []]);
    stats.voxelCells += meshBuilding(own, neighbors, snap, chunkData.get(chunkKey)!, buildingTint(building.id));
  }

  const chunks = [...chunkData.values()]
    .filter(([positions]) => positions.length > 0)
    .map(([positions, normals, colors]) => ({
      positions: new Float32Array(positions),
      normals: new Float32Array(normals),
      colors: new Float32Array(colors),
    }));
  stats.chunks = chunks.length;
  stats.triangles = chunks.reduce((sum, c) => sum + c.positions.length / 9, 0);
  return { chunks, stats };
}
