import { useEffect, useMemo, useRef, useState } from 'react';
import { useFrame } from '@react-three/fiber';
import { Group } from 'three';
import { FABLE, finalFormation, pulseDuration, type DanceStyle, type Formation } from '@shared/dance.ts';
import type { Animal } from '@shared/minigames/count.ts';
import { KISS_SECONDS } from '@shared/protocol.ts';
import { shortestAngle } from '@shared/simulation.ts';
import type { WorldDoc, Zone } from '@shared/world/types.ts';
import { worldCollision } from '@shared/world/world.ts';
import { animate, makeAnimal, type AnimalRig } from '../minigames/count/animals';
import { orbitEndAngle } from '@shared/orbit.ts';
import { fadable } from './fadeAnimal';

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * Los animalitos del bosque durante el baile del claro: conejos y zorros, de tamaños distintos, que salen de entre
 * los árboles de a dos amigos (uno al lado del otro, a veces dos conejos, a veces dos zorros, a veces uno y uno),
 * se quedan juntos al borde del claro mirando a la pareja y meciéndose con la música, saltan de contentos con el beso, y cuando todo vuelve
 * a la normalidad se van corriendo al bosque y desaparecen.
 *
 * Todo sale de la hora de la canción, así se ve igual en los dos teléfonos (y al recargar a mitad, ya están).
 * Se ponen del lado contrario al recorrido de la cámara: quedan de fondo, detrás de la pareja, y nunca delante.
 */
type Props = {
  world: WorldDoc;
  zone: Zone | undefined;
  // El baile del claro en curso: cuándo empezó la canción (performance.now()), cómo empezaron y la variante. null si no hay.
  scene: { startsAt: number; kissAt: number | null; start: Formation; style?: DanceStyle } | null;
};

// Las parejitas de amigos, lado a lado.
const GROUPS: { kinds: Animal[] }[] = [
  { kinds: ['conejo', 'zorro'] },
  { kinds: ['conejo', 'conejo'] },
  { kinds: ['zorro', 'conejo'] },
  { kinds: ['zorro', 'zorro'] },
  { kinds: ['conejo', 'zorro'] },
];
// Cada uno de un tamaño distinto (veces el tamaño de base).
const SIZES = [0.8, 1.25];
// Entre uno y otro del grupo (m), y cuánto después sale cada uno (s).
const SPACING = 0.4;
const FOLLOW = 0.5;
// Desde dónde salen (del bosque que rodea el claro) y hasta dónde llegan (el borde del claro, entre los faroles de
// papel y los arbustos), en metros más allá del radio de la zona del baile.
const FROM_RADIUS = 5;
const SPOT_RADIUS = [0.6, 1.6];
// La primera parejita sale a los 34 s de canción, cuando la música ya se llenó, y después una cada 7 s, caminando despacio, con cuidado.
const FIRST_AT = 34;
const EVERY = 7;
const WALK_SPEED = 0.65;
// Al irse, corren; pasando este radio se achican hasta desaparecer.
const RUN_SPEED = 3.4;
// Aparecen desvaneciéndose al revés (de transparentes a enteros) y al irse se desvanecen: segundos que tardan.
const FADE_IN = 1.4;
const FADE_OUT = 1.2;
// Al irse, corren un poco antes de empezar a desvanecerse.
const FADE_OUT_AFTER = 0.4;
// Cuánto se aparta su sector del de la cámara (que va desde detrás de la pareja hasta el perfil).
const CAMERA_MARGIN = 0.6;
const SCALE = 0.95;
// De noche, tan oscuros como el bosque: la luz cálida de la pareja llega hasta ellos y los haría resaltar.
const SHADE = 0.45;

