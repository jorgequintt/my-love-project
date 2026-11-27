import type { WorldDoc, Item, AssetType } from './types.ts';
import { BED_AT, COTTAGE, MAILBOX_AT, cottageRoom, roomLocal, toWorld } from './cottage.ts';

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
      return Math.abs(lx / h.s) < COTTAGE.width / 2 + 0.65 && lz / h.s > -COTTAGE.depth / 2 - 0.65 && lz / h.s < COTTAGE.depth / 2 + COTTAGE.porch + 0.5;
    }));
  }
  return { ...doc, objects };
}
