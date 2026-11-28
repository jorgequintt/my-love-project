import { standingSpot } from './benches.ts';
import { BED } from './world/cottage.ts';
import type { Together } from './together.ts';
import { insideBounds, type Vec2, type World, type Obstacle } from './simulation.ts';

export type Approach = { paths: [Vec2[], Vec2[]]; yaws: [number, number]; facing: [number, number]; duration: number };
export const AUTO_APPROACH_REACH = 14;
const distance = (a: Vec2, b: Vec2) => Math.hypot(a.x - b.x, a.z - b.z);
const smooth = (u: number) => { const v = Math.max(0, Math.min(1, u)); return v * v * (3 - 2 * v); };
export function clearAt(point: Vec2, world: World, radius = .24) {
  if (!insideBounds(world, point.x, point.z, radius)) return false;
  return world.obstacles.every(o => {
    if (o.kind === 'circle') return distance(point, o) >= o.radius + radius;
    const c = Math.cos(o.angle), s = Math.sin(o.angle), x = point.x - o.x, z = point.z - o.z;
    const dx = Math.max(0, Math.abs(x * c - z * s) - o.halfWidth), dz = Math.max(0, Math.abs(x * s + z * c) - o.halfDepth);
    return Math.hypot(dx, dz) >= radius;
  });
}
export function clearSegment(a: Vec2, b: Vec2, world: World) {
  const steps = Math.max(1, Math.ceil(distance(a, b) / .12));
  for (let i = 0; i <= steps; i++) if (!clearAt({ x: a.x + (b.x - a.x) * i / steps, z: a.z + (b.z - a.z) * i / steps }, world)) return false;
  return true;
}
/** Small, bounded A* performed once by the room, never each frame on the phone. */
export function approachPath(from: Vec2, to: Vec2, source: World): Vec2[] | null {
  // Leave enough space to walk out the front door and around the enlarged cabin to its rear seats.
  const margin = 10, minX = Math.min(from.x, to.x) - margin, maxX = Math.max(from.x, to.x) + margin;
  const minZ = Math.min(from.z, to.z) - margin, maxZ = Math.max(from.z, to.z) + margin;
  const obstacles = source.obstacles.filter((o: Obstacle) => { const r = o.kind === 'circle' ? o.radius : Math.hypot(o.halfWidth, o.halfDepth); return o.x + r >= minX && o.x - r <= maxX && o.z + r >= minZ && o.z - r <= maxZ; });
  const world = { ...source, obstacles };
  if (!clearAt(to, world)) return null;
  // A seated person may begin inside the seat collider; step out to the nearest reachable edge first.
  let start = { ...from };
  if (!clearAt(start, world)) {
    let found = false;
    for (let r = .3; r <= 1.2 && !found; r += .15) for (let i = 0; i < 24 && !found; i++) {
      const candidate = { x: from.x + Math.cos(i * Math.PI / 12) * r, z: from.z + Math.sin(i * Math.PI / 12) * r };
      if (clearAt(candidate, world)) { start = candidate; found = true; }
    }
    if (!found) return null;
  }
  const prefix = distance(from, start) > .01 ? [{ ...from }, start] : [start];
  if (clearSegment(start, to, world)) return [...prefix, { ...to }];
  const step = .35;
  type Node = { p: Vec2; x: number; z: number; g: number; f: number; previous?: Node };
  const key = (x: number, z: number) => `${x},${z}`;
  const first: Node = { p: start, x: 0, z: 0, g: 0, f: distance(start, to) }, open = [first], best = new Map([[key(0, 0), first]]);
  for (let n = 0; open.length && n < 8000; n++) {
    let index = 0; for (let j = 1; j < open.length; j++) if (open[j].f < open[index].f) index = j;
    const current = open.splice(index, 1)[0];
    if (best.get(key(current.x, current.z)) !== current) continue;
    if (distance(current.p, to) < .6 && clearSegment(current.p, to, world)) {
      const raw: Vec2[] = [{ ...to }]; let node: Node | undefined = current;
      while (node) { raw.unshift(node.p); node = node.previous; }
      const result = [...prefix]; let at = 0;
      while (at < raw.length - 1) { let next = raw.length - 1; while (next > at + 1 && !clearSegment(raw[at], raw[next], world)) next--; result.push(raw[next]); at = next; }
      return result;
    }
    for (let dx = -1; dx <= 1; dx++) for (let dz = -1; dz <= 1; dz++) {
      if (!dx && !dz) continue;
      const x = current.x + dx, z = current.z + dz, p = { x: start.x + x * step, z: start.z + z * step };
      if (p.x < minX || p.x > maxX || p.z < minZ || p.z > maxZ || !clearSegment(current.p, p, world)) continue;
      const g = current.g + step * Math.hypot(dx, dz), old = best.get(key(x, z));
      if (old && old.g <= g) continue;
      const next = { p, x, z, g, f: g + distance(p, to), previous: current }; best.set(key(x, z), next); open.push(next);
    }
  }
  return null;
}
export const pathLength = (path: Vec2[]) => path.slice(1).reduce((sum, p, i) => sum + distance(path[i], p), 0);
function pointAlong(path: Vec2[], length: number): Vec2 {
  for (let i = 1; i < path.length; i++) { const d = distance(path[i - 1], path[i]); if (length <= d && d > 0) { const u = Math.max(0, length / d); return { x: path[i - 1].x + (path[i].x - path[i - 1].x) * u, z: path[i - 1].z + (path[i].z - path[i - 1].z) * u }; } length -= d; }
  return { ...path[path.length - 1] };
}
/** Same clock and route on both phones, with a short acceleration/deceleration and a final turn. */
export function sampleApproach(approach: Approach, seat: 0 | 1, time: number) {
  const path = approach.paths[seat], length = pathLength(path), walking = Math.max(.1, approach.duration - .35);
  const u = Math.max(0, Math.min(1, time / walking)), ramp = .12;
  const progress = u < ramp ? u * u / (2 * ramp * (1 - ramp)) : u > 1 - ramp ? 1 - (1 - u) ** 2 / (2 * ramp * (1 - ramp)) : (u - ramp / 2) / (1 - ramp);
  const d = progress * length, pos = pointAlong(path, d), a = pointAlong(path, Math.max(0, d - .12)), b = pointAlong(path, Math.min(length, d + .18));
  const tangent = distance(a, b) > .001 ? Math.atan2(b.x - a.x, b.z - a.z) : approach.yaws[seat];
  const angle = (a: number, b: number, u: number) => a + Math.atan2(Math.sin(b - a), Math.cos(b - a)) * u;
  const yaw = angle(angle(approach.yaws[seat], tangent, smooth(time / .3)), approach.facing[seat], smooth((time - walking) / .35));
  const speed = time < 0 || u >= 1 ? 0 : length / walking * Math.min(u / ramp, (1 - u) / ramp, 1) / (1 - ramp);
  return { pos, yaw, speed };
}

