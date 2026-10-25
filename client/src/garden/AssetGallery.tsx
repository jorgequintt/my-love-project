import { useEffect, useMemo, type CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial } from 'three';
import { ASSET_TYPES, CATALOG, VARIANTS } from '@shared/world/catalog.ts';
import { DEFAULT_ATMOSPHERE } from '@shared/world/world.ts';
import { SkyAndLights, CANVAS_COLOR } from '../experience/BaseScene';
import { COLORS, PALETTE } from '../ui/theme';
import { LiveAtmosphere } from '../world/atmosphere';
import { assetGeometry, BUILDERS } from '../world/builders';

// Galería de desarrollo (?assets): todo el repertorio, con sus tres variantes, para revisarlo de cerca.
// ?assets=tree-round abre de cerca un solo tipo, con sus variantes de frente.
const COLUMNS = 4;
const SPACING = 7.5;
const FOCUS = new URLSearchParams(location.search).get('assets');

function cellOf(index: number) {
  return { x: ((index % COLUMNS) - (COLUMNS - 1) / 2) * SPACING, z: -Math.floor(index / COLUMNS) * SPACING };
}

const focusIndex = ASSET_TYPES.indexOf(FOCUS as (typeof ASSET_TYPES)[number]);
const focusCell = focusIndex >= 0 ? cellOf(focusIndex) : null;
const CAMERA: [number, number, number] = focusCell ? [focusCell.x, 4, focusCell.z + 13] : [0, 24, 34];
const TARGET: [number, number, number] = focusCell ? [focusCell.x, 3.4, focusCell.z] : [0, 1, -20];

export function AssetGallery() {
  const { group, labels } = useMemo(buildGallery, []);
  const atmosphere = useMemo(() => new LiveAtmosphere({ ...DEFAULT_ATMOSPHERE, fogNear: 70, fogFar: 220 }), []);
  useEffect(
    () => () =>
      group.traverse((object) => {
        // Las geometrías de los assets se comparten con la escena; solo se liberan las de las luces.
        if (object instanceof Mesh && object.userData.own) object.geometry.dispose();
      }),
    [group],
  );

  return (
    <>
      <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 42, position: CAMERA }}>
        <SkyAndLights atmosphere={atmosphere} />
        <mesh rotation-x={-Math.PI / 2}>
          <circleGeometry args={[140, 48]} />
          <meshLambertMaterial color="#364040" />
        </mesh>
        <primitive object={group} />
        {labels.map(({ label, x, z }) => (
          <Html key={label} position={[x, 0.1, z + 2.9]} center style={labelStyle}>
            {label}
          </Html>
        ))}
        <OrbitControls target={TARGET} maxPolarAngle={Math.PI / 2 - 0.05} maxDistance={160} />
      </Canvas>
      <p style={hint}>Arrastra para girar · rueda para acercar</p>
    </>
  );
}

function buildGallery() {
  const solid = new MeshLambertMaterial({ vertexColors: true });
  const thin = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const glow = new MeshBasicMaterial({ color: PALETTE.candle });
  const group = new Group();
  const labels: { label: string; x: number; z: number }[] = [];

  ASSET_TYPES.forEach((type, index) => {
    const { x: cx, z: cz } = cellOf(index);
    for (let variant = 0; variant < VARIANTS; variant++) {
      const mesh = new Mesh(assetGeometry(type, variant), BUILDERS[type].thin ? thin : solid);
      mesh.position.set(cx + (variant - 1) * 2, 0, cz);
      group.add(mesh);
      const glowPart = BUILDERS[type].glow;
      if (glowPart) {
        const light = new Mesh(glowPart(), glow);
        light.userData.own = true;
        light.position.copy(mesh.position);
        group.add(light);
      }
    }
    labels.push({ label: CATALOG[type].label, x: cx, z: cz });
  });
  return { group, labels };
}

const labelStyle: CSSProperties = {
  font: '600 12px system-ui, sans-serif',
  color: COLORS.text,
  background: COLORS.overlay,
  padding: '3px 8px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

const hint: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(16px, env(safe-area-inset-bottom))',
  margin: 0,
  textAlign: 'center',
  font: '13px system-ui, sans-serif',
  color: COLORS.text,
  pointerEvents: 'none',
};
