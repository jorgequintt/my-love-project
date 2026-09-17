import { useEffect, useMemo, type CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import { Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, DoubleSide, type BufferGeometry } from 'three';
import { createRandom } from '@shared/random.ts';
import { SkyAndLights } from '../experience/BaseScene';
import { COLORS, PALETTE } from '../ui/theme';
import { bench, blossomTree, bush, flower, grassTuft, lanternLight, lanternPost, lilyPad, pineTree, reeds, rock, roundTree } from './assets';

// Galería de desarrollo (?assets): cada asset del jardín en fila, con sus variantes, para revisarlos de cerca.
type Entry = { label: string; build: () => BufferGeometry[]; thin?: boolean; glow?: () => BufferGeometry };

export function AssetGallery() {
  const { group, labels } = useMemo(buildGallery, []);
  useEffect(
    () => () =>
      group.traverse((object) => {
        (object as Mesh).geometry?.dispose();
      }),
    [group],
  );

  return (
    <>
      <Canvas dpr={[1, 2]} camera={{ fov: 40, position: [0, 15, 26] }}>
        <SkyAndLights fogNear={40} fogFar={120} />
        <mesh rotation-x={-Math.PI / 2}>
          <circleGeometry args={[70, 48]} />
          <meshLambertMaterial color="#364040" />
        </mesh>
        <primitive object={group} />
        {labels.map(({ label, x, z }) => (
          <Html key={label} position={[x, 0, z + 1.6]} center style={labelStyle}>
            {label}
          </Html>
        ))}
        <OrbitControls target={[0, 1, -13]} maxPolarAngle={Math.PI / 2 - 0.05} />
      </Canvas>
      <p style={hint}>Arrastra para girar · pellizca o rueda para acercar</p>
    </>
  );
}

function buildGallery() {
  const random = createRandom('galeria');
  const three = (make: (r: typeof random) => BufferGeometry) => () => [make(random), make(random), make(random)];
  const entries: Entry[] = [
    { label: 'Árbol', build: three(roundTree) },
    { label: 'Pino', build: three(pineTree) },
    { label: 'Árbol en flor', build: three(blossomTree) },
    { label: 'Arbusto', build: three((r) => bush(r, false)) },
    { label: 'Arbusto con flores', build: three((r) => bush(r, true)) },
    { label: 'Rocas', build: three(rock) },
    { label: 'Pasto', build: three(grassTuft), thin: true },
    { label: 'Juncos', build: three(reeds), thin: true },
    { label: 'Flores', build: () => (['rose', 'candle', 'pink', 'lavender', 'wine'] as const).map((c) => flower(random, c)), thin: true },
    { label: 'Nenúfares', build: () => [lilyPad(random, false), lilyPad(random, true)], thin: true },
    { label: 'Banco', build: () => [bench(random)] },
    { label: 'Farolito', build: () => [lanternPost(random)], glow: lanternLight },
  ];

  const solid = new MeshLambertMaterial({ vertexColors: true });
  const thin = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  const glow = new MeshBasicMaterial({ color: PALETTE.candle });
  const group = new Group();
  const labels: { label: string; x: number; z: number }[] = [];
  const columns = 3;
  entries.forEach((entry, index) => {
    const column = index % columns;
    const row = Math.floor(index / columns);
    const cx = (column - (columns - 1) / 2) * 9;
    const cz = -row * 9;
    const geometries = entry.build();
    const small = !['Árbol', 'Pino', 'Árbol en flor'].includes(entry.label);
    const spacing = small ? 1.1 : 2.6;
    geometries.forEach((geometry, i) => {
      const mesh = new Mesh(geometry, entry.thin ? thin : solid);
      mesh.position.set(cx + (i - (geometries.length - 1) / 2) * spacing * (geometries.length > 3 ? 0.55 : 1), 0, cz);
      if (small) mesh.scale.setScalar(entry.label === 'Banco' || entry.label === 'Farolito' ? 1 : 2);
      group.add(mesh);
      if (entry.glow) {
        const light = new Mesh(entry.glow(), glow);
        light.position.copy(mesh.position);
        group.add(light);
      }
    });
    labels.push({ label: entry.label, x: cx, z: cz });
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
