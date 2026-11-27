import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, Points, PointsMaterial } from 'three';
import type { KeepStore } from '../keep/store';
import type { Connection } from '../net/Connection';
import { dayClock } from '../world/dayClock';
import { radialGlow } from '../world/radialGlow';
import { lanternHands } from './together';

/**
 * Los farolitos de deseos (JU-65, la sorpresa de Claude): los que sostienen en las manos, los que suben al soltarlos,
 * y todos los que ya soltaron alguna vez, que quedan en el cielo como lucecitas tibias (más de noche). Lo que queda
 * guarda cada uno: 'farolito' { texto (secreto), por, x, z, at (cuándo, hora del teléfono), sesion }.
 */
const MAX_SKY = 400;
// Sube despacio al principio (para verlo irse) y se va alejando.
const RISE_S = 45;
const GLOW = radialGlow(64, [
  [0, 1],
  [0.25, 0.75],
  [1, 0],
]);

// Lo de cada farolito sale de su clave: hacia dónde se va y a qué altura queda (igual en los dos teléfonos).
function seeded(key: string) {
  let h = 2166136261;
  for (let i = 0; i < key.length; i++) h = Math.imul(h ^ key.charCodeAt(i), 16777619);
  const next = () => {
    h = Math.imul(h ^ (h >>> 15), 2246822507);
    h = Math.imul(h ^ (h >>> 13), 3266489909);
    return ((h ^= h >>> 16) >>> 0) / 4294967296;
  };
  return { angle: next() * Math.PI * 2, height: 28 + next() * 30, drift: 3 + next() * 6, phase: next() * 10 };
}
const easeInOut = (t: number) => t * t * (3 - 2 * t);

export function Lanterns({ keep, net }: { keep: KeepStore; net: Connection | null }) {
  const parts = useMemo(() => {
    const group = new Group();
    // Sin niebla: de noche tienen que brillar aunque estén lejos.
    const paper = new MeshBasicMaterial({ color: '#ffd08a', fog: false });
    const lantern = () => {
      const mesh = new Mesh(new CylinderGeometry(0.1, 0.13, 0.24, 8), paper);
      group.add(mesh);
      return mesh;
    };
    const held = [lantern(), lantern()];
    const rising = [0, 1, 2, 3].map(() => lantern());
    const positions = new Float32Array(MAX_SKY * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = new PointsMaterial({ map: GLOW, color: '#ffc27a', size: 3.4, sizeAttenuation: true, transparent: true, depthWrite: false, blending: AdditiveBlending, fog: false });
    const sky = new Points(geometry, material);
    sky.frustumCulled = false;
    group.add(sky);
    return { group, held, rising, sky, positions };
  }, []);
  useEffect(
    () => () =>
      parts.group.traverse((o) => {
        (o as Mesh).geometry?.dispose();
      }),
    [parts],
  );

  useFrame(({ clock }) => {
    const together = net?.together?.kind === 'farolitos' ? net.together : null;
    const all = Object.entries(keep.all('farolito'));
    // Quién ya soltó el suyo en esta vez.
    lanternHands.released = [0, 1].map((seat) => !!together && all.some(([, thing]) => thing.fields.sesion === together.startedAt && thing.fields.por === seat)) as [boolean, boolean];
    parts.held.forEach((mesh, i) => {
      mesh.visible = lanternHands.active && !!together && !lanternHands.released[i];
      if (mesh.visible) mesh.position.copy(lanternHands.at[i]);
    });
    // De noche se ven bien; de día, apenas.
    const { weights, rain } = dayClock();
    (parts.sky.material as PointsMaterial).opacity = (0.18 + 0.82 * (weights.noche + weights.tarde * 0.4)) * (1 - rain * 0.7);
    const now = Date.now();
    let count = 0;
    let risingUsed = 0;
    for (const [key, thing] of all) {
      if (count >= MAX_SKY) break;
      const { angle, height, drift, phase } = seeded(key);
      const x0 = Number(thing.fields.x) || 0;
      const z0 = Number(thing.fields.z) || 0;
      const age = Math.max(0, (now - (Number(thing.fields.at) || 0)) / 1000);
      const k = easeInOut(Math.min(age / RISE_S, 1));
      const bob = Math.sin(clock.elapsedTime * 0.4 + phase) * 0.4;
      const x = x0 + Math.cos(angle) * drift * k;
      const z = z0 + Math.sin(angle) * drift * k;
      const y = 1.5 + (height - 1.5) * k + bob * k;
      parts.positions.set([x, y, z], count * 3);
      count++;
      // Los que todavía suben: además, el farolito de papel.
      if (age < RISE_S && risingUsed < parts.rising.length) {
        const mesh = parts.rising[risingUsed++];
        mesh.visible = true;
        mesh.position.set(x, y, z);
        mesh.scale.setScalar(1 + k * 2);
      }
    }
    for (let i = risingUsed; i < parts.rising.length; i++) parts.rising[i].visible = false;
    parts.sky.geometry.setDrawRange(0, count);
    parts.sky.geometry.attributes.position.needsUpdate = true;
  });
  return <primitive object={parts.group} />;
}
