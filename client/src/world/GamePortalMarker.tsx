import { useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, CanvasTexture, type Mesh, MeshBasicMaterial } from 'three';
import { PORTAL } from '@shared/portal.ts';
import { PALETTE } from '../ui/theme';

// Igual que el halo de los farolitos: un degradado radial, pero pensado para un disco grande en el suelo.
function ringTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 128;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(64, 64, 0, 64, 64, 64);
  gradient.addColorStop(0, 'rgba(255,255,255,0.05)');
  gradient.addColorStop(0.75, 'rgba(255,255,255,0.55)');
  gradient.addColorStop(0.92, 'rgba(255,255,255,0.9)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 128, 128);
  return new CanvasTexture(canvas);
}

let texture: CanvasTexture | null = null;

/**
 * Un halo suave en el suelo que marca dónde está el portal de los minijuegos. Pulsa despacio para
 * llamar la atención sin ser invasivo. Sin luz real: el mismo material sin iluminar que farolitos y velas.
 */
export function GamePortalMarker() {
  return <PortalHalo x={PORTAL.x} z={PORTAL.z} radius={PORTAL.radius} />;
}

function PortalHalo({ x, z, radius }: { x: number; z: number; radius: number }) {
  const mesh = useRef<Mesh>(null);
  const material = useMemo(
    () =>
      new MeshBasicMaterial({
        map: (texture ??= ringTexture()),
        color: PALETTE.candle,
        transparent: true,
        opacity: 0.6,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
    [],
  );

  useFrame(({ clock }) => {
    const pulse = 0.85 + 0.15 * Math.sin(clock.elapsedTime * 1.4);
    mesh.current?.scale.setScalar(pulse);
    material.opacity = 0.45 + 0.25 * pulse;
  });

  return (
    <mesh ref={mesh} position={[x, 0.03, z]} rotation={[-Math.PI / 2, 0, 0]} material={material}>
      <circleGeometry args={[radius, 48]} />
    </mesh>
  );
}
