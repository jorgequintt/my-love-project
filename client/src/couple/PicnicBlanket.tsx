import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, CanvasTexture, CylinderGeometry, Group, Mesh, MeshLambertMaterial, NearestFilter, PlaneGeometry, SRGBColorSpace, TorusGeometry } from 'three';
import type { Connection } from '../net/Connection';

/**
 * El picnic (JU-12): una manta de cuadros rosa y crema bajo los dos, y una canastita al lado, que aparecen al
 * acostarse y se van al levantarse.
 */
const SIZE = { width: 1.7, length: 2.3 };
const GROW_RATE = 5;

export function PicnicBlanket({ net, groundAt }: { net: Connection | null; groundAt: (x: number, z: number) => number }) {
  const group = useMemo(() => makeBlanket(), []);
  useEffect(() => () => group.traverse((o) => (o as Mesh).geometry?.dispose()), [group]);
  useFrame((_, dt) => {
    const t = net?.together;
    const on = t?.kind === 'picnic';
    if (on && t) {
      group.position.set(t.x, groundAt(t.x, t.z) + 0.01, t.z);
      group.rotation.y = t.yaw;
    }
    // Se abre de a poco al acostarse y se recoge al levantarse.
    const goal = on ? 1 : 0;
    const s = group.scale.x + (goal - group.scale.x) * (1 - Math.exp(-GROW_RATE * dt));
    group.scale.setScalar(Math.max(s, 0.0001));
    group.visible = s > 0.01;
  });
  return <primitive object={group} />;
}

export function makeBlanket() {
  const group = new Group();
  const canvas = document.createElement('canvas');
  canvas.width = 8;
  canvas.height = 10;
  const ctx = canvas.getContext('2d')!;
  for (let x = 0; x < 8; x++) {
    for (let y = 0; y < 10; y++) {
      ctx.fillStyle = (x + y) % 2 === 0 ? '#e7a3bd' : '#fbefe6';
      ctx.fillRect(x, y, 1, 1);
    }
  }
  const texture = new CanvasTexture(canvas);
  texture.magFilter = NearestFilter;
  texture.colorSpace = SRGBColorSpace;
  const blanket = new Mesh(new PlaneGeometry(SIZE.width, SIZE.length), new MeshLambertMaterial({ map: texture }));
  blanket.rotation.x = -Math.PI / 2;
  // Un poco corrida hacia las cabezas (los pies quedan hacia el ancla + adelante).
  blanket.position.z = -0.05;
  group.add(blanket);

  // La canastita, junto a la manta, del lado de él.
  const wicker = new MeshLambertMaterial({ color: '#b07a4a' });
  const basket = new Group();
  const body = new Mesh(new BoxGeometry(0.42, 0.22, 0.28), wicker);
  body.position.y = 0.11;
  const handle = new Mesh(new TorusGeometry(0.16, 0.018, 6, 16, Math.PI), wicker);
  handle.position.y = 0.22;
  const cloth = new Mesh(new BoxGeometry(0.44, 0.03, 0.3), new MeshLambertMaterial({ color: '#f3d2dc' }));
  cloth.position.y = 0.225;
  // Una botellita.
  const bottle = new Mesh(new CylinderGeometry(0.035, 0.045, 0.2, 8), new MeshLambertMaterial({ color: '#7a9a6a' }));
  bottle.position.set(0.12, 0.3, 0.03);
  basket.add(body, handle, cloth, bottle);
  basket.position.set(SIZE.width / 2 + 0.3, 0, 0.2);
  basket.rotation.y = 0.4;
  group.add(basket);
  group.scale.setScalar(0.0001);
  return group;
}

