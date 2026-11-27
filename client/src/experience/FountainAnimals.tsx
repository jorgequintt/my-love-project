import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';
import type { Animal } from '@shared/minigames/count.ts';
import { shortestAngle, type CoupleState } from '@shared/simulation.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import { worldCollision } from '@shared/world/world.ts';
import { animate, makeAnimal, type AnimalRig } from '../minigames/count/animals';

/**
 * Los animalitos que juegan en la fuente grande. Desde el banco, en el teléfono, la fuente ocupa casi todo: por eso
 * dos conejitos juegan sobre el borde de piedra de la pileta, persiguiéndose por la parte de atrás (se los ve a los
 * costados y a través de las cortinas de agua). En el prado de detrás, otras dos parejitas (un zorro con un conejo,
 * dos zorros), para cuando se camina alrededor. Corren, paran a mirarse y vuelven a correr al revés (ahora persigue
 * el otro).
 * Todo sale de la hora común: los dos teléfonos ven lo mismo. Lejos de la fuente no se mueven ni se dibujan.
 */
type Props = { world: WorldDoc; couple: RefObject<CoupleState | null>; clock: () => number };

const PAIRS: [Animal, Animal][] = [
  ['conejo', 'conejo'],
  ['zorro', 'conejo'],
  ['zorro', 'zorro'],
];
// Dónde juegan, en la base de la fuente mirada desde el banco: [hacia el costado, hacia atrás] en metros.
const SPOTS: [number, number][] = [
  [0, 0],
  [-6.5, 10],
  [7, 13],
];
const SCALE = 1;
// Los conejitos del borde de la pileta: en qué radio y a qué altura corren (la tapa del borde), desde qué ángulo
// (0: del lado del banco; π/2: a un costado) y más despacio, para que su ronda vaya de un costado al otro por detrás.
const RIM = { radius: 2.36, y: 0.69, start: Math.PI / 2, speed: 1.2 };
const SIZES = [0.8, 1.25];
const RADIUS = 0.75;
const SPEED = 1.9;
// Corren 6 s, paran y se miran 3 s, corren al revés 6 s y paran 3.
const CYCLE = [6, 3, 6, 3];
const NEAR = 35;

type Pair = { rigs: [AnimalRig, AnimalRig]; sizes: [number, number]; x: number; z: number; phase: number; radius: number; y: number; start: number; speed: number };

const seeded = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
};

