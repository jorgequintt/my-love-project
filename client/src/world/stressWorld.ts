import type { WorldDoc } from '@shared/world/types.ts';

/**
 * Solo para medir el culling (SC-101): el mismo jardín copiado en una cuadrícula de 2×2 (cuatro veces más grande),
 * con `?estres` en la dirección (en desarrollo). Las zonas quedan solo en el original.
 */
export function stressWorld(doc: WorldDoc, spacing = 90): WorldDoc {
  const offsets = [
    [0, 0],
    [spacing, 0],
    [0, spacing],
    [spacing, spacing],
  ];
  const objects: WorldDoc['objects'] = {};
  for (const [type, items] of Object.entries(doc.objects)) {
    objects[type as keyof WorldDoc['objects']] = offsets.flatMap(([dx, dz], copy) => (items ?? []).map((item) => ({ ...item, id: `${item.id}~${copy}`, x: item.x + dx, z: item.z + dz })));
  }
  return {
    ...doc,
    objects,
    paths: offsets.flatMap(([dx, dz], copy) => doc.paths.map((path) => ({ ...path, id: `${path.id}~${copy}`, points: path.points.map((p) => ({ x: p.x + dx, z: p.z + dz })) }))),
    ponds: offsets.flatMap(([dx, dz], copy) => doc.ponds.map((pond) => ({ ...pond, id: `${pond.id}~${copy}`, x: pond.x + dx, z: pond.z + dz }))),
  };
}