type Member = {
  rig: AnimalRig;
  // Pone la opacidad (0–1): aparecen y se van desvaneciéndose.
  fade: (opacity: number) => void;
  seed: number;
  from: { x: number; z: number };
  spot: { x: number; z: number };
  startAt: number;
  // Su tamaño (cada uno distinto).
  size: number;
  // De qué grupito es (los amigos se miran entre ellos y se van juntos).
  group: number;
  // Al irse: desde dónde, cuándo arranca (performance.now()), y lo que lleva corrido.
  flee: { x: number; z: number; at: number; run: number; opacity: number } | null;
  // Cuánto se ve ahora (para irse desvaneciendo desde ahí si el baile termina mientras aparecía).
  opacity: number;
};

// Números al azar, pero siempre los mismos para cada animal (los dos teléfonos ven lo mismo).
function seeded(n: number) {
  const x = Math.sin(n * 127.1 + 311.7) * 43758.5453;
  return x - Math.floor(x);
}

function buildHerd(world: WorldDoc, zone: Zone, start: Formation, style: DanceStyle | undefined): Member[] {
  const obstacles = worldCollision(world).obstacles;
  const end = orbitEndAngle(finalFormation(start, FABLE, style).heading);
  // El sector libre: todo lo que la cámara no recorre.
  const sectorFrom = Math.max(0, end) + CAMERA_MARGIN;
  const free = Math.PI * 2 - (Math.abs(end) + CAMERA_MARGIN * 2);
  const blocked = (x: number, z: number) => obstacles.some((o) => o.kind === 'circle' && Math.hypot(o.x - x, o.z - z) < o.radius + 0.3);
  return GROUPS.flatMap((group, g) => {
    let angle = sectorFrom + (free * (g + 0.5)) / GROUPS.length + (seeded(g) - 0.5) * 0.2;
    let radius = zone.radius + SPOT_RADIUS[0] + seeded(g + 40) * (SPOT_RADIUS[1] - SPOT_RADIUS[0]);
    // Que el grupo entero quede fuera de árboles, arbustos y velas.
    // Lado a lado, a lo ancho del borde del claro.
    const at = (j: number, a: number, r: number) => {
      const ownAngle = a + ((j - (group.kinds.length - 1) / 2) * SPACING) / r;
      return { x: zone.x + Math.sin(ownAngle) * r, z: zone.z + Math.cos(ownAngle) * r, angle: ownAngle };
    };
    for (let tries = 0; tries < 8; tries++) {
      if (!group.kinds.some((_, j) => blocked(at(j, angle, radius).x, at(j, angle, radius).z))) break;
      angle += 0.09;
      radius -= 0.15;
    }
    return group.kinds.map((kind, j) => {
      const rig = makeAnimal(kind);
      const fade = fadable(rig, SHADE);
      fade(0);
      const size = SCALE * (SIZES[0] + seeded(g * 10 + j + 200) * (SIZES[1] - SIZES[0]));
      rig.group.scale.setScalar(size);
      const spot = at(j, angle, radius);
      const fromRadius = zone.radius + FROM_RADIUS;
      return {
        rig,
        fade,
        size,
        seed: seeded(g * 10 + j + 80) * 10,
        from: { x: zone.x + Math.sin(spot.angle) * fromRadius, z: zone.z + Math.cos(spot.angle) * fromRadius },
        spot: { x: spot.x, z: spot.z },
        startAt: FIRST_AT + g * EVERY + j * FOLLOW,
        group: g,
        flee: null,
        opacity: 0,
      };
    });
  });
}

