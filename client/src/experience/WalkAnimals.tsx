import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';
import type { Animal } from '@shared/minigames/count.ts';
import type { CoupleState } from '@shared/simulation.ts';
import type { Path, WorldDoc } from '@shared/world/types.ts';
import { animate, makeAnimal, type AnimalRig } from '../minigames/count/animals';
import { fadable } from './fadeAnimal';

/**
 * Los animalitos del paseo hasta el claro: de a ratos alguno sale de entre las plantas, cruza el camino y se mete
 * del otro lado.
 *
 * Todo sale de la hora (la del servidor, en red): los dos teléfonos ven los mismos animales a la vez.
 * Solo se mueven los que están cerca de la pareja; los demás ni se dibujan.
 */
type Props = {
  world: WorldDoc;
  // La pareja, como la dejó la simulación en el último cuadro.
  couple: RefObject<CoupleState | null>;
  // Segundos en un reloj común a los dos teléfonos.
  clock: () => number;
};

const SCALE = 0.8;
// Más lejos que esto de la pareja, no se mueven ni se ven; en los últimos metros aparecen de a poco.
const NEAR = 16;
const FADE = 2;
// El tramo del paseo con animales: desde un poco antes de la mitad (al entrar al mundo no se ve ninguno) hasta
// antes del claro (ahí están los del baile).
const START_FRACTION = 0.6;
const SKIP_END = 12;

// Cruces: cuántos lugares, qué animal en cada uno, cada cuántos segundos sale y qué tan lejos del camino empieza.
const CROSSINGS: { kind: Animal; every: number; speed: number }[] = [
  { kind: 'conejo', every: 23, speed: 1.5 },
  { kind: 'zorro', every: 31, speed: 2.1 },
  { kind: 'conejo', every: 27, speed: 1.4 },
];
const CROSS_HALF = 4;
// Al salir y al meterse entre las plantas aparecen y desaparecen desvaneciéndose, en este tramo (metros).
const EMERGE = 1.2;
// No salen si la pareja está justo ahí.
const SHY = 3;

// Cada uno de un tamaño distinto (veces el tamaño de base), siempre el mismo para cada uno.
const SIZES = [0.8, 1.25];
const sizeOf = (n: number) => {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return SCALE * (SIZES[0] + (x - Math.floor(x)) * (SIZES[1] - SIZES[0]));
};

type Along = { x: number; z: number; tx: number; tz: number };

// Un punto del camino a `distance` metros desde el principio, con su dirección.
function pointAlong(path: Path, distance: number): Along {
  let left = distance;
  for (let i = 1; i < path.points.length; i++) {
    const a = path.points[i - 1];
    const b = path.points[i];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    if (left <= length || i === path.points.length - 1) {
      const u = Math.min(1, left / length);
      return { x: a.x + (b.x - a.x) * u, z: a.z + (b.z - a.z) * u, tx: (b.x - a.x) / length, tz: (b.z - a.z) / length };
    }
    left -= length;
  }
  const p = path.points[0];
  return { x: p.x, z: p.z, tx: 0, tz: 1 };
}

const pathLength = (path: Path) => path.points.slice(1).reduce((sum, b, i) => sum + Math.hypot(b.x - path.points[i].x, b.z - path.points[i].z), 0);

// El paseo es el camino que termina más cerca del claro del baile.
function walkPath(world: WorldDoc) {
  const glade = world.zones.find((zone) => zone.trigger === 'dance');
  if (!glade || world.paths.length === 0) return null;
  const end = (path: Path) => path.points[path.points.length - 1];
  return [...world.paths].sort((a, b) => Math.hypot(end(a).x - glade.x, end(a).z - glade.z) - Math.hypot(end(b).x - glade.x, end(b).z - glade.z))[0];
}

const smooth = (t: number) => t * t * (3 - 2 * t);

type Crosser = { rig: AnimalRig; fade: (opacity: number) => void; at: Along; every: number; speed: number; phase: number; skipped: number };

export function WalkAnimals({ world, couple, clock }: Props) {
  const group = useMemo(() => new Group(), []);
  const herd = useMemo(() => {
    const path = walkPath(world);
    if (!path) return null;
    const SKIP_START = pathLength(path) * START_FRACTION;
    const usable = pathLength(path) - SKIP_START - SKIP_END;
    if (usable <= 0) return null;
    const crossers: Crosser[] = CROSSINGS.map((c, i) => {
      const rig = makeAnimal(c.kind);
      const fade = fadable(rig);
      fade(0);
      rig.group.scale.setScalar(sizeOf(i + 10));
      return { rig, fade, at: pointAlong(path, SKIP_START + (usable * (i + 0.5)) / CROSSINGS.length), every: c.every, speed: c.speed, phase: i * 7.3, skipped: -1 };
    });

    return { crossers };
  }, [world]);

  useEffect(() => {
    if (!herd) return;
    if (import.meta.env.DEV) (window as unknown as { __walkAnimals: unknown }).__walkAnimals = herd;
    const all = herd.crossers.map((c) => c.rig.group);
    all.forEach((object) => group.add(object));
    return () => all.forEach((object) => group.remove(object));
  }, [herd, group]);

  useFrame(() => {
    const state = couple.current;
    if (!herd || !state) return;
    const t = clock();
    const [a, b] = state.bodies;
    const cx = (a.pos.x + b.pos.x) / 2;
    const cz = (a.pos.z + b.pos.z) / 2;
    const nearest = (x: number, z: number) => Math.min(Math.hypot(a.pos.x - x, a.pos.z - z), Math.hypot(b.pos.x - x, b.pos.z - z));

    for (const crosser of herd.crossers) {
      const { rig, at } = crosser;
      const g = rig.group;
      if (Math.hypot(at.x - cx, at.z - cz) > NEAR) {
        crosser.fade(0);
        continue;
      }
      const cycle = Math.floor((t + crosser.phase) / crosser.every);
      const since = (t + crosser.phase) - cycle * crosser.every;
      const walked = since * crosser.speed;
      const span = CROSS_HALF * 2;
      // Tímidos: si al momento de salir la pareja está ahí mismo, esta vez no salen.
      if (since < 0.2 && nearest(at.x, at.z) < SHY) crosser.skipped = cycle;
      if (walked > span || crosser.skipped === cycle) {
        crosser.fade(0);
        continue;
      }
      // Una vez de cada lado: de izquierda a derecha y a la vuelta al revés.
      const side = cycle % 2 === 0 ? 1 : -1;
      const offset = (walked - CROSS_HALF) * side;
      // Perpendicular al camino: (tz, −tx) es su izquierda.
      g.position.set(at.x - at.tz * offset, 0, at.z + at.tx * offset);
      g.rotation.y = Math.atan2(-at.tz * side, at.tx * side);
      const emerge = Math.min(1, walked / EMERGE, (span - walked) / EMERGE, (NEAR - Math.hypot(at.x - cx, at.z - cz)) / FADE);
      crosser.fade(smooth(Math.max(0, emerge)));
      animate(rig, walked, crosser.phase);
    }
  });

  return <primitive object={group} />;
}
