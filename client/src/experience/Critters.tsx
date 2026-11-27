import { useEffect, useMemo, useState, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferAttribute, BufferGeometry, Color, Group, MeshLambertMaterial, Points, PointsMaterial, type Material, type Mesh } from 'three';
import { CRITTER_MODES, GRAB_RADIUS, callCritters, critterSnapshot, grabOrRelease, spawnCritters, stepCritters, walkHomes, type CritterKind } from '@shared/critters.ts';
import { MAIN_ROOM } from '@shared/protocol.ts';
import { createRandom } from '@shared/random.ts';
import type { CoupleState } from '@shared/simulation.ts';
import { worldCollision } from '@shared/world/world.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import type { InputState } from '../couple/input';
import type { SoundBank } from '../events/director';
import { radialGlow } from '../world/radialGlow';
import { emitGoldenCaught } from './golden';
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
// Encima de las palmas (el grosor de la mano).
const ON_PALMS = 0.03;

type Props = { net: Connection; input: InputState; couple: RefObject<CoupleState | null>; world: WorldDoc; sounds?: SoundBank };

export function Critters({ net, input, couple, world, sounds }: Props) {
  // El conejito dorado: quién lo tenía en la foto anterior (para celebrar cuando alguien lo atrapa).
  const goldenHeld = useMemo(() => ({ by: -1 }), []);
  const burst = useMemo(() => new GoldenBurst(), []);
  useEffect(() => () => burst.dispose(), [burst]);
  const group = useMemo(() => new Group(), []);
  const shown = useMemo(() => new Map<number, Shown>(), []);
  // Sin conexión (SC-11) los mueve el teléfono, con las mismas reglas y la misma semilla que el servidor.
  const local = useMemo(() => {
    const collision = worldCollision(world);
    const room = net.options.room ?? MAIN_ROOM;
    return { collision, critters: spawnCritters(collision, room, walkHomes(world)), random: createRandom(`bichos-local-${room}`), handWas: false, wasSolo: false };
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
    burst.update(dt);
    for (const [id, kindIndex, size, x, z, yaw, modeIndex, heldBy, golden] of list) {
      if (golden === 1) {
        // Alguien lo atrapó: campanitas, chispitas y el cartel, para los dos.
        if (heldBy !== goldenHeld.by && (heldBy === 0 || heldBy === 1)) {
          sounds?.chime();
          burst.fire(group, coupleView.hands[heldBy]);
          emitGoldenCaught(heldBy);
        }
        goldenHeld.by = heldBy;
      }
      let critter = shown.get(id);
      if (!critter) {
        const kind: CritterKind = kindIndex === 0 ? 'conejo' : 'zorro';
        const rig = makeAnimal(kind);
        fadable(rig, SHADE);
        if (golden === 1) makeGolden(rig);
        rig.group.scale.setScalar(SCALE * size);
        group.add(rig.group);
        critter = { rig, x, z, yaw, walked: 0, seed: id * 1.7, size, held: false };
        shown.set(id, critter);
      }
      const g = critter.rig.group;
      const holder = heldBy === 0 || heldBy === 1 ? heldBy : null;
      if (holder !== null && CRITTER_MODES[modeIndex] === 'held') {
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

// La sombra redonda que el animal lleva al pie (su material se llama «shadow»).
function setShadow(rig: AnimalRig, visible: boolean) {
  rig.group.traverse((object) => {
    if ((object as Mesh).isMesh && ((object as Mesh).material as Material).name === 'shadow') object.visible = visible;
  });
}

// El conejito dorado: dorado con brillo propio, y una nubecita de chispitas que lo rodea.
const GOLD = new Color('#ffdc6e');
const hsl = { h: 0, s: 0, l: 0 };
function makeGolden(rig: AnimalRig) {
  rig.group.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const material = mesh.material as MeshLambertMaterial;
    if (material.name === 'shadow' || material.transparent) return;
    // Los ojos (oscuros) quedan de su color: todo dorado se veía raro.
    material.color.getHSL(hsl);
    if (hsl.l < 0.18) return;
    material.color.lerp(GOLD, 0.92);
    material.emissive = new Color('#8a6618');
  });
  const count = 14;
  const positions = new Float32Array(count * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const sparkles = new Points(geometry, sparkleMaterial());
  sparkles.frustumCulled = false;
  sparkles.onBeforeRender = () => {
    const t = performance.now() / 1000;
    for (let i = 0; i < count; i++) {
      const a = t * (0.8 + (i % 3) * 0.3) + i * 2.1;
      const r = 0.25 + (i % 4) * 0.06;
      positions.set([Math.cos(a) * r, 0.25 + ((i * 0.37 + t * 0.4) % 0.6), Math.sin(a) * r], i * 3);
    }
    geometry.attributes.position.needsUpdate = true;
  };
  rig.group.add(sparkles);
}

let sparkleShared: PointsMaterial | null = null;
const sparkleMaterial = () =>
  (sparkleShared ??= new PointsMaterial({
    color: '#ffe08a',
    size: 0.07,
    map: radialGlow(32, [
      [0, 1],
      [0.3, 0.6],
      [1, 0],
    ]),
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  }));

// La lluvia de chispitas al atraparlo: salen de las manos hacia arriba y caen, en un segundo y medio.
class GoldenBurst {
  private points: Points | null = null;
  private velocity: Float32Array | null = null;
  private age = 0;
  fire(parent: Group, at: { x: number; y: number; z: number }) {
    this.dispose();
    const count = 60;
    const positions = new Float32Array(count * 3);
    this.velocity = new Float32Array(count * 3);
    for (let i = 0; i < count; i++) {
      positions.set([at.x, at.y + 0.2, at.z], i * 3);
      const a = Math.random() * Math.PI * 2;
      const up = 1.5 + Math.random() * 2;
      const out = 0.6 + Math.random() * 1.2;
      this.velocity.set([Math.cos(a) * out, up, Math.sin(a) * out], i * 3);
    }
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    const material = sparkleMaterial().clone();
    material.size = 0.11;
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    parent.add(this.points);
    this.age = 0;
  }
  update(dt: number) {
    if (!this.points || !this.velocity) return;
    this.age += dt;
    const positions = this.points.geometry.attributes.position.array as Float32Array;
    for (let i = 0; i < positions.length; i += 3) {
      this.velocity[i + 1] -= 4 * dt;
      positions[i] += this.velocity[i] * dt;
      positions[i + 1] += this.velocity[i + 1] * dt;
      positions[i + 2] += this.velocity[i + 2] * dt;
    }
    this.points.geometry.attributes.position.needsUpdate = true;
    (this.points.material as PointsMaterial).opacity = Math.max(0, 1 - this.age / 1.6);
    if (this.age > 1.6) this.dispose();
  }
  dispose() {
    if (!this.points) return;
    this.points.parent?.remove(this.points);
    this.points.geometry.dispose();
    (this.points.material as PointsMaterial).dispose();
    this.points = null;
  }
}
