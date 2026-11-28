import { arrangement, type Together } from './together.ts';
import { SIT_REACH, standingSpot, type BenchSpot } from './benches.ts';
import type { Vec2 } from './simulation.ts';

export const SEAT_ENTRY_SECONDS = 1.15;
export const SEAT_UPRIGHT = 0;
export const SEAT_SHOULDER = 1;
export type Seating = { spots: [BenchSpot, BenchSpot]; indices?: [number, number] };
type Body = { pos: Vec2; seat?: number | null };

/** Preserve who is already sitting on each side, including when she sat first. Beds are separate interactions. */
export function seatedPair(spots: readonly BenchSpot[], bodies: readonly Body[]): Seating | null {
  const indices = bodies.map(body => body.seat);
  if (indices.some(i => i == null) || indices[0] === indices[1]) return null;
  const pair = indices.map(i => spots[i!]);
  if (pair.some(s => !s || s.lie) || pair[0].bench !== pair[1].bench) return null;
  return { spots: pair as Seating['spots'], indices: indices as [number, number] };
}

export function nearbySeating(spots: readonly BenchSpot[], bodies: readonly Body[], own: 0 | 1, bench?: number): Seating | null {
  if (bench !== undefined && !Number.isInteger(bench)) return null;
  const candidates = [...new Set(spots.filter(s => !s.lie).map(s => s.bench))]
    .filter(id => bench === undefined || id === bench)
    .map((id): Seating | null => {
      const indices = spots.flatMap((s, i) => !s.lie && s.bench === id ? [i] : []).slice(0, 2);
      if (indices.length !== 2) return null;
      // Él a la izquierda del banco y ella a su derecha: del mismo lado en que queda en sus piernas (Jorge, 27 nov: «la
      // posición de ella y yo están invertidas al sentarnos, y se normaliza cuando se sienta en mis piernas»).
      const yaw = spots[indices[0]].yaw;
      const leftward = (i: number) => spots[i].x * Math.cos(yaw) - spots[i].z * Math.sin(yaw);
      if (leftward(indices[0]) < leftward(indices[1])) indices.reverse();
      // Si alguno ya está sentado, se respeta su lado.
      if (bodies[0].seat === indices[1] || bodies[1].seat === indices[0]) indices.reverse();
      return { spots: indices.map(i => spots[i]) as Seating['spots'], indices: indices as [number, number] };
    }).filter((pair): pair is Seating => !!pair)
    .filter(pair => bodies.every((body, i) => Math.hypot(body.pos.x - pair.spots[i].x, body.pos.z - pair.spots[i].z) <= (i === own ? SIT_REACH : 14)))
    .sort((a, b) => { const first = seatingAnchor(a), second = seatingAnchor(b); return Math.hypot(bodies[own].pos.x - first.x, bodies[own].pos.z - first.z) - Math.hypot(bodies[own].pos.x - second.x, bodies[own].pos.z - second.z); });
  return candidates[0] ?? null;
}
export function seatingAnchor(seating: Seating, lap = false) {
  const [him, her] = seating.spots;
  return { x: lap ? him.x : (him.x + her.x) / 2, z: lap ? him.z : (him.z + her.z) / 2, yaw: him.yaw };
}
export function seatingExit(seating: Seating, seat: 0 | 1) {
  return { pos: standingSpot(seating.spots[seat]), yaw: seating.spots[seat].yaw };
}

/** The fire log has its own interaction, but supports the same seated follow-up. */
export function togetherSeating(together: Together | null | undefined): Seating | null {
  if (together?.seating) return together.seating;
  if (together?.kind !== 'fogata') return null;
  return { spots: ([0, 1] as const).map(i => ({ ...arrangement(together, i).pos, yaw: together.yaw, bench: -1 })) as Seating['spots'] };
}
