import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, Quaternion, Vector3 } from 'three';
import type { Connection } from '../net/Connection';
import { campfire, otherMarshmallow, resetCampfire, stepCampfire } from './campfire';
import { fireSticks } from './together';

/**
 * Los palitos y los malvaviscos de la fogata (JU-62): cada uno en la mano de afuera, con el malvavisco del color de
 * cuán tostado está (blanco, dorado, marrón); al quemarse arde un momento, y al comerlo salen corazoncitos.
 */
const WHITE = new Color('#fff6ec');
const GOLD = new Color('#e9b45c');
const BROWN = new Color('#94572a');
const BURNT = new Color('#2a1a14');
const HEART_S = 1.2;

export function Campfire({ net }: { net: Connection | null }) {
  const parts = useMemo(() => {
    const group = new Group();
    const stickMaterial = new MeshLambertMaterial({ color: '#8a6040' });
    const sticks = [0, 1].map(() => {
      const stick = new Mesh(new CylinderGeometry(0.008, 0.01, 1, 5), stickMaterial);
      // (Grandecito: desde la cámara de la fogata, uno de verdad casi no se veía.)
      const marshmallow = new Mesh(new CylinderGeometry(0.055, 0.055, 0.085, 10), new MeshLambertMaterial({ color: WHITE.clone(), emissive: new Color('#000000') }));
      const flame = new Mesh(new ConeGeometry(0.05, 0.16, 5), new MeshBasicMaterial({ color: '#ffb347', transparent: true, opacity: 0.9 }));
      const hearts = [0, 1, 2].map(() => {
        const heart = new Mesh(new ConeGeometry(0.03, 0.05, 4), new MeshBasicMaterial({ color: '#ff7aa8', transparent: true }));
        heart.rotation.z = Math.PI;
        group.add(heart);
        return heart;
      });
      group.add(stick, marshmallow, flame);
      return { stick, marshmallow, flame, hearts };
    });
    return { group, sticks };
  }, []);
  useEffect(
    () => () =>
      parts.group.traverse((o) => {
        (o as Mesh).geometry?.dispose();
      }),
    [parts],
  );

  // Lo que manda el otro.
  useEffect(() => {
    if (!net) return;
    return net.onMessage((message) => {
      if (message.type === 'marshmallow') otherMarshmallow(message.seat, message.doneness, message.ate === true);
      if (message.type === 'together' && message.together?.kind !== 'fogata') resetCampfire();
    });
  }, [net]);

  useFrame(({ clock }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const on = fireSticks.active && net?.together?.kind === 'fogata';
    parts.group.visible = on;
    if (!on || !net || net.seat === null) return;
    stepCampfire(net, net.seat, dt);
    const now = performance.now();
    parts.sticks.forEach(({ stick, marshmallow, flame, hearts }, i) => {
      const hand = fireSticks.hand[i];
      const tip = fireSticks.tip[i];
      const along = tip.clone().sub(hand);
      const length = along.length();
      stick.position.copy(hand).addScaledVector(along, 0.5);
      stick.scale.set(1, length, 1);
      stick.quaternion.copy(new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), along.normalize()));
      marshmallow.position.copy(tip);
      marshmallow.quaternion.copy(stick.quaternion);
      // Recién comido: todavía no hay otro.
      const eaten = now - campfire.ateAt[i] < 1200;
      const burning = now - campfire.burntAt[i] < 1400;
      marshmallow.visible = !eaten;
      const d = campfire.doneness[i];
      const color = (marshmallow.material as MeshLambertMaterial).color;
      if (burning) color.copy(BURNT);
      else if (d < 0.5) color.copy(WHITE).lerp(GOLD, d / 0.5);
      else color.copy(GOLD).lerp(BROWN, Math.min(1, (d - 0.5) / 0.4));
      // Mientras se tuesta, brilla un poco con el fuego (se nota que algo pasa).
      const glowing = i === net.seat && campfire.toasting && !burning && !eaten;
      (marshmallow.material as MeshLambertMaterial).emissive.setRGB(glowing ? 0.35 + 0.1 * Math.sin(clock.elapsedTime * 12) : 0, glowing ? 0.14 : 0, 0);
      // Arde: una llamita que tiembla.
      flame.visible = burning;
      flame.position.copy(tip).add(new Vector3(0, 0.08, 0));
      flame.scale.setScalar(0.8 + 0.3 * Math.sin(clock.elapsedTime * 30));
      // Al comerlo, corazoncitos que suben y se apagan.
      const since = (now - campfire.ateAt[i]) / 1000;
      hearts.forEach((heart, h) => {
        const k = since / HEART_S;
        heart.visible = k >= 0 && k < 1;
        if (!heart.visible) return;
        heart.position.copy(hand).add(new Vector3((h - 1) * 0.08, 0.25 + k * 0.5 + h * 0.05, 0));
        (heart.material as MeshBasicMaterial).opacity = 1 - k;
      });
    });
  });
  return <primitive object={parts.group} />;
}
