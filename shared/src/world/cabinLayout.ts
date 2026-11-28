import { inCottageGarden } from './cottageGarden.ts';
import { cabinPaths } from './cabinPaths.ts';
import type { WorldDoc, Item, AssetType } from './types.ts';
import { BED_AT, COTTAGE, FIRE_AT, FIRE_BENCH, MAILBOX_AT, cottageRoom, roomLocal, toWorld } from './cottage.ts';

/** Resolve the old stock cabin layout on load, identically online and from the offline cache.
 * Custom bed placements are preserved; no saved world or player history is rewritten. */
export function cabinLayout(doc: WorldDoc): WorldDoc {
  const houses = doc.objects.cottage ?? [];
  if (!houses.length) return doc;
  const objects = { ...doc.objects };
  const moveStock = (items: Item[] | undefined, oldX: number, oldZ: number, target: { x: number; z: number }) => items?.map(item => {
    const house = houses.find(h => {
      const at = toWorld(h, oldX, oldZ);
      return Math.hypot(at.x - item.x, at.z - item.z) < 0.2 * h.s;
    });
    return house ? { ...item, ...toWorld(house, target.x, target.z) } : item;
  });
  objects.bed = moveStock(objects.bed, 3.35, -2.59, BED_AT);
  objects.mailbox = moveStock(objects.mailbox, 4.2, 7.6, MAILBOX_AT);
  // The enlarged footprint must not contain trees or vegetation from the old clearing.
  for (const type of ['tree-round', 'tree-pine', 'tree-blossom', 'willow', 'cypress', 'bush', 'bush-flowering', 'rosebush', 'fern', 'grass', 'lavender', 'rock'] as AssetType[]) {
    if (!objects[type]) continue;
    objects[type] = objects[type]!.filter(item => !houses.some(h => {
      const { lx, lz } = roomLocal(cottageRoom(h), item.x, item.z);
      const x = lx / h.s, z = lz / h.s;
      return (Math.abs(x) < COTTAGE.width / 2 + 0.65 && z > -COTTAGE.depth / 2 - 0.65 && z < COTTAGE.depth / 2 + COTTAGE.porch + 1.6)
        || inCottageGarden(h, item)
        || (x > COTTAGE.width / 2 + .65 && x < COTTAGE.width / 2 + 1.8 && z > -COTTAGE.depth / 2 - 1.8 && z < COTTAGE.depth / 2 + COTTAGE.porch + 1.5)
        || (Math.abs(x) < COTTAGE.width / 2 + 1.8 && z < -COTTAGE.depth / 2 && z > -COTTAGE.depth / 2 - 2.5)
        || Math.hypot(x - FIRE_AT.x, z - FIRE_AT.z) < 2.5 || Math.hypot(x - FIRE_BENCH.x, z - FIRE_BENCH.z) < 2.4;
    }));
  }
  return { ...doc, objects, paths: cabinPaths(doc.paths, houses) };
}
