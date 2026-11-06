import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, DoubleSide, Group, Mesh, MeshBasicMaterial, RingGeometry } from 'three';
import { coupleView } from '../couple/Couple';
import type { SoundBank } from '../events/director';
import { PALETTE } from '../ui/theme';
import { onCall } from './calls';

/**
 * Llamar (SV-25): el silbido (el del otro, más bajito cuanto más lejos) y un aro que se abre desde quien llamó.
 * *borrador*: falta el aviso en el borde de la pantalla y el pajarito que se posa en la cabeza.
 */
const RING_SECONDS = 1.4;
const RING_RADIUS = 6;
// Desde esta distancia (m) el silbido del otro se oye al mínimo.
const FAR = 50;

export function CallEffects({ sounds, own }: { sounds: SoundBank; own: 0 | 1 | null }) {
  const group = useMemo(() => new Group(), []);
  const rings = useMemo(() => [] as { mesh: Mesh; age: number }[], []);

  useEffect(
    () =>
      onCall((seat) => {
        const listener = own ?? seat;
        const distance = Math.hypot(coupleView.x[seat] - coupleView.x[listener], coupleView.z[seat] - coupleView.z[listener]);
        sounds.whistle(seat === listener ? 1 : Math.max(0.25, 1 - distance / FAR));
        for (const delay of [0, 0.25]) {
          const material = new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, blending: AdditiveBlending, depthWrite: false, side: DoubleSide });
          const mesh = new Mesh(new RingGeometry(0.92, 1, 48).rotateX(-Math.PI / 2), material);
          mesh.position.set(coupleView.x[seat], 0.05, coupleView.z[seat]);
          mesh.scale.setScalar(0.01);
          group.add(mesh);
          rings.push({ mesh, age: -delay });
        }
      }),
    [sounds, own, group, rings],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    for (let i = rings.length - 1; i >= 0; i--) {
      const ring = rings[i];
      ring.age += dt;
      const t = Math.max(0, ring.age) / RING_SECONDS;
      ring.mesh.scale.setScalar(Math.max(0.01, RING_RADIUS * (1 - (1 - t) * (1 - t))));
      (ring.mesh.material as MeshBasicMaterial).opacity = ring.age < 0 ? 0 : 0.7 * (1 - t);
      if (t >= 1) {
        group.remove(ring.mesh);
        ring.mesh.geometry.dispose();
        (ring.mesh.material as MeshBasicMaterial).dispose();
        rings.splice(i, 1);
      }
    }
  });

  return <primitive object={group} />;
}
