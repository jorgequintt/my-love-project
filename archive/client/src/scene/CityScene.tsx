import { City } from '../city/City';
import { FOG_DENSITY, PALETTE } from './palette';
import { Rain } from './Rain';
import { Water } from './Water';

export function CityScene() {
  return (
    <>
      <color attach="background" args={[PALETTE.sky]} />
      <fogExp2 attach="fog" args={[PALETTE.sky, FOG_DENSITY]} />
      <hemisphereLight args={[PALETTE.pale, PALETTE.shadow, 1.2]} />
      <directionalLight position={[-3, 6, 4]} intensity={1.1} color={PALETTE.moonlight} />
      <City />
      <Water />
      <Rain />
    </>
  );
}
