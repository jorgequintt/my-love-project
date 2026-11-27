import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, Vector3 } from 'three';
import type { Connection } from '../net/Connection';
import { picnicHands } from './together';
import { SANDWICH_BITES, hasSandwich, otherBite, picnicFood, resetPicnicFood } from './picnicFood';

/**
 * Los sándwiches del picnic (picnicFood.ts): uno en la mano de cada uno, que se achica con cada mordisco (se ve
 * mordido de un lado), con miguitas al morder; al acabarse, sale otro que crece en la mano.
 */
const POP_S = 0.35;
// (El mismo que NEXT_S de picnicFood.ts: cuándo sale el siguiente.)
const NEXT_DELAY_S = 0.7;
const fall = new Vector3();

export function PicnicFood({ net }: { net: Connection | null }) {
  const parts = useMemo(() => {
    const group = new Group();
    const bread = new MeshLambertMaterial({ color: '#e8c48a' });
    const crust = new MeshLambertMaterial({ color: '#b98243' });
    const lettuce = new MeshLambertMaterial({ color: '#7fb25a' });
    const ham = new MeshLambertMaterial({ color: '#e59a9a' });
    const sandwiches = [0, 1].map(() => {
      const crumbMaterial = new MeshBasicMaterial({ color: '#e8c48a', transparent: true });
      // Un sandwichito de dos panes con lechuga y jamón; el «mordido» es la escala a lo largo (desde un extremo).
      const sandwich = new Group();
      const body = new Group();
      const layer = (h: number, y: number, material: MeshLambertMaterial, w = 0.11) => {
        const mesh = new Mesh(new BoxGeometry(w, h, 0.09), material);
        mesh.position.set(-w / 2, y, 0);
        body.add(mesh);
      };
      layer(0.018, -0.022, crust);
      layer(0.012, -0.007, lettuce, 0.115);
      layer(0.01, 0.004, ham, 0.112);
      layer(0.018, 0.019, bread);
      body.position.x = 0.055;
      sandwich.add(body);
      group.add(sandwich);
      const crumbs = [0, 1, 2, 3].map(() => {
        const crumb = new Mesh(new SphereGeometry(0.008, 4, 3), crumbMaterial);
        group.add(crumb);
        return crumb;
      });
      return { sandwich, body, crumbs };
    });
    return { group, sandwiches };
  }, []);
  useEffect(
    () => () =>
      parts.group.traverse((o) => {
        (o as Mesh).geometry?.dispose();
      }),
    [parts],
  );

  useEffect(() => {
    if (!net) return;
    return net.onMessage((message) => {
      if (message.type === 'picnicBite') otherBite(message.seat, message.bites);
      if (message.type === 'together' && message.together?.kind !== 'picnic') resetPicnicFood();
    });
  }, [net]);

  useFrame(() => {
    const on = picnicHands.active && net?.together?.kind === 'picnic';
    parts.group.visible = on;
    if (!on) return;
    const now = performance.now();
    parts.sandwiches.forEach(({ sandwich, body, crumbs }, i) => {
      const seat = i as 0 | 1;
      // Terminando el último mordisco: el pedacito que queda; después, uno nuevo que crece.
      const finishing = now < picnicFood.doneAt[seat];
      const left = finishing ? 1 / SANDWICH_BITES : 1 - picnicFood.bites[seat] / SANDWICH_BITES;
      const visible = finishing || hasSandwich(seat, now);
      sandwich.visible = visible;
      if (!visible) return;
      const born = finishing ? 1 : Math.min(1, ((now - picnicFood.doneAt[seat]) / 1000 - NEXT_DELAY_S) / POP_S);
      sandwich.position.copy(picnicHands.at[i]);
      sandwich.rotation.set(0.3, i === 0 ? 0.6 : -0.6, 0.2);
      sandwich.scale.setScalar(Math.max(0.01, Math.min(1, born)));
      body.scale.x = Math.max(0.12, left);
      // Miguitas al morder: caen desde la boca.
      const since = (now - picnicFood.biteAt[seat]) / 1000;
      crumbs.forEach((crumb, c) => {
        crumb.visible = since > 0.15 && since < 0.9;
        if (!crumb.visible) return;
        const k = since - 0.15;
        crumb.position.copy(picnicHands.at[i]).add(fall.set((c - 1.5) * 0.025 + Math.sin(c * 2.1) * k * 0.05, 0.03 - k * k * 0.8, Math.cos(c * 1.7) * k * 0.05));
        (crumb.material as MeshBasicMaterial).opacity = 1 - k / 0.75;
      });
    });
  });
  return <primitive object={parts.group} />;
}