export function GladeAnimals({ world, zone, scene }: Props) {
  const group = useMemo(() => new Group(), []);
  // La manada de este baile; queda mientras se van corriendo, aunque el baile ya terminó.
  const [herd, setHerd] = useState<Member[] | null>(null);
  const lastScene = useRef<Props['scene']>(null);
  const startsAt = scene?.startsAt;

  useEffect(() => {
    if (!zone || !scene) return;
    lastScene.current = scene;
    // Un baile nuevo enseguida (desde el panel de desarrollo) reemplaza a la manada anterior.
    setHerd(buildHerd(world, zone, scene.start, scene.style));
    // Se arma una vez por baile (por su hora de inicio), no cada vez que cambia el beso.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [startsAt, zone, world]);

  useEffect(() => {
    if (!herd) return;
    herd.forEach((member) => group.add(member.rig.group));
    return () => herd.forEach((member) => group.remove(member.rig.group));
  }, [herd, group]);

  useFrame((_, rawDt) => {
    if (!herd || !zone) return;
    const dt = Math.min(rawDt, 0.1);
    const now = performance.now();
    if (scene) lastScene.current = scene;
    const clock = lastScene.current;
    if (!clock) return;
    const t = (now - clock.startsAt) / 1000;
    const leaving = !scene;
    const kissing = clock.kissAt !== null && now >= clock.kissAt && now < clock.kissAt + KISS_SECONDS * 1000;
    const beat = pulseDuration(FABLE) / 2;
    let anyone = false;

    herd.forEach((member, i) => {
      const { rig, from, spot, seed } = member;
      const g = rig.group;
      const walked = (t - member.startAt) * WALK_SPEED;
      const distance = Math.hypot(spot.x - from.x, spot.z - from.z);

      if (leaving) {
        // Solo se van los que ya habían salido del bosque.
        if (!g.visible && !member.flee) return;
        // Se van juntos, cada grupito a su tiempo.
        if (!member.flee) member.flee = { x: g.position.x, z: g.position.z, at: now + seeded(member.group + 120) * 700 + seeded(i) * 150, run: 0, opacity: member.opacity };
        const flee = member.flee;
        if (now < flee.at) {
          anyone = true;
          return;
        }
        // De espaldas al claro, corriendo.
        const out = Math.atan2(flee.x - zone.x, flee.z - zone.z);
        g.rotation.y += shortestAngle(out - g.rotation.y) * (1 - Math.exp(-10 * dt));
        flee.run += RUN_SPEED * dt;
        const x = flee.x + Math.sin(out) * flee.run;
        const z = flee.z + Math.cos(out) * flee.run;
        g.position.set(x, 0, z);
        animate(rig, flee.run, seed);
        // Corriendo, se desvanecen.
        const gone = Math.min(1, Math.max(0, (flee.run / RUN_SPEED - FADE_OUT_AFTER) / FADE_OUT));
        member.fade(flee.opacity * (1 - gone));
        if (gone < 1) anyone = true;
        return;
      }

      anyone = true;
      if (walked <= 0) {
        member.opacity = 0;
        member.fade(0);
        return;
      }
      // Van apareciendo mientras salen de entre los árboles.
      member.opacity = smooth(Math.min(1, (t - member.startAt) / FADE_IN));
      member.fade(member.opacity);
      if (walked < distance) {
        // Saliendo del bosque, hacia su lugar.
        const u = walked / distance;
        g.position.set(from.x + (spot.x - from.x) * u, 0, from.z + (spot.z - from.z) * u);
        g.rotation.y = Math.atan2(spot.x - from.x, spot.z - from.z);
        animate(rig, walked, seed);
        return;
      }
      // Ya en su lugar: se dan vuelta hacia la pareja y se mecen con la música.
      g.position.set(spot.x, 0, spot.z);
      const look = Math.atan2(zone.x - spot.x, zone.z - spot.z);
      g.rotation.y += shortestAngle(look - g.rotation.y) * (1 - Math.exp(-3 * dt));
      animate(rig, 0, seed);
      rig.body.rotation.z = Math.sin((t / beat) * Math.PI + seed) * 0.07;
      if (rig.wag) rig.wag.rotation.z = Math.sin(t * 2.2 + seed) * 0.15;
      // Con el beso, saltitos de alegría.
      if (kissing) rig.body.position.y = Math.abs(Math.sin(t * 6 + seed)) * 0.06;
    });

    // Ya se fueron todos: la manada se desarma.
    if (leaving && !anyone) setHerd(null);
  });

  return <primitive object={group} />;
}
