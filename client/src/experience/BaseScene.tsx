import { useMemo } from 'react';
import { PolarGridHelper } from 'three';
import { BASE_MAP } from '@shared/maps.ts';
import { PALETTE } from '../ui/theme';

// Grilla apenas más clara que el suelo, con un tinte de vino; luz cálida de vela.
const GRID_MAJOR = '#5e3a40';
const GRID_MINOR = '#462c31';

// Mapa básico: una explanada circular bajo un cielo de noche color vino. La rejilla deja ver el avance al caminar.
export function BaseScene() {
  const grid = useMemo(() => new PolarGridHelper(BASE_MAP.radius, 16, 8, 96, GRID_MAJOR, GRID_MINOR), []);

  return (
    <>
      <color attach="background" args={[PALETTE.sky]} />
      <fog attach="fog" args={[PALETTE.sky, 25, 110]} />
      <hemisphereLight args={['#f0cdb4', PALETTE.ground, 1.4]} />
      <directionalLight position={[6, 10, 4]} intensity={1.6} color="#f6d6aa" />
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[BASE_MAP.radius + 60, 96]} />
        <meshLambertMaterial color={PALETTE.ground} />
      </mesh>
      <primitive object={grid} position-y={0.01} />
    </>
  );
}
