import { useEffect, useMemo, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';
import { CRITTER_MODES, GRAB_RADIUS, callCritters, critterSnapshot, grabOrRelease, spawnCritters, stepCritters, type CritterKind } from '@shared/critters.ts';
import { MAIN_ROOM } from '@shared/protocol.ts';
import { createRandom } from '@shared/random.ts';
import type { CoupleState } from '@shared/simulation.ts';
import { worldCollision } from '@shared/world/world.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import type { InputState } from '../couple/input';
import type { Connection } from '../net/Connection';
import { onCall } from './calls';
import { critterView } from './critterView';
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
// Más allá de esto (m) no se dibujan.
const CRITTER_FAR = 60;
// En brazos: delante del pecho, a esta altura (en alturas del que lo carga).
const CARRY_AHEAD = 0.3;
const CARRY_HEIGHT = 0.5;

type Props = { net: Connection; input: InputState; couple: RefObject<CoupleState | null>; world: WorldDoc };

export function Critters({ net, input, couple, world }: Props) {
  const group = useMemo(() => new Group(), []);
  const shown = useMemo(() => new Map<number, Shown>(), []);
  // Sin conexión (SC-11) los mueve el teléfono, con las mismas reglas y la misma semilla que el servidor.
  const local = useMemo(() => {
    const collision = worldCollision(world);
    const room = net.options.room ?? MAIN_ROOM;
    return { collision, critters: spawnCritters(collision, room), random: createRandom(`bichos-local-${room}`), handWas: false, wasSolo: false };
  }, [world, net]);

  // Llamar sin conexión: acuden igual (con conexión los llama el servidor).
  useEffect(
    () =>
      onCall((seat) => {
        if (net.solo && couple.current) callCritters(local.critters, couple.current.bodies, seat, performance.now() / 1000);
      }),
    [net, couple, local],
  );

  useEffect(
    () => () => {
      shown.forEach((critter) => group.remove(critter.rig.group));
      shown.clear();
    },
    [group, shown],
  );

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const state = couple.current;
    if (net.solo && state && net.seat !== null) {
      // Recién sin conexión: siguen donde estaban (y quien cargaba uno lo sigue cargando).
      if (!local.wasSolo && critterView.list) {
        for (const [id, , , x, z, yaw, , heldBy] of critterView.list) {
          const critter = local.critters[id];
          if (!critter) continue;
          Object.assign(critter, { x, z, yaw, heldBy: heldBy === 0 || heldBy === 1 ? heldBy : null, mode: 'idle', target: null });
        }
      }
      local.wasSolo = true;
      const now = performance.now() / 1000;
      // «Mano» agarra, suelta o regala, como en el servidor (al tocarla, no mientras se mantiene).
      const hand = input.read(0).offerHand || input.read(1).offerHand;
      if (hand && !local.handWas) grabOrRelease(local.critters, state.bodies, net.seat, now);
      local.handWas = hand;
      stepCritters(local.critters, state.bodies, dt, local.collision, now, local.random);
      critterView.list = critterSnapshot(local.critters);
    } else {
      local.wasSolo = false;
      critterView.list = net.snapshot?.critters ?? critterView.list;
    }
    const list = critterView.list;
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
        const hx = coupleView.x[holder];
        const hz = coupleView.z[holder];
        const hyaw = coupleView.yaw[holder];
        critter.x = hx + Math.sin(hyaw) * CARRY_AHEAD;
        critter.z = hz + Math.cos(hyaw) * CARRY_AHEAD;
        critter.yaw = hyaw + Math.PI / 2;
        g.position.set(critter.x, coupleView.height[holder] * CARRY_HEIGHT - 0.12 * critter.size, critter.z);
        g.rotation.y = critter.yaw;
        animate(critter.rig, 0, critter.seed);
        critter.held = true;
        continue;
      }
      // Recién soltado: aparece donde lo dejó el servidor, sin deslizarse desde los brazos.
      if (critter.held) {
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
      // Lejos no se dibuja ni se anima (SC-101): son muchas piezas cada uno.
      g.visible = Math.hypot(camera.position.x - critter.x, camera.position.z - critter.z) < CRITTER_FAR;
      if (!g.visible) {
        critter.x = x;
        critter.z = z;
        continue;
      }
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
      const list = critterView.list;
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