export function approachGoals(anchor: Pick<Together, 'kind' | 'x' | 'z' | 'yaw' | 'seating'>) {
  const f = { x: Math.sin(anchor.yaw), z: Math.cos(anchor.yaw) }, l = { x: Math.cos(anchor.yaw), z: -Math.sin(anchor.yaw) };
  return ([0, 1] as const).map(i => {
    const sign = i === 0 ? -1 : 1, kind = anchor.kind;
    if (kind === 'sentados' && anchor.seating) { const spot = anchor.seating.spots[i]; return { ...standingSpot(spot), yaw: spot.yaw }; }
    if (kind === 'cama') return { x: anchor.x + l.x * sign * (BED.width / 2 + .3) + f.x * .3, z: anchor.z + l.z * sign * (BED.width / 2 + .3) + f.z * .3, yaw: anchor.yaw + sign * Math.PI / 2 };
    if (kind === 'regazo' || kind === 'fogata') { const ahead = kind === 'fogata' ? .45 : .75; return { x: anchor.x + f.x * ahead + l.x * -sign * .42, z: anchor.z + f.z * ahead + l.z * -sign * .42, yaw: anchor.yaw }; }
    if (kind === 'picnic') return { x: anchor.x + l.x * -sign * .65, z: anchor.z + l.z * -sign * .65, yaw: anchor.yaw };
    return { x: anchor.x + f.x * sign * .4, z: anchor.z + f.z * sign * .4, yaw: anchor.yaw + i * Math.PI };
  });
}
export function prepareApproach(anchor: Pick<Together, 'kind' | 'x' | 'z' | 'yaw' | 'seating'>, bodies: readonly { pos: Vec2; yaw: number; seat?: number | null }[], world: World): Approach | null {
  const goals = approachGoals(anchor), paths = goals.map((goal, i) => {
    const body = bodies[i], seat = body.seat == null ? null : world.seats?.[body.seat];
    const route = approachPath(seat ? standingSpot(seat) : body.pos, goal, world);
    if (route && seat) route.unshift({ ...body.pos });
    return route;
  });
  if (paths.some(path => !path)) return null;
  return { paths: paths as Approach['paths'], yaws: bodies.map(b => b.yaw ?? 0) as [number, number], facing: goals.map(goal => goal.yaw) as [number, number], duration: Math.max(.65, ...paths.map(path => pathLength(path!) / 1.25 + .55)) };
}
