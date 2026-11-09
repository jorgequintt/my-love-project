import { useEffect, useMemo, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group, type Material, type Mesh } from 'three';
import { CRITTER_MODES, GRAB_RADIUS, type CritterKind } from '@shared/critters.ts';
import type { Connection } from '../net/Connection';
import { animate, makeAnimal, type AnimalRig } from '../minigames/count/animals';
import { coupleView } from '../couple/Couple';
import { fadable } from './fadeAnimal';

/**
 * Los animalitos del bosque (ver shared/critters.ts): los mueve el servidor; aquí se dibujan siguiendo sus fotos con
 * suavidad, caminando o saltando según cuánto avanzan, y en brazos de quien los carga.
 */
type Shown = { rig: AnimalRig; x: number; z: number; yaw: number; walked: number; seed: number; size: number; held: boolean };

// Un poco más oscuros que sus colores, como el resto del jardín al atardecer.
const SHADE = 0.8;
const SCALE = 0.95;
const FOLLOW_RATE = 10;
// En brazos: delante del pecho, a esta altura (en alturas del que lo carga).
// Encima de las palmas (el grosor de la mano).
const ON_PALMS = 0.03;

export function Critters({ net }: { net: Connection }) {
  const group = useMemo(() => new Group(), []);
  const shown = useMemo(() => new Map<number, Shown>(), []);

  useEffect(
    () => () => {
      shown.forEach((critter) => group.remove(critter.rig.group));
      shown.clear();
    },
    [group, shown],
  );

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const list = net.snapshot?.critters;
    if (!list) return;
    const follow = 1 - Math.exp(-FOLLOW_RATE * dt);
    for (const [id, kindIndex, size, x, z, yaw, modeIndex, heldBy] of list) {
      let critter = shown.get(id);
      if (!critter) {
        const kind: CritterKind = kindIndex === 0 ? 'conejo' : 'zorro';
        const rig = makeAnimal(kind);
        fadable(rig, SHADE);
        rig.group.scale.setScalar(SCALE * size);
        group.add(rig.group);
        critter = { rig, x, z, yaw, walked: 0, seed: id * 1.7, size, held: false };
        shown.set(id, critter);
      }
      const g = critter.rig.group;
      const holder = heldBy === 0 || heldBy === 1 ? heldBy : null;
      if (holder !== null && CRITTER_MODES[modeIndex] === 'held') {
        // En brazos: donde se ve al que lo carga (no donde dice el servidor), así no se queda atrás.
        // Sentado sobre las palmas: donde están de verdad las manos de quien lo carga (no donde dice el servidor).
        const hands = coupleView.hands[holder];
        critter.x = hands.x;
        critter.z = hands.z;
        critter.yaw = coupleView.yaw[holder];
        g.position.set(hands.x, hands.y + ON_PALMS, hands.z);
        g.rotation.y = critter.yaw;
        // En reposo (sin saltito, con las patas apoyadas), y sin su sombra del suelo.
        animate(critter.rig, 0, 0);
        setShadow(critter.rig, false);
        critter.held = true;
        continue;
      }
      // Recién soltado: aparece donde lo dejó el servidor, sin deslizarse desde los brazos.
      if (critter.held) {
        setShadow(critter.rig, true);
        critter.x = x;
        critter.z = z;
        critter.held = false;
      }
      const nx = critter.x + (x - critter.x) * follow;
      const nz = critter.z + (z - critter.z) * follow;
      critter.walked += Math.hypot(nx - critter.x, nz - critter.z);
      critter.x = nx;
      critter.z = nz;
      critter.yaw += Math.atan2(Math.sin(yaw - critter.yaw), Math.cos(yaw - critter.yaw)) * follow;
      g.position.set(critter.x, 0, critter.z);
      g.rotation.y = critter.yaw;
      animate(critter.rig, critter.walked, critter.seed);
    }
  });

  return <primitive object={group} />;
}

/**
 * Qué dice el botón de la mano: «Agarrar» con un animalito al alcance, «Soltar» si se carga uno (o «Dárselo» si el otro
 * está al lado), y si no, el de siempre.
 */
export function useHandLabel(net: Connection | null, fallback: string) {
  const [label, setLabel] = useState(fallback);
  useEffect(() => {
    const timer = window.setInterval(() => {
      const seat = net?.seat ?? null;
      const list = net?.snapshot?.critters;
      let next = fallback;
      if (seat !== null && list) {
        const me = { x: coupleView.x[seat], z: coupleView.z[seat] };
        const other = seat === 0 ? 1 : 0;
        if (list.some((c) => c[7] === seat)) {
          next = Math.hypot(coupleView.x[other] - me.x, coupleView.z[other] - me.z) < 1.3 ? 'Dárselo' : 'Soltar';
        } else if (list.some((c) => c[7] === -1 && Math.hypot(c[3] - me.x, c[4] - me.z) < GRAB_RADIUS)) {
          next = 'Agarrar';
        }
      }
      setLabel((current) => (current === next ? current : next));
    }, 250);
    return () => window.clearInterval(timer);
  }, [net, fallback]);
  return label;
}

// La sombra redonda que el animal lleva al pie (su material se llama «shadow»).
function setShadow(rig: AnimalRig, visible: boolean) {
  rig.group.traverse((object) => {
    if ((object as Mesh).isMesh && ((object as Mesh).material as Material).name === 'shadow') object.visible = visible;
  });
}
