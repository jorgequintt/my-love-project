import { useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BackSide, Color, Float32BufferAttribute, Group, IcosahedronGeometry, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry } from 'three';

// El jardín vive al atardecer; los minijuegos, de día: cielo claro, sol y nubes low-poly que pasan.
export const DAY = { top: '#5fb0ea', horizon: '#d6f0ff', sun: '#fff3c4' };

type Range = readonly [number, number];
type Props = { clouds: { x: Range; y: Range; z: Range; count: number } };

const between = ([a, b]: Range) => a + Math.random() * (b - a);

export function DaySky({ clouds }: Props) {
  const dome = useMemo(() => {
    const geometry = new SphereGeometry(90, 24, 12);
    const top = new Color(DAY.top);
    const horizon = new Color(DAY.horizon);
    const color = new Color();
    const position = geometry.getAttribute('position');
    const colors: number[] = [];
    for (let i = 0; i < position.count; i++) {
      const k = Math.max(0, position.getY(i) / 90);
      color.copy(horizon).lerp(top, Math.pow(k, 0.6));
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    const mesh = new Mesh(geometry, new MeshBasicMaterial({ vertexColors: true, side: BackSide, fog: false, depthWrite: false }));
    mesh.renderOrder = -1;
    return mesh;
  }, []);

  const sun = useMemo(() => {
    const group = new Group();
    const disc = new Mesh(new SphereGeometry(2.2, 12, 8), new MeshBasicMaterial({ color: DAY.sun, fog: false }));
    const glow = new Mesh(new SphereGeometry(3.4, 12, 8), new MeshBasicMaterial({ color: DAY.sun, transparent: true, opacity: 0.25, fog: false, depthWrite: false }));
    group.add(disc, glow);
    group.position.set(-14, 18, -60);
    return group;
  }, []);

  const puffs = useMemo(() => {
    const group = new Group();
    const geometry = new IcosahedronGeometry(1, 0);
    const material = new MeshLambertMaterial({ color: '#ffffff', emissive: '#ffffff', emissiveIntensity: 0.35, flatShading: true });
    const list = Array.from({ length: clouds.count }, () => {
      const cloud = new Group();
      const parts = 3 + Math.floor(Math.random() * 3);
      for (let i = 0; i < parts; i++) {
        const puff = new Mesh(geometry, material);
        const size = 0.7 + Math.random() * 0.7;
        puff.scale.set(size * 1.2, size * 0.75, size);
        puff.position.set((i - parts / 2) * 0.9 + Math.random() * 0.3, Math.random() * 0.4, Math.random() * 0.4);
        cloud.add(puff);
      }
      cloud.position.set(between(clouds.x), between(clouds.y), between(clouds.z));
      cloud.scale.setScalar(0.7 + Math.random() * 0.8);
      group.add(cloud);
      return { cloud, speed: 0.15 + Math.random() * 0.3 };
    });
    return { group, list };
  }, [clouds]);

  useFrame((_, dt) => {
    for (const { cloud, speed } of puffs.list) {
      cloud.position.x += speed * dt;
      if (cloud.position.x > clouds.x[1] + 4) cloud.position.x = clouds.x[0] - 4;
    }
  });

  return (
    <>
      <color attach="background" args={[DAY.horizon]} />
      <primitive object={dome} />
      <primitive object={sun} />
      <primitive object={puffs.group} />
    </>
  );
}
