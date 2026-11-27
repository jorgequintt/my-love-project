import type { Obstacle } from '../simulation.ts';
import { PLACES } from './places.ts';
import type { Pond, WorldDoc } from './types.ts';

/**
 * El río (JU-88; antes el arroyo de charquitos de BQ-21): Jorge, 27 nov: «en el río se ve particularmente mal, y se
 * puede caminar en el agua. Me gustaría que donde hubiese agua fuese cóncavo con una bonita textura del agua encima».
 * Sale de los charcos del arroyo (en orden) como una cinta suave con su cauce hundido; no se cruza caminando, salvo por
 * el puente (donde el sendero de la casita llega al río) y la islita del sauce, que queda como una península.
 */
// Alturas (m): el agua, el fondo del cauce, y cuánto baja la orilla antes del agua.
export const WATER_LEVEL = -0.2;
export const RIVER_BED = -0.6;
export const BANK = 0.8;
// El puente: dónde cruza (la z aproximada) y cuánto mide de ancho.
export const BRIDGES = [{ z: 0, width: 1.6 }];
export type RiverPoint = { x: number; z: number; half: number; tx: number; tz: number };

const isCreek = (pond: Pond) => pond.shallow === true;
const order = (pond: Pond) => Number(pond.id.split('-').pop()) || 0;

/** El centro del río, suavizado (Catmull-Rom) y con su ancho; tx, tz: hacia dónde corre. */
export function riverPath(doc: WorldDoc): RiverPoint[] {
  const ponds = doc.ponds.filter(isCreek).sort((a, b) => order(a) - order(b));
  if (ponds.length < 2) return [];
  const points: { x: number; z: number; half: number }[] = [];
  const at = (i: number) => ponds[Math.max(0, Math.min(ponds.length - 1, i))];
  const STEPS = 3;
  for (let i = 0; i < ponds.length - 1; i++) {
    const [p0, p1, p2, p3] = [at(i - 1), at(i), at(i + 1), at(i + 2)];
    for (let s = 0; s < STEPS; s++) {
      const t = s / STEPS;
      const cr = (a: number, b: number, c: number, d: number) => 0.5 * (2 * b + (-a + c) * t + (2 * a - 5 * b + 4 * c - d) * t * t + (-a + 3 * b - 3 * c + d) * t * t * t);
      // El ancho: un poco menos que los charcos (que se encimaban), suavizado entre uno y otro.
      points.push({ x: cr(p0.x, p1.x, p2.x, p3.x), z: cr(p0.z, p1.z, p2.z, p3.z), half: (p1.radius + (p2.radius - p1.radius) * t) * 0.78 });
    }
  }
  const last = ponds[ponds.length - 1];
  points.push({ x: last.x, z: last.z, half: last.radius * 0.78 });
  return points.map((p, i) => {
    const a = points[Math.max(0, i - 1)];
    const b = points[Math.min(points.length - 1, i + 1)];
    const length = Math.hypot(b.x - a.x, b.z - a.z) || 1;
    return { ...p, tx: (b.x - a.x) / length, tz: (b.z - a.z) / length };
  });
}

/** Dónde va cada puente: el punto del río más cerca de su z, y hacia dónde cruza (de orilla a orilla). */
export function bridgesOf(path: RiverPoint[]) {
  return BRIDGES.flatMap((bridge) => {
    if (path.length === 0) return [];
    const p = path.reduce((best, q) => (Math.abs(q.z - bridge.z) < Math.abs(best.z - bridge.z) ? q : best));
    // ax, az: de orilla a orilla (perpendicular al río); half: medio largo del puente.
    return [{ x: p.x, z: p.z, half: p.half + BANK, width: bridge.width, ax: -p.tz, az: p.tx }];
  });
}

/** El agua no se cruza: círculos a lo largo del río, salvo en los puentes y en la islita. */
export function riverObstacles(doc: WorldDoc): Obstacle[] {
  const path = riverPath(doc);
  const bridges = bridgesOf(path);
  const islita = PLACES.islita;
  const obstacles: Obstacle[] = [];
  for (let i = 0; i < path.length; i += 1) {
    const p = path[i];
    if (bridges.some((b) => Math.hypot(b.x - p.x, b.z - p.z) < b.width / 2 + p.half)) continue;
    if (Math.hypot(p.x - islita.x, p.z - islita.z) < islita.r + p.half) continue;
    obstacles.push({ kind: 'circle', x: p.x, z: p.z, radius: p.half + 0.15 });
  }
  return obstacles;
}

/** El piso del puente (para caminar encima, sin hundirse en las tablas): círculos a lo largo, siguiendo el arco. */
export function riverFloors(doc: WorldDoc) {
  return bridgesOf(riverPath(doc)).flatMap((b) =>
    Array.from({ length: 9 }, (_, i) => {
      const s = -b.half + (i / 8) * b.half * 2;
      return { x: b.x + b.ax * s, z: b.z + b.az * s, radius: Math.max(b.width / 2, b.half / 8 + 0.1), height: 0.11 + 0.22 * (1 - (s / b.half) ** 2) };
    }),
  );
}

