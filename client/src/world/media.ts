import type { MediaRef, WorldDoc } from '@shared/world/types.ts';

// Archivos que algún evento usa: sus ids aparecen como valor de algún parámetro.
export function referencedMedia(world: WorldDoc): MediaRef[] {
  const used = new Set<string>();
  for (const zone of world.zones) {
    for (const action of zone.actions) {
      for (const value of Object.values(action.params)) if (typeof value === 'string') used.add(value);
    }
  }
  return world.media.filter((m) => used.has(m.id));
}
