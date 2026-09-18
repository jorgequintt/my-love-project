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
const COLUMNS = 4;
const SPACING = 7.5;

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
      <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 42, position: [0, 24, 34] }}>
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
        <OrbitControls target={[0, 1, -20]} maxPolarAngle={Math.PI / 2 - 0.05} maxDistance={160} />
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
    const column = index % COLUMNS;
    const row = Math.floor(index / COLUMNS);
    const cx = (column - (COLUMNS - 1) / 2) * SPACING;
    const cz = -row * SPACING;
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
