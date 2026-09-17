import { useEffect, useMemo } from 'react';
import { BufferGeometry, Float32BufferAttribute, MeshBasicMaterial } from 'three';
import { PALETTE } from '../scene/palette';
import { buildCityChunks } from './cityMesh';
import { createCityPlan } from './cityPlan';

export function City() {
  const geometries = useMemo(() => {
    const start = performance.now();
    const { plan, origin, plazaRadius } = createCityPlan();
    const planned = performance.now();
    const { chunks, stats } = buildCityChunks(plan, origin);
    console.info(
      `[city] plano ${(planned - start).toFixed(0)} ms · mallas ${(performance.now() - planned).toFixed(0)} ms · ` +
        `${stats.buildings} edificios (por banda ${stats.buildingsPerBand.join('/')}) · ${stats.voxelCells} celdas · ` +
        `${stats.triangles} triángulos en ${stats.chunks} trozos · plaza de ${plazaRadius} m de radio`,
    );
    return chunks.map((chunk) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute(chunk.positions, 3));
      geometry.setAttribute('normal', new Float32BufferAttribute(chunk.normals, 3));
      geometry.setAttribute('color', new Float32BufferAttribute(chunk.colors, 3));
      geometry.computeBoundingSphere();
      return geometry;
    });
  }, []);

  const material = useMemo(() => new MeshBasicMaterial({ color: PALETTE.buildings, vertexColors: true }), []);

  useEffect(
    () => () => {
      geometries.forEach((g) => g.dispose());
      material.dispose();
    },
    [geometries, material],
  );

  return (
    <group>
      {geometries.map((geometry, i) => (
        <mesh key={i} geometry={geometry} material={material} />
      ))}
    </group>
  );
}
