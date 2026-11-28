import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferAttribute, BufferGeometry, LineBasicMaterial, LineSegments } from 'three';
import { roomLocal, type Room } from '@shared/world/cottage.ts';
import { dayClock } from './dayClock';

/**
 * La lluvia (JU-41): gotas finas cayendo solo cerca de la cámara (una caja que la sigue, para que el teléfono no sufra),
 * más o menos según cuánto llueva. Bajo techo (la cabaña) no llueve.
 */
// Más intensa (Jorge, 27 nov: «que la lluvia tuviese más intensidad»).
const DROPS = 1100;
const BOX = { half: 10, top: 9 };
const SPEED = 15;
const LENGTH = 0.62;
// La cabaña tapa la lluvia: un poco más grande que el cuarto (el porche y los aleros).
const ROOF_MARGIN = { side: 0.8, front: 3.2, back: 0.8 };

export function Rain({ rooms }: { rooms: readonly Room[] }) {
  const { lines, positions, drops } = useMemo(() => {
    const positions = new Float32Array(DROPS * 6);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = new LineBasicMaterial({ color: '#cfd8ea', transparent: true, opacity: 0, depthWrite: false });
    const lines = new LineSegments(geometry, material);
    lines.frustumCulled = false;
    // Cada gota: dónde está respecto de la cámara (x, z) y a qué altura.
    const drops = Array.from({ length: DROPS }, () => ({ x: (Math.random() * 2 - 1) * BOX.half, z: (Math.random() * 2 - 1) * BOX.half, y: Math.random() * BOX.top }));
    return { lines, positions, drops };
  }, []);
  useEffect(
    () => () => {
      lines.geometry.dispose();
      (lines.material as LineBasicMaterial).dispose();
    },
    [lines],
  );

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const { rain } = dayClock();
    const material = lines.material as LineBasicMaterial;
    material.opacity = 0.7 * rain;
    lines.visible = rain > 0.01;
    if (!lines.visible) return;
    // Cuántas gotas según cuánto llueve (las demás quedan escondidas).
    const count = Math.round(DROPS * rain);
    const cx = camera.position.x;
    const cz = camera.position.z;
    for (let i = 0; i < DROPS; i++) {
      const drop = drops[i];
      drop.y -= SPEED * dt;
      if (drop.y < 0) {
        drop.y += BOX.top;
        drop.x = (Math.random() * 2 - 1) * BOX.half;
        drop.z = (Math.random() * 2 - 1) * BOX.half;
      }
      const x = cx + drop.x;
      const z = cz + drop.z;
      const hidden = i >= count || rooms.some((room) => underRoof(room, x, z));
      const o = i * 6;
      const y = hidden ? -50 : drop.y;
      positions[o] = x;
      positions[o + 1] = y;
      positions[o + 2] = z;
      // Un poquito inclinada, como si hubiera brisa.
      positions[o + 3] = x + 0.1;
      positions[o + 4] = y + LENGTH;
      positions[o + 5] = z;
    }
    lines.geometry.attributes.position.needsUpdate = true;
  });

  return <primitive object={lines} />;
}

function underRoof(room: Room, x: number, z: number) {
  const { lx, lz } = roomLocal(room, x, z);
  return Math.abs(lx) < room.halfWidth + ROOF_MARGIN.side && lz > -room.halfDepth - ROOF_MARGIN.back && lz < room.halfDepth + ROOF_MARGIN.front;
}
