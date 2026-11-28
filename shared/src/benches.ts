import type { Vec2 } from './simulation.ts';

/**
 * Lugares para sentarse: dos por banco, uno a cada lado del centro, mirando hacia el frente del banco.
 * Se numeran por orden de banco en el documento del mundo (2·i y 2·i+1), igual en el servidor y en los teléfonos.
 */
// lie: en la cama (SC-25), acostado en vez de sentado.
export type BenchSpot = { x: number; z: number; yaw: number; bench: number; lie?: boolean; stand?: Vec2 };

// 44 cm entre los dos: hombro con hombro, cerca para apoyarse y abrazarse.
const SPOT_OFFSET = 0.22;
// Hasta dónde se puede estar para sentarse en un lugar.
export const SIT_REACH = 2;
// Al levantarse, se sale por delante del banco (fuera de su caja de choque).
const STAND_FORWARD = 0.62;

// exitSide fija el costado libre cuando el otro está contra una pared.
// Un banco con rotación `r` (rotation.y de three.js) tiene su frente hacia (sin r, cos r) y su eje largo en (cos r, −sin r).
export function benchSpots(benches: readonly { x: number; z: number; r: number; exitSideways?: boolean; exitSide?: -1 | 1; standForward?: number }[]): BenchSpot[] {
  return benches.flatMap((bench, i) =>
    [-1, 1].map((side) => ({
      x: bench.x + Math.cos(bench.r) * SPOT_OFFSET * side,
      z: bench.z - Math.sin(bench.r) * SPOT_OFFSET * side,
      yaw: bench.r,
      bench: i,
      ...(bench.standForward === undefined ? {} : { stand: {
        x: bench.x + Math.cos(bench.r) * SPOT_OFFSET * side + Math.sin(bench.r) * bench.standForward,
        z: bench.z - Math.sin(bench.r) * SPOT_OFFSET * side + Math.cos(bench.r) * bench.standForward,
      } }),
      ...(bench.exitSideways ? { stand: { x: bench.x + Math.cos(bench.r) * 1.45 * (bench.exitSide ?? side) + (bench.exitSide ? Math.sin(bench.r) * .28 * side : 0), z: bench.z - Math.sin(bench.r) * 1.45 * (bench.exitSide ?? side) + (bench.exitSide ? Math.cos(bench.r) * .28 * side : 0) } } : {}),
    })),
  );
}

// Dónde queda parado quien se levanta de ese lugar.
export function standingSpot(spot: BenchSpot): Vec2 {
  if (spot.stand) return { ...spot.stand };
  // De la cama se baja por los pies (fuera de su caja).
  const forward = spot.lie ? 0.7 : STAND_FORWARD;
  return { x: spot.x + Math.sin(spot.yaw) * forward, z: spot.z + Math.cos(spot.yaw) * forward };
}

// El lugar libre más cercano, si hay alguno al alcance.
export function nearestFreeSpot(spots: readonly BenchSpot[], pos: Vec2, taken: number | null, bench?: number) {
  let best: number | null = null;
  let bestDistance = SIT_REACH;
  spots.forEach((spot, i) => {
    if (i === taken || bench !== undefined && spot.bench !== bench) return;
    const distance = Math.hypot(spot.x - pos.x, spot.z - pos.z);
    if (distance < bestDistance) {
      best = i;
      bestDistance = distance;
    }
  });
  return best as number | null;
}

// El otro lugar del mismo banco.
export const neighborSpot = (spot: number) => spot ^ 1;
