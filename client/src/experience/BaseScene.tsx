import { useMemo } from 'react';
import { PolarGridHelper } from 'three';
import { BASE_MAP } from '@shared/maps.ts';

const SKY = '#1c2b3d';
const GROUND = '#2b3a4c';

// Mapa básico: una explanada circular bajo un cielo de noche azul. La rejilla deja ver el avance al caminar.
export function BaseScene() {
  const grid = useMemo(() => new PolarGridHelper(BASE_MAP.radius, 16, 8, 96, '#50657b', '#3d5064'), []);

  return (
    <>
      <color attach="background" args={[SKY]} />
      <fog attach="fog" args={[SKY, 25, 110]} />
      <hemisphereLight args={['#9fb8d6', '#1b2430', 1.4]} />
      <directionalLight position={[6, 10, 4]} intensity={1.6} color="#f1e3c8" />
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[BASE_MAP.radius + 60, 96]} />
        <meshLambertMaterial color={GROUND} />
      </mesh>
      <primitive object={grid} position-y={0.01} />
    </>
  );
}
