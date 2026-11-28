import { COTTAGE, cottageRoom, roomLocal, toWorld } from './cottage.ts';
import type { Item, Path } from './types.ts';

export const CABIN_FRONT = COTTAGE.depth / 2 + COTTAGE.porch;
export const CABIN_LANDING = { x: 0, z: CABIN_FRONT + .9 };
const JUNCTION = { x: 0, z: CABIN_FRONT + 3.4 };

/** Adjust only the stock approach trails; preserve the expansion, custom paths and saved document. */
export function cabinPaths(paths: Path[], houses: Item[]): Path[] {
  return paths.map(path => {
    if (!['casita-claro', 'casita-feria'].includes(path.id) || path.points.length < 2) return path;
    for (const house of houses) for (const end of [0, path.points.length - 1]) {
      const point = path.points[end], local = roomLocal(cottageRoom(house), point.x, point.z);
      const target = path.id === 'casita-claro' ? CABIN_LANDING : JUNCTION;
      const at = toWorld(house, target.x, target.z);
      if (Math.hypot(point.x - at.x, point.z - at.z) < .001) return path;
      if (Math.abs(local.lx / house.s) > COTTAGE.width / 2 + .5 || local.lz / house.s < 0 || local.lz / house.s > CABIN_FRONT + .5) continue;
      const points = end === 0 ? path.points.slice(1) : path.points.slice(0, -1).reverse();
      if (path.id === 'casita-claro') points.unshift(toWorld(house, JUNCTION.x, JUNCTION.z));
      points.unshift(at);
      if (end !== 0) points.reverse();
      return { ...path, points, ...(end === 0 ? { taperStart: false } : { taperEnd: false }) };
    }
    return path;
  });
}
