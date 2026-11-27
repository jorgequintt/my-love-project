import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, ConeGeometry, Group, Mesh, MeshBasicMaterial, Points, PointsMaterial, Sprite, SpriteMaterial } from 'three';
import { COTTAGE, FIRE_AT, HEARTH } from '@shared/world/cottage.ts';
import { radialGlow } from '../world/radialGlow';

/**
 * Los fuegos de la cabaña, vivos (Jorge, 27 nov: «La fogata es completamente estática. Por favor, dale vida»): las
 * llamas tiemblan, se estiran y se mecen cada una a su ritmo; suben chispitas; un resplandor late alrededor; y de la
 * fogata sale un hilo de humo. En el espacio de la casa (lo pone Cabin.tsx dentro de su grupo).
 */
const GLOW = radialGlow(64, [
  [0, 1],
  [0.3, 0.55],
  [1, 0],
]);
type Flame = { mesh: Mesh; base: number; phase: number; speed: number };
type Fire = { flames: Flame[]; sparks: Points; spark: { x: number; y: number; z: number; vy: number; life: number; age: number }[]; halo: Sprite; smoke: { sprite: Sprite; age: number; life: number }[]; x: number; z: number; size: number };

const outer = new MeshBasicMaterial({ color: '#ff8a3c', transparent: true, opacity: 0.85, depthWrite: false });
const inner = new MeshBasicMaterial({ color: '#ffe08a', transparent: true, opacity: 0.95, depthWrite: false });

function makeFire(group: Group, x: number, z: number, size: number, smoke: boolean): Fire {
  const flames: Flame[] = [];
  const layout: [number, number, number, boolean][] = [
    [0, 0, 0.75, false],
    [0.12, 0.08, 0.5, false],
    [-0.12, 0.06, 0.55, false],
    [0.03, -0.12, 0.45, false],
    [0, 0.02, 0.42, true],
    [0.06, -0.04, 0.3, true],
  ];
  for (const [dx, dz, h, core] of layout) {
    const geometry = new ConeGeometry(core ? 0.08 : 0.13, 1, 6).translate(0, 0.5, 0);
    const mesh = new Mesh(geometry, core ? inner : outer);
    mesh.position.set(x + dx * size, 0.14, z + dz * size);
    mesh.renderOrder = 3;
    group.add(mesh);
    flames.push({ mesh, base: h * size, phase: Math.random() * 10, speed: 7 + Math.random() * 5 });
  }
  const count = 22;
  const positions = new Float32Array(count * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const sparks = new Points(geometry, new PointsMaterial({ map: GLOW, color: '#ffb347', size: 0.09, transparent: true, depthWrite: false, blending: AdditiveBlending }));
  sparks.frustumCulled = false;
  group.add(sparks);
  const spark = Array.from({ length: count }, () => ({ x: 0, y: -10, z: 0, vy: 0, life: 0, age: 1 + Math.random() }));
  const halo = new Sprite(new SpriteMaterial({ map: GLOW, color: '#ff9a4a', transparent: true, opacity: 0.55, depthWrite: false, blending: AdditiveBlending }));
  halo.position.set(x, 0.45, z);
  group.add(halo);
  const puffs = smoke
    ? Array.from({ length: 6 }, (_, i) => {
        const sprite = new Sprite(new SpriteMaterial({ map: GLOW, color: '#b8b0b8', transparent: true, opacity: 0, depthWrite: false }));
        group.add(sprite);
        return { sprite, age: i * 0.7, life: 4.2 };
      })
    : [];
  return { flames, sparks, spark, halo, smoke: puffs, x, z, size };
}

export function Fires() {
  const built = useMemo(() => {
    const group = new Group();
    const hearthX = -COTTAGE.width / 2 + COTTAGE.wall + 0.42;
    const fires = [makeFire(group, FIRE_AT.x, FIRE_AT.z, 1, true), makeFire(group, hearthX, HEARTH.z, 0.75, false)];
    return { group, fires };
  }, []);
  useEffect(
    () => () =>
      built.group.traverse((o) => {
        (o as Mesh).geometry?.dispose();
      }),
    [built],
  );

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const t = clock.elapsedTime;
    for (const fire of built.fires) {
      // Las llamas: se estiran y se encogen, se ensanchan un poco y se mecen.
      for (const flame of fire.flames) {
        const n = Math.sin(t * flame.speed + flame.phase) * 0.5 + Math.sin(t * flame.speed * 1.7 + flame.phase * 2) * 0.3;
        flame.mesh.scale.set(1 + n * 0.12, flame.base * (1 + n * 0.28), 1 + n * 0.12);
        flame.mesh.rotation.z = Math.sin(t * 2.3 + flame.phase) * 0.12;
        flame.mesh.rotation.x = Math.cos(t * 1.9 + flame.phase) * 0.1;
      }
      // El resplandor late.
      const pulse = 1 + Math.sin(t * 6.1) * 0.06 + Math.sin(t * 9.7) * 0.04;
      fire.halo.scale.setScalar(1.8 * fire.size * pulse);
      // Las chispitas: suben, se van de lado y se apagan; al terminar, vuelven a salir del fuego.
      const positions = fire.sparks.geometry.attributes.position.array as Float32Array;
      fire.spark.forEach((s, i) => {
        s.age += dt;
        if (s.age > s.life) {
          s.age = 0;
          s.life = 0.8 + Math.random() * 1.2;
          s.x = fire.x + (Math.random() - 0.5) * 0.25 * fire.size;
          s.z = fire.z + (Math.random() - 0.5) * 0.25 * fire.size;
          s.y = 0.3;
          s.vy = 0.6 + Math.random() * 0.8;
        }
        s.y += s.vy * dt;
        s.x += Math.sin(t * 3 + i) * 0.1 * dt;
        positions.set([s.x, s.y, s.z], i * 3);
      });
      fire.sparks.geometry.attributes.position.needsUpdate = true;
      // El humo: bolitas grises que suben, crecen y se desvanecen.
      for (const puff of fire.smoke) {
        puff.age += dt;
        if (puff.age > puff.life) puff.age -= puff.life;
        const k = puff.age / puff.life;
        puff.sprite.position.set(fire.x + Math.sin(k * 3 + t * 0.3) * 0.3, 1 + k * 3.2, fire.z + k * 0.4);
        puff.sprite.scale.setScalar(0.4 + k * 1.4);
        (puff.sprite.material as SpriteMaterial).opacity = 0.22 * Math.sin(Math.PI * k);
      }
    }
  });

  return <primitive object={built.group} />;
}
