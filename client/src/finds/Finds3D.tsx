import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { InstancedMesh, Matrix4, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import type { KeepStore } from '../keep/store';
import { giftGeometry } from '../house/furniture';
import { availableFinds, type Find, type Spot } from './finds';

/** Los regalitos del día en sus rincones (SC-65): una cajita con moño que flota y gira despacio. Un solo dibujo. */
const MAX = 40;
const material = new MeshLambertMaterial({ vertexColors: true, emissive: '#3a1a2a' });

export function Finds3D({ keep, spots }: { keep: KeepStore; spots: Spot[] }) {
  const version = useSyncExternalStore(keep.subscribe, keep.getVersion);
  // A medianoche cambia el día: se vuelve a calcular cada minuto.
  const [minute, setMinute] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setMinute((m) => m + 1), 60_000);
    return () => window.clearInterval(timer);
  }, []);
  const finds = useMemo<Find[]>(() => availableFinds(spots, keep), [spots, keep, version, minute]);
  const mesh = useMemo(() => {
    const instanced = new InstancedMesh(giftGeometry(), material, MAX);
    instanced.frustumCulled = false;
    return instanced;
  }, []);
  useEffect(() => () => mesh.dispose(), [mesh]);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const shown = Math.min(finds.length, MAX);
    for (let i = 0; i < shown; i++) {
      const { spot } = finds[i];
      const seed = (spot.x * 3.1 + spot.z * 1.7) % 6.28;
      matrix.compose(position.set(spot.x, 0.15 + Math.sin(t * 1.8 + seed) * 0.08, spot.z), rotation.setFromAxisAngle(UP, t * 0.7 + seed), scale);
      mesh.setMatrixAt(i, matrix);
    }
    mesh.count = shown;
    mesh.instanceMatrix.needsUpdate = true;
  });

  return <primitive object={mesh} />;
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3(1, 1, 1);
const UP = new Vector3(0, 1, 0);