export function FountainAnimals({ world, couple, clock }: Props) {
  const group = useMemo(() => new Group(), []);
  const pairs = useMemo(() => {
    const fountain = world.objects['grand-fountain']?.[0];
    if (!fountain) return [];
    // Hacia atrás: del banco más cercano hacia la fuente (si no hay banco, hacia el norte).
    const bench = [...(world.objects.bench ?? [])].sort((a, b) => Math.hypot(a.x - fountain.x, a.z - fountain.z) - Math.hypot(b.x - fountain.x, b.z - fountain.z))[0];
    let bx = 0;
    let bz = -1;
    if (bench) {
      const d = Math.hypot(fountain.x - bench.x, fountain.z - bench.z) || 1;
      bx = (fountain.x - bench.x) / d;
      bz = (fountain.z - bench.z) / d;
    }
    const obstacles = worldCollision(world).obstacles;
    // Solo los del borde de la pileta (Jorge, 8 nov): los del prado de atrás aparecían y desaparecían al caminar.
    return PAIRS.slice(0, 1).map((kinds, i): Pair => {
      let [side, back] = SPOTS[i];
      // Si hay algo sólido donde juegan, se corren un poco más atrás (los del borde de la pileta no).
      for (let tries = 0; tries < 8 && i > 0; tries++) {
        const x = fountain.x + bx * back + bz * side;
        const z = fountain.z + bz * back - bx * side;
        if (!obstacles.some((o) => o.kind === 'circle' && Math.hypot(o.x - x, o.z - z) < o.radius + RADIUS + 0.4)) break;
        back += 1;
      }
      const sizes = [0, 1].map((j) => SCALE * (SIZES[0] + seeded(i * 2 + j + 50) * (SIZES[1] - SIZES[0]))) as [number, number];
      const rigs = kinds.map((kind, j) => {
        const rig = makeAnimal(kind);
        rig.group.scale.setScalar(sizes[j]);
        return rig;
      }) as [AnimalRig, AnimalRig];
      if (i === 0) {
        // La ronda arranca del costado, en el ángulo de la fuente mirada desde el banco.
        const benchAngle = Math.atan2(-bx, -bz);
        return { rigs, sizes, x: fountain.x, z: fountain.z, phase: 0, radius: RIM.radius * fountain.s, y: RIM.y * fountain.s, start: benchAngle + RIM.start, speed: RIM.speed };
      }
      return { rigs, sizes, x: fountain.x + bx * back + bz * side, z: fountain.z + bz * back - bx * side, phase: i * 5.1, radius: RADIUS, y: 0, start: 0, speed: SPEED };
    });
  }, [world]);

  useEffect(() => {
    const all = pairs.flatMap((pair) => pair.rigs.map((rig) => rig.group));
    all.forEach((object) => group.add(object));
    return () => all.forEach((object) => group.remove(object));
  }, [pairs, group]);

  useFrame((_, rawDt) => {
    const state = couple.current;
    if (!state || pairs.length === 0) return;
    const dt = Math.min(rawDt, 0.1);
    const t = clock();
    const cx = (state.bodies[0].pos.x + state.bodies[1].pos.x) / 2;
    const cz = (state.bodies[0].pos.z + state.bodies[1].pos.z) / 2;
    const length = CYCLE.reduce((sum, s) => sum + s, 0);
    const [run, rest, back] = CYCLE;
    for (const pair of pairs) {
      const turn = (pair.speed * run) / pair.radius;
      // Uno detrás del otro, a un metro y medio (en ángulo, según el tamaño de la ronda).
      const gap = 1.4 / pair.radius;
      const visible = Math.hypot(pair.x - cx, pair.z - cz) < NEAR;
      pair.rigs.forEach((rig) => (rig.group.visible = visible));
      if (!visible) continue;
      const u = (t + pair.phase) % length;
      // El ángulo de la ronda: avanza, se queda, vuelve y se queda.
      let angle = 0;
      let moving = false;
      let direction = 1;
      if (u < run) {
        angle = turn * smoothRun(u / run);
        moving = true;
      } else if (u < run + rest) {
        angle = turn;
      } else if (u < run + rest + back) {
        angle = turn * (1 - smoothRun((u - run - rest) / back));
        moving = true;
        direction = -1;
      }
      pair.rigs.forEach((rig, i) => {
        const g = rig.group;
        // Uno detrás del otro en la ronda; al volver, persigue el otro.
        const own = pair.start + angle + (i === 0 ? 0 : -gap) * direction;
        const x = pair.x + Math.sin(own) * pair.radius;
        const z = pair.z + Math.cos(own) * pair.radius;
        g.position.set(x, pair.y, z);
        // Corriendo miran hacia donde van; parados, se miran entre ellos.
        const other = pair.rigs[1 - i].group.position;
        const facing = moving ? own + (Math.PI / 2) * direction : Math.atan2(other.x - x, other.z - z);
        g.rotation.y += shortestAngle(facing - g.rotation.y) * (1 - Math.exp(-8 * dt));
        animate(rig, moving ? Math.abs(own - pair.start) * pair.radius : 0, pair.phase + i);
        if (!moving && rig.wag) rig.wag.rotation.z = Math.sin(t * 5 + i) * 0.25;
      });
    }
  });

  return <primitive object={group} />;
}

// Arrancan y frenan suave, pero la mayor parte del tramo van a toda carrera.
function smoothRun(t: number) {
  const ramp = 0.15;
  if (t < ramp) return (t * t) / (2 * ramp * (1 - ramp));
  if (t > 1 - ramp) return 1 - ((1 - t) * (1 - t)) / (2 * ramp * (1 - ramp));
  return (t - ramp / 2) / (1 - ramp);
}

