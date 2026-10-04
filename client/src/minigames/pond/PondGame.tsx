import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  Box3,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  RingGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import {
  FLOWERS,
  GhostTrack,
  PADS,
  POND,
  contact,
  layoutAt,
  padAt,
  pondBody,
  pondFinish,
  pondProgress,
  pondRoundAt,
  pondRounds,
  resumeBody,
  squashed,
  stepBody,
  sunkAmount,
  type Flower,
  type PondBody,
  type PondInput,
  type PondRound,
  type PondView,
} from '@shared/minigames/pond.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { bush, lilyPad, reeds, rock, roundTree } from '../../garden/assets';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import { snapshotObject } from '../snapshot';
import type { MinigameContext } from '../types';
import { Particles, Ripples } from './effects';
import { FLOWER_INFO, makeFlower } from './flowers';

// Un estanque en el jardín, visto de frente y desde arriba: los siete nenúfares en el medio y la rana
// jueza atrás, sobre una piedra, con su bandera.
const LOOK_AT = new Vector3(0, 0, -0.7);
const VIEW_DIR = new Vector3(0, 1.0, 0.72).normalize();
const VISIBLE_WIDTH = 5.1;
const REPORT_EVERY_MS = 50;
const FROG_Z = -2.95;
const WATER_Y = -0.05;
const SINK_DEPTH = 0.45;
const CLOUDS = { x: [-16, 16], y: [5, 10], z: [-34, -20], count: 8 } as const;
const LEAF = '#5aa84a';
const TINT = new Color();
// La musiquita: una vuelta de 16 corcheas (Hz; 0 = silencio) y el bajo; cada ronda un poco más rápida.
const MUSIC = {
  tune: [523, 0, 659, 784, 0, 659, 523, 0, 587, 0, 698, 880, 0, 784, 659, 0],
  bass: [131, 0, 0, 0, 196, 0, 0, 0, 147, 0, 0, 0, 196, 0, 0, 0],
  step: 0.17,
  speedup: 0.004,
  fastest: 0.125,
} as const;

const KEYS: Record<Seat, { up: string; down: string; left: string; right: string; jump: string[] }> = {
  0: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', jump: ['Space'] },
  1: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', jump: ['Enter', 'ShiftRight'] },
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

type Previews = Partial<Record<Flower, string>>;

export function PondGame({ ctx }: { ctx: MinigameContext }) {
  const rounds = useMemo(() => pondRounds(ctx.seed), [ctx.seed]);
  const bodies = useMemo(() => {
    const pair = [pondBody(0), pondBody(1)] as const;
    for (const seat of ctx.local) if (ctx.resume[seat]) resumeBody(pair[seat], ctx.resume[seat]!);
    return pair;
  }, [ctx]);
  const inputs = useRef<[PondInput, PondInput]>([
    { x: 0, z: 0, jumpAt: -1e9 },
    { x: 0, z: 0, jumpAt: -1e9 },
  ]);
  const [previews, setPreviews] = useState<Previews>({});
  if (import.meta.env.DEV) (window as unknown as { __pond: unknown }).__pond = { rounds, bodies, now: ctx.now, inputs };

  const jump = (seat: Seat) => {
    if (ctx.local.includes(seat)) inputs.current[seat].jumpAt = ctx.now();
  };

  // Teclado: sin servidor, él con WASD y espacio, ella con las flechas y Enter; en red, cualquiera.
  useEffect(() => {
    const held = new Set<string>();
    const update = () => {
      for (const seat of ctx.local) {
        const maps = ctx.local.length === 1 ? [KEYS[0], KEYS[1]] : [KEYS[seat]];
        const on = (key: 'up' | 'down' | 'left' | 'right') => maps.some((m) => held.has(m[key]));
        const x = (on('right') ? 1 : 0) - (on('left') ? 1 : 0);
        const z = (on('down') ? 1 : 0) - (on('up') ? 1 : 0);
        if (x || z || keyboardDriven.current[seat]) {
          inputs.current[seat].x = x;
          inputs.current[seat].z = z;
          keyboardDriven.current[seat] = x !== 0 || z !== 0;
        }
      }
    };
    const down = (event: KeyboardEvent) => {
      const seat = ctx.local.find((s) => (ctx.local.length === 1 ? [KEYS[0], KEYS[1]] : [KEYS[s]]).some((m) => Object.values(m).flat().includes(event.code)));
      if (seat === undefined) return;
      event.preventDefault();
      const maps = ctx.local.length === 1 ? [KEYS[0], KEYS[1]] : [KEYS[seat]];
      if (!event.repeat && maps.some((m) => m.jump.includes(event.code))) jump(seat);
      held.add(event.code);
      update();
    };
    const up = (event: KeyboardEvent) => {
      held.delete(event.code);
      update();
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx]);
  const keyboardDriven = useRef<[boolean, boolean]>([false, false]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 40, near: 0.1, far: 150, position: [0, 8, 8] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <PondScene ctx={ctx} rounds={rounds} bodies={bodies} inputs={inputs} onPreviews={setPreviews} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} rounds={rounds} bodies={bodies} previews={previews} />
      <Controls ctx={ctx} inputs={inputs} onJump={jump} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  rounds: PondRound[];
  bodies: readonly [PondBody, PondBody];
  inputs: React.RefObject<[PondInput, PondInput]>;
  onPreviews: (previews: Previews) => void;
};

// Lo que hace falta para dibujar a cada uno, sea propio o fantasma.
type Shown = PondView;

function PondScene({ ctx, rounds, bodies, inputs, onPreviews }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(
    () =>
      [el, ella].map((gltf) => {
        const raw = new Box3().setFromObject(gltf.scene);
        const chibi = new Chibi(gltf, POND.height / (raw.max.y - raw.min.y));
        chibi.root.userData.scale = chibi.root.scale.x;
        return chibi;
      }) as [Chibi, Chibi],
    [el, ella],
  );
  const gl = useThree((s) => s.gl);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);

  const mats = useMemo(
    () => ({
      water: new MeshLambertMaterial({ color: '#4f9fd0', transparent: true, opacity: 0.88 }),
      deep: new MeshLambertMaterial({ color: '#3a7fb0' }),
      grass: new MeshLambertMaterial({ color: '#8cc46a', flatShading: true }),
      shore: new MeshLambertMaterial({ color: '#c9b27c', flatShading: true }),
      padDark: new MeshLambertMaterial({ color: '#3f8a3a', flatShading: true }),
      garden: new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#6f8a4a' }),
      frog: new MeshLambertMaterial({ color: '#6cbf4a', flatShading: true }),
      belly: new MeshLambertMaterial({ color: '#d9ef9a', flatShading: true }),
      white: new MeshLambertMaterial({ color: '#ffffff' }),
      black: new MeshLambertMaterial({ color: '#1d1a22' }),
      pole: new MeshLambertMaterial({ color: '#8a6a4a', flatShading: true }),
      cloth: new MeshLambertMaterial({ color: '#fff8ea', flatShading: true, side: DoubleSide }),
      duck: new MeshLambertMaterial({ color: '#ffd23f', flatShading: true }),
      beak: new MeshLambertMaterial({ color: '#ff9a2e', flatShading: true }),
      foam: new MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.8 }),
      shadow: new MeshBasicMaterial({ color: '#1d2a1a', transparent: true, opacity: 0.28, depthWrite: false }),
      marker: new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, opacity: 0.85, depthWrite: false }),
      dizzy: new MeshBasicMaterial({ color: '#ffe066' }),
    }),
    [],
  );

  // Los nenúfares: un hexágono del color de la flor (el borde) y encima la hoja verde, con su flor. Nada
  // marca cuál se salva: eso lo dicen solo la rana y el cartel.
  const pads = useMemo(
    () =>
      PADS.map((spot) => {
        const group = new Group();
        const tilt = new Group();
        const rimMaterial = new MeshLambertMaterial({ color: '#ffffff', flatShading: true });
        const rim = new Mesh(new CylinderGeometry(POND.radius * 0.99, POND.radius * 0.95, 0.08, 6), rimMaterial);
        rim.position.y = -0.05;
        const leafMaterial = new MeshLambertMaterial({ color: LEAF, flatShading: true });
        const leaf = new Mesh(new CylinderGeometry(POND.radius * 0.86, POND.radius * 0.86, 0.04, 6), leafMaterial);
        leaf.position.y = -0.005;
        // Las venas de la hoja, del centro a cada punta.
        for (let i = 0; i < 6; i++) {
          const vein = new Mesh(new PlaneGeometry(0.025, POND.radius * 0.8), mats.padDark);
          vein.rotation.x = -Math.PI / 2;
          vein.rotation.z = (i / 6) * Math.PI * 2;
          vein.position.set(Math.sin((i / 6) * Math.PI * 2) * POND.radius * 0.4, 0.017, Math.cos((i / 6) * Math.PI * 2) * POND.radius * 0.4);
          leaf.add(vein);
        }
        const slot = new Group();
        slot.position.set(0, 0.02, -POND.radius * 0.3);
        tilt.add(rim, leaf, slot);
        group.add(tilt);
        group.position.set(spot.x, 0, spot.z);
        return { group, tilt, rim, rimMaterial, leafMaterial, slot, flower: null as Flower | null };
      }),
    [mats],
  );
  const flowers = useMemo(() => Object.fromEntries(FLOWERS.map((kind) => [kind, makeFlower(kind)])) as Record<Flower, Group>, []);

  // La rana jueza, sobre su piedra: parpadea, sigue con los ojos al propio, infla el buche al croar y
  // levanta la bandera (del color de la flor pedida, flameando).
  const frog = useMemo(() => {
    const group = new Group();
    const body = new Group();
    const torso = new Mesh(new SphereGeometry(1, 12, 9), mats.frog);
    torso.scale.set(0.42, 0.32, 0.36);
    torso.position.y = 0.3;
    const belly = new Mesh(new SphereGeometry(1, 10, 8), mats.belly);
    belly.scale.set(0.3, 0.24, 0.12);
    belly.position.set(0, 0.26, 0.27);
    const head = new Group();
    head.position.y = 0.55;
    const skull = new Mesh(new SphereGeometry(1, 12, 9), mats.frog);
    skull.scale.set(0.36, 0.22, 0.3);
    head.add(skull);
    const whites: Mesh[] = [];
    const pupils: Mesh[] = [];
    for (const side of [-1, 1]) {
      const eye = new Mesh(new SphereGeometry(0.11, 10, 8), mats.frog);
      eye.position.set(side * 0.19, 0.16, 0.06);
      const white = new Mesh(new SphereGeometry(0.085, 10, 8), mats.white);
      white.position.set(0, 0.01, 0.045);
      const pupil = new Mesh(new SphereGeometry(0.045, 8, 6), mats.black);
      pupil.position.set(0, 0.01, 0.12);
      eye.add(white, pupil);
      head.add(eye);
      whites.push(white);
      pupils.push(pupil);
    }
    const mouth = new Mesh(new TorusGeometry(0.2, 0.015, 4, 12, Math.PI), mats.black);
    mouth.rotation.set(0, 0, Math.PI);
    mouth.position.set(0, -0.03, 0.25);
    mouth.scale.set(1, 0.45, 1);
    head.add(mouth);
    // El buche: se infla al croar.
    const sac = new Mesh(new SphereGeometry(0.14, 10, 8), mats.belly);
    sac.position.set(0, -0.13, 0.2);
    head.add(sac);
    for (const side of [-1, 1]) {
      const leg = new Mesh(new SphereGeometry(1, 8, 6), mats.frog);
      leg.scale.set(0.16, 0.12, 0.24);
      leg.position.set(side * 0.34, 0.1, 0.05);
      body.add(leg);
    }
    body.add(torso, belly, head);
    // El brazo con la bandera: gira desde el hombro derecho; abajo, la bandera queda detrás de la rana.
    const arm = new Group();
    arm.position.set(0.36, 0.38, 0);
    const limb = new Mesh(new CylinderGeometry(0.05, 0.05, 0.3, 6), mats.frog);
    limb.position.y = 0.15;
    const pole = new Mesh(new CylinderGeometry(0.022, 0.022, 1.0, 6), mats.pole);
    pole.position.set(0.02, 0.55, 0);
    const knob = new Mesh(new SphereGeometry(0.045, 8, 6), mats.duck);
    knob.position.set(0.02, 1.07, 0);
    // La tela cuelga del asta: gira sobre su borde izquierdo para flamear.
    const flag = new Group();
    flag.position.set(0.03, 0.85, 0);
    const cloth = new Mesh(new PlaneGeometry(0.62, 0.46), mats.cloth);
    cloth.position.set(0.31, 0, 0.01);
    flag.add(cloth);
    const banners = Object.fromEntries(
      FLOWERS.map((kind) => {
        const mini = makeFlower(kind);
        mini.scale.setScalar(0.85);
        mini.rotation.x = Math.PI / 2;
        mini.position.set(0.31, 0, 0.05);
        mini.visible = false;
        flag.add(mini);
        return [kind, mini];
      }),
    ) as Record<Flower, Group>;
    arm.add(limb, pole, knob, flag);
    body.add(arm);
    const stone = new Mesh(rock(createRandom('pond-frog-rock')), mats.garden);
    stone.scale.set(1.9, 1.3, 1.6);
    group.add(stone);
    body.position.y = 0.3;
    group.add(body);
    group.position.set(0, WATER_Y, FROG_Z);
    return { group, body, head, arm, flag, banners, whites, pupils, sac };
  }, [mats]);

  // El estanque y el jardín alrededor.
  const scenery = useMemo(() => {
    const group = new Group();
    const random = createRandom('pond-garden');
    const add = (geometry: ReturnType<typeof bush>, x: number, z: number, scale: number, y = 0) => {
      const mesh = new Mesh(geometry, mats.garden);
      mesh.position.set(x, y, z);
      mesh.rotation.y = random() * Math.PI * 2;
      mesh.scale.setScalar(scale);
      group.add(mesh);
    };
    const trees = [roundTree(random), roundTree(random)];
    const bushes = [bush(random, false), bush(random, true)];
    const reedGeometry = reeds(random);
    const lilies = [lilyPad(random, false), lilyPad(random, true)];
    for (let i = 0; i < 10; i++) add(trees[i % 2], -9 + i * 2 + random() * 0.8, -9 - random() * 3, 1 + random() * 0.3);
    for (let i = 0; i < 12; i++) {
      const angle = Math.PI * (0.05 + (i / 11) * 0.9) + Math.PI;
      add(bushes[i % 2], Math.cos(angle) * (6.6 + random()), Math.sin(angle) * (6 + random()) - 0.6, 0.8 + random() * 0.4);
    }
    for (let i = 0; i < 16; i++) {
      const angle = random() * Math.PI * 2;
      add(reedGeometry, Math.cos(angle) * (5.2 + random() * 0.6), Math.sin(angle) * (4.6 + random() * 0.6) - 0.6, 0.9 + random() * 0.4, WATER_Y);
    }
    for (let i = 0; i < 14; i++) {
      const angle = random() * Math.PI * 2;
      const r = 3.6 + random() * 1.2;
      const x = Math.cos(angle) * r * 1.1;
      const z = Math.sin(angle) * r - 0.6;
      if (Math.abs(x) < 1.2 && z < -2.4) continue;
      add(lilies[i % 2], x, z, 1 + random() * 0.6, WATER_Y - 0.01);
    }
    return group;
  }, [mats]);

  // El flotador de patito para quien cae; la sombra de cada uno (para medir el salto) y la marca del propio.
  const ducks = useMemo(
    () =>
      [0, 1].map(() => {
        const group = new Group();
        const ring = new Mesh(new TorusGeometry(0.2, 0.065, 6, 16), mats.duck);
        ring.rotation.x = Math.PI / 2;
        const head = new Mesh(new SphereGeometry(0.085, 10, 8), mats.duck);
        head.position.set(0, 0.1, 0.22);
        const beak = new Mesh(new ConeGeometry(0.035, 0.08, 6), mats.beak);
        beak.rotation.x = Math.PI / 2;
        beak.position.set(0, 0.09, 0.32);
        const tail = new Mesh(new ConeGeometry(0.05, 0.1, 5), mats.duck);
        tail.rotation.x = -Math.PI / 3;
        tail.position.set(0, 0.07, -0.25);
        group.add(ring, head, beak, tail);
        for (const side of [-1, 1]) {
          const eye = new Mesh(new SphereGeometry(0.015, 6, 4), mats.black);
          eye.position.set(side * 0.045, 0.13, 0.29);
          group.add(eye);
        }
        group.visible = false;
        return group;
      }),
    [mats],
  );
  const shadows = useMemo(
    () =>
      [0, 1].map(() => {
        const mesh = new Mesh(new CircleGeometry(0.26, 16).rotateX(-Math.PI / 2), mats.shadow);
        mesh.renderOrder = 3;
        return mesh;
      }),
    [mats],
  );
  const marker = useMemo(() => {
    const mesh = new Mesh(new RingGeometry(0.3, 0.37, 24).rotateX(-Math.PI / 2), mats.marker);
    mesh.renderOrder = 3;
    return mesh;
  }, [mats]);
  // Estrellitas que giran sobre la cabeza del aplastado.
  const dizzy = useMemo(
    () =>
      [0, 1].map(() => {
        const group = new Group();
        for (let i = 0; i < 3; i++) {
          const star = new Mesh(new OctahedronGeometry(0.05, 0), mats.dizzy);
          group.add(star);
        }
        group.visible = false;
        return group;
      }),
    [mats],
  );
  const particles = useMemo(() => new Particles(), []);
  const ripples = useMemo(() => new Ripples(28, WATER_Y + 0.012), []);

  // Fotos de las flores para el cartel (tienen que sacarse después de montar, con el renderer listo).
  useEffect(() => {
    const shots: Previews = {};
    for (const kind of FLOWERS) {
      const model = makeFlower(kind);
      shots[kind] = snapshotObject(gl, model, { size: 128, from: new Vector3(0, 0.95, 0.55), at: new Vector3(0, 0.02, 0), fov: 30 });
    }
    onPreviews(shots);
  }, [gl, onPreviews]);

  const tracks = useMemo(() => [new GhostTrack(), new GhostTrack()] as const, []);
  const lastData = useRef<[number[] | null, number[] | null]>([null, null]);
  const finished = useRef<[boolean, boolean]>([ctx.resume[0]?.[9] !== undefined && ctx.resume[0][9] >= 0, ctx.resume[1]?.[9] !== undefined && ctx.resume[1][9] >= 0]);
  // Cuando la partida se decidió en este teléfono, el estanque se queda quieto ahí.
  const frozenAt = useRef<number | null>(null);
  const lastReport = useRef(0);
  const frames = useRef(0);
  const walk = useRef([0, 0]);
  const splashes = useRef<[number | null, number | null]>([null, null]);
  const plafAt = useRef<[number, number]>([-1e9, -1e9]);
  const plafTags = useRef<(HTMLDivElement | null)[]>([null, null]);
  // Para el estirón al saltar y el aplastón al caer; y el último aplastado visto de cada uno.
  const air = useRef<[boolean, boolean]>([false, false]);
  const landedAt = useRef<[number, number]>([-1e9, -1e9]);
  const lastSquash = useRef<[number, number]>([-1e9, -1e9]);
  const shake = useRef({ until: 0, strength: 0 });
  const view = useRef({ x: LOOK_AT.x, z: LOOK_AT.z, zoom: 1 });
  const foams = useMemo(() => [0, 1].map(() => new Mesh(new TorusGeometry(0.3, 0.035, 4, 18), mats.foam)), [mats]);
  const cue = useRef({ round: -1, drumHit: 0, called: -1, wobbled: -1, sunk: -1, note: 0, fish: 2, over: false });

  useEffect(() => {
    foams.forEach((foam) => {
      foam.rotation.x = Math.PI / 2;
      foam.visible = false;
    });
  }, [foams]);

  const jolt = (strength: number, seconds = 0.25) => {
    shake.current = { until: performance.now() + seconds * 1000, strength };
  };

  useFrame((_, rawDt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const dt = Math.min(rawDt, 0.05);
    const now = ctx.now();
    const time = frozenAt.current ?? now;
    const playing = now >= 0 && frozenAt.current === null;
    const both = ctx.local.length === 2;
    const wall = performance.now();

    // Lo del otro teléfono: cada muestra nueva, a su pista.
    for (const seat of [0, 1] as const) {
      if (ctx.local.includes(seat)) continue;
      const data = ctx.remote.data[seat];
      if (data && data !== lastData.current[seat]) {
        lastData.current[seat] = data;
        tracks[seat].push(data);
      }
    }
    const shown: [Shown | null, Shown | null] = [null, null];
    for (const seat of [0, 1] as const) {
      if (ctx.local.includes(seat)) shown[seat] = { ...bodies[seat], t: now };
      // Mientras no llega nada del otro, se lo muestra quieto en su nenúfar de salida.
      else shown[seat] = tracks[seat].view(now) ?? { ...pondBody(seat), t: now };
    }

    // El propio: se mueve, se cae y recibe lo que le hace el otro (tal como se ve acá).
    for (const seat of ctx.local) {
      const body = bodies[seat];
      if (!playing || finished.current[seat]) continue;
      const input = inputs.current[seat];
      const before = body.jumpedAt;
      stepBody(body, input, rounds, now, dt);
      if (body.jumpedAt !== before) ctx.sfx.boing();
      const other = (seat === 0 ? 1 : 0) as Seat;
      const seen: PondView | null = both ? { ...bodies[other], t: now } : shown[other];
      const ghostly = !both && ctx.remote.stale(other);
      if (seen && !ghostly) {
        const event = contact(body, seen, now, dt);
        const head = { x: body.x, y: POND.height, z: body.z };
        if (event === 'stomped') {
          ctx.sfx.squeak();
          ctx.sfx.bonk();
          plafAt.current[seat] = wall;
          particles.burst('star', head, 9, 1.8, 2.2, 0.55, 0.05);
          jolt(0.1);
        } else if (event === 'bounced') {
          ctx.sfx.boing();
          plafAt.current[other] = wall;
          particles.burst('star', { x: seen.x, y: POND.height, z: seen.z }, 9, 1.8, 2.2, 0.55, 0.05);
          jolt(0.06);
        } else if (event === 'bumped') {
          particles.burst('star', { x: (body.x + seen.x) / 2, y: POND.height * 0.5, z: (body.z + seen.z) / 2 }, 5, 1.4, 1.2, 0.35, 0.035);
          jolt(0.04, 0.15);
        }
      }
      shown[seat] = { ...body, t: now };
    }

    // Quién terminó: el que cae, al caer; el que sigue en pie, en cuanto sabe que el otro cayó (o al tope).
    for (const seat of ctx.local) {
      if (finished.current[seat]) continue;
      const body = bodies[seat];
      const other = (seat === 0 ? 1 : 0) as Seat;
      const otherFall = both ? bodies[other].fallAt : (tracks[other].latest?.fallAt ?? null);
      if (body.fallAt !== null) {
        finished.current[seat] = true;
        ctx.finish(seat, pondFinish(rounds, body.fallAt, now));
      } else if (now >= ctx.limitSeconds || ctx.stopped() || (otherFall !== null && now >= otherFall)) {
        finished.current[seat] = true;
        ctx.finish(seat, pondFinish(rounds, null, Math.min(now, ctx.limitSeconds)));
      }
    }
    if (frozenAt.current === null && ctx.local.some((seat) => finished.current[seat])) frozenAt.current = now;

    // Lo propio, para el otro teléfono (sigue mandándose al terminar: así ve la última posición).
    if (wall - lastReport.current > REPORT_EVERY_MS && now >= 0) {
      lastReport.current = wall;
      for (const seat of ctx.local) ctx.report(seat, pondProgress(bodies[seat], now));
    }

    // Los nenúfares: tiemblan, se hunden y vuelven; las flores se cambian de lugar bajo
    // el agua.
    const round = pondRoundAt(rounds, time);
    const layout = layoutAt(rounds, time);
    const c = cue.current;
    pads.forEach((pad, i) => {
      const kind = layout[i];
      if (pad.flower !== kind) {
        pad.flower = kind;
        pad.slot.clear();
        pad.slot.add(flowers[kind]);
        pad.rimMaterial.color.set(FLOWER_INFO[kind].color);
      }
      const sunk = sunkAmount(rounds, i, time);
      const doomed = round.layout[i] !== round.safe;
      const shaking = doomed && time >= round.sinkAt - POND.wobble && time < round.sinkAt ? (time - (round.sinkAt - POND.wobble)) / POND.wobble : 0;
      pad.group.position.y = -SINK_DEPTH * easeOut(sunk) + Math.sin(time * 47 + i) * 0.015 * shaking;
      pad.tilt.rotation.z = Math.sin(time * 31 + i * 2) * 0.06 * shaking;
      pad.tilt.rotation.x = Math.cos(time * 27 + i) * 0.05 * shaking;
    });

    // El ritmo: redoble, croac con la bandera, traqueteo antes de hundirse, el glub con burbujas y ondas,
    // y una musiquita que va más rápido cada ronda (se calla con el redoble).
    if (playing) {
      if (c.round !== round.index) {
        c.round = round.index;
        c.drumHit = round.startAt + 0.2;
      }
      while (now >= c.drumHit && c.drumHit < round.callAt - 0.05) {
        const k = (c.drumHit - round.startAt) / POND.drum;
        ctx.sfx.drum('shime', 0, 0.12 + 0.25 * k, 1 + 0.2 * k);
        c.drumHit += 0.08;
      }
      if (now >= round.callAt && c.called !== round.index) {
        c.called = round.index;
        ctx.sfx.croak();
        ctx.sfx.pop();
      }
      if (now >= round.sinkAt - POND.wobble && c.wobbled !== round.index) {
        c.wobbled = round.index;
        ctx.sfx.rattle();
      }
      if (now >= round.sinkAt && c.sunk !== round.index) {
        c.sunk = round.index;
        ctx.sfx.glub();
        round.layout.forEach((kind, i) => {
          if (kind === round.safe) return;
          ripples.spawn(PADS[i].x, PADS[i].z, 1.3, 1.2, 0.1);
          for (let b = 0; b < 4; b++) particles.spawn('bubble', { x: PADS[i].x + (Math.random() - 0.5) * 0.9, y: WATER_Y, z: PADS[i].z + (Math.random() - 0.5) * 0.9 }, [0, 0.4, 0], 0.5 + Math.random() * 0.5, 0.03 + Math.random() * 0.03);
        });
      }
      const step = Math.max(MUSIC.fastest, MUSIC.step - MUSIC.speedup * round.index);
      if (c.note < now - 1) c.note = now;
      while (now >= c.note) {
        const drumming = c.note >= round.startAt && c.note < round.callAt;
        const beat = Math.round(c.note / step);
        if (!drumming) {
          const ducked = c.note >= round.sinkAt && c.note < round.sinkAt + 0.6 ? 0.45 : 1;
          const tune = MUSIC.tune[beat % MUSIC.tune.length];
          const bass = MUSIC.bass[beat % MUSIC.bass.length];
          if (tune) ctx.sfx.pluck(tune, 0, 0.05 * ducked);
          if (bass) ctx.sfx.bass(bass, 0, 0.07 * ducked, 0.2);
        }
        c.note += step;
      }
    }

    // La rana: salta con el redoble, infla el buche al croar, levanta la bandera y la hace flamear, parpadea
    // y mira al propio. Al final, festeja con un saltito.
    const outcome = ctx.outcome();
    const drumming = time >= round.startAt && time < round.callAt;
    const raised = time >= round.callAt && time < round.riseAt - 0.3 ? easeOut(clamp01((time - round.callAt) / 0.18)) : time >= round.riseAt - 0.3 ? 1 - clamp01((time - round.riseAt + 0.3) / 0.3) : 0;
    const croak = time >= round.callAt && time < round.callAt + 0.45 ? Math.sin(((time - round.callAt) / 0.45) * Math.PI) : 0;
    const hop = outcome?.complete ? Math.abs(Math.sin(wall / 180)) * 0.12 : drumming ? Math.abs(Math.sin(time * 18)) * 0.05 : 0;
    frog.body.position.y = 0.3 + hop + Math.sin(time * 2) * 0.01;
    frog.arm.rotation.z = 2.3 - 2.3 * raised;
    frog.arm.rotation.x = -0.25 * (1 - raised);
    frog.flag.rotation.y = raised > 0 ? Math.sin(wall / 160) * 0.25 : 0;
    frog.head.rotation.z = drumming ? Math.sin(time * 9) * 0.08 : 0;
    frog.sac.scale.setScalar(1 + 1.1 * croak + (drumming ? 0.15 * Math.abs(Math.sin(time * 18)) : 0));
    const blink = wall % 3700 < 120 ? 0.12 : 1;
    frog.whites.forEach((white) => (white.scale.y = blink));
    const watched = shown[ctx.local[0]];
    frog.pupils.forEach((pupil) => {
      pupil.visible = blink > 0.5;
      if (watched) pupil.position.x = Math.max(-0.035, Math.min(0.035, watched.x * 0.015));
    });
    FLOWERS.forEach((kind) => (frog.banners[kind].visible = raised > 0.05 && kind === round.safe));
    frog.flag.visible = raised > 0.05;
    mats.cloth.color.set('#fff8ea').lerp(TINT.set(FLOWER_INFO[round.safe].color), 0.3);

    // Los chibis.
    for (const seat of [0, 1] as const) {
      const chibi = chibis[seat];
      const state = shown[seat];
      if (!state) continue;
      const local = ctx.local.includes(seat);
      chibi.setGhost(!local && ctx.remote.stale(seat) && outcome === null ? 1 : 0);
      const at = state.t;
      const speed = Math.hypot(state.vx, state.vz);
      walk.current[seat] += speed * dt * 5.2;
      chibi.reset();
      const scale = chibi.root.userData.scale as number;
      chibi.root.scale.setScalar(scale);
      let y = state.y;
      const fell = state.fallAt !== null && at >= state.fallAt;
      const won = outcome?.complete && (outcome.winner === seat || outcome.winner === null) && !fell;
      const duck = ducks[seat];
      if (fell) {
        const since = at - state.fallAt!;
        if (splashes.current[seat] === null) {
          splashes.current[seat] = wall;
          ctx.sfx.splash();
          particles.burst('drop', { x: state.x, y: 0, z: state.z }, 18, 1.5, 3.6, 0.9, 0.04);
          ripples.spawn(state.x, state.z, 1.4, 1.3);
          ripples.spawn(state.x, state.z, 0.9, 1.1, 0.25);
          if (local) jolt(0.12, 0.3);
        }
        y = WATER_Y - 0.5 * POND.height * easeOut(clamp01(since / 0.35)) + Math.sin(wall / 330 + seat) * 0.03;
        poseSwimming(chibi, wall, outcome?.complete === true);
        duck.visible = since > 0.25;
        duck.position.set(state.x, WATER_Y + 0.03 + Math.sin(wall / 330 + seat) * 0.03, state.z);
        duck.rotation.y = state.yaw + Math.sin(wall / 700) * 0.3;
        duck.scale.setScalar(easeOut(clamp01((since - 0.25) / 0.25)) * 1.2);
      } else {
        duck.visible = false;
        if (won) y += chibi.celebrate(wall);
        else if (outcome?.complete) chibi.sulk(wall);
        else if (state.y > 0.02) poseJumping(chibi);
        else poseWalking(chibi, walk.current[seat], Math.min(1, speed / POND.speed), wall);
      }

      // Estirón en el aire, aplastón al aterrizar (con polvito).
      const flying = state.y > 0.02 && !fell;
      if (air.current[seat] && !flying && !fell) {
        landedAt.current[seat] = wall;
        particles.burst('dust', { x: state.x, y: 0.03, z: state.z }, 6, 0.9, 0.3, 0.4, 0.05);
      }
      air.current[seat] = flying;
      const land = clamp01((wall - landedAt.current[seat]) / 160);
      const stretch = flying ? 1 + 0.08 * clamp01(state.vy / POND.jump) : 1 - 0.12 * Math.sin(land * Math.PI);
      // Aplastado: como un panqueque que se va inflando de nuevo, con estrellitas girando encima.
      const flat = squashed(state, at) && !fell ? 1 - clamp01((at - state.squashedAt - POND.squash + 0.3) / 0.3) : 0;
      if (state.squashedAt !== lastSquash.current[seat]) {
        if (!local && state.squashedAt > lastSquash.current[seat] && state.squashedAt > -1e8) {
          ctx.sfx.squeak();
          plafAt.current[seat] = wall;
        }
        lastSquash.current[seat] = state.squashedAt;
      }
      const sx = 1 + 0.35 * flat + (1 - stretch) * 0.5;
      chibi.root.scale.set(scale * sx, scale * (1 - 0.5 * flat) * stretch, scale * sx);
      chibi.root.position.set(state.x, y, state.z);
      chibi.root.rotation.y = won || outcome?.complete ? 0 : state.yaw;
      const stars = dizzy[seat];
      stars.visible = flat > 0.05;
      if (stars.visible) {
        stars.position.set(state.x, POND.height * 0.62, state.z);
        stars.children.forEach((star, i) => {
          const angle = wall / 220 + (i / 3) * Math.PI * 2;
          star.position.set(Math.cos(angle) * 0.24, Math.sin(angle * 2) * 0.03, Math.sin(angle) * 0.24);
          star.rotation.y = angle * 2;
        });
      }

      // La sombra (más chica cuanto más alto) y, bajo el propio, un aro de su color.
      const pad = padAt(state.x, state.z);
      const ground = pad === -1 || fell ? null : pads[pad].group.position.y + 0.012;
      const shadow = shadows[seat];
      shadow.visible = ground !== null;
      if (ground !== null) {
        shadow.position.set(state.x, ground, state.z);
        shadow.scale.setScalar(Math.max(0.4, 1 - state.y * 0.7) * (1 + 0.35 * flat));
      }
      if (local && !both) {
        marker.visible = ground !== null && !outcome;
        marker.position.set(state.x, (ground ?? 0) + 0.004, state.z);
        marker.scale.setScalar(1 + 0.06 * Math.sin(wall / 200));
      }

      // Espuma al caer.
      const foam = foams[seat];
      const splashAge = splashes.current[seat] === null ? 1 : (wall - splashes.current[seat]!) / 700;
      foam.visible = splashAge < 1;
      if (foam.visible) {
        foam.position.set(state.x, WATER_Y + 0.02, state.z);
        foam.scale.setScalar(0.6 + 2.2 * splashAge);
        (foam.material as MeshLambertMaterial).opacity = 0.85 * (1 - splashAge);
      }
      const tag = plafTags.current[seat];
      if (tag) {
        const age = (wall - plafAt.current[seat]) / 700;
        tag.style.opacity = age < 1 ? String(1 - age * age) : '0';
        tag.style.transform = `translateY(${-age * 18}px) scale(${1 + 0.3 * (1 - Math.min(1, age * 4))})`;
      }
    }
    if (both) marker.visible = false;

    // Peces que asoman: ondas sueltas por el estanque, lejos de los nenúfares.
    if (wall > c.fish) {
      c.fish = wall + 900 + Math.random() * 1600;
      const angle = Math.random() * Math.PI * 2;
      const r = 3.3 + Math.random() * 1.6;
      ripples.spawn(Math.cos(angle) * r * 1.1, Math.sin(angle) * r - 0.6, 0.45, 1.4);
    }
    particles.update(dt);
    ripples.update(dt);

    // La cámara: fija, todo el estanque a la vista y los dos por igual; al final se acerca al que ganó.
    // Tiembla un poco con los golpes y las caídas propias.
    const winner = outcome?.complete && outcome.winner !== null ? shown[outcome.winner] : null;
    const goal = winner ? { x: winner.x * 0.8, z: winner.z * 0.8 + 0.2, zoom: 0.62 } : { x: LOOK_AT.x, z: LOOK_AT.z, zoom: 1 };
    const follow = 1 - Math.exp(-2.5 * dt);
    view.current.x += (goal.x - view.current.x) * follow;
    view.current.z += (goal.z - view.current.z) * follow;
    view.current.zoom += (goal.zoom - view.current.zoom) * follow;
    const aspect = size.width / Math.max(1, size.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(7, VISIBLE_WIDTH / 2 / (halfHeight * aspect)) * view.current.zoom;
    const focus = new Vector3(view.current.x, LOOK_AT.y, view.current.z);
    camera.position.copy(focus).addScaledVector(VIEW_DIR, distance);
    const s = shake.current;
    if (wall < s.until) {
      const k = (s.until - wall) / 300;
      camera.position.x += (Math.random() - 0.5) * s.strength * k;
      camera.position.y += (Math.random() - 0.5) * s.strength * k;
    }
    camera.lookAt(focus);
  });

  return (
    <>
      <DaySky clouds={CLOUDS} />
      <ambientLight intensity={1.6} color="#fff2f2" />
      <directionalLight position={[3, 8, 5]} intensity={2.4} color="#fff1d6" />
      <mesh material={mats.grass} rotation-x={-Math.PI / 2} position={[0, -0.3, 0]}>
        <planeGeometry args={[80, 80]} />
      </mesh>
      <mesh material={mats.shore} rotation-x={-Math.PI / 2} position={[0, -0.12, -0.6]} scale={[1.12, 1, 1]}>
        <circleGeometry args={[6.1, 40]} />
      </mesh>
      <mesh material={mats.deep} rotation-x={-Math.PI / 2} position={[0, -0.6, -0.6]} scale={[1.1, 1, 1]}>
        <circleGeometry args={[5.9, 40]} />
      </mesh>
      <mesh material={mats.water} rotation-x={-Math.PI / 2} position={[0, WATER_Y, -0.6]} scale={[1.1, 1, 1]} renderOrder={1}>
        <circleGeometry args={[5.8, 40]} />
      </mesh>
      <primitive object={scenery} />
      <primitive object={frog.group} />
      {pads.map((pad, i) => (
        <primitive key={i} object={pad.group} />
      ))}
      <primitive object={particles.group} />
      <primitive object={ripples.group} />
      <primitive object={marker} />
      {([0, 1] as const).map((seat) => (
        <group key={seat}>
          <primitive object={ducks[seat]} />
          <primitive object={foams[seat]} />
          <primitive object={shadows[seat]} />
          <primitive object={dizzy[seat]} />
          <primitive object={chibis[seat].root} />
          <FollowTag chibi={chibis[seat]}>
            <div style={nameTag}>{name(seat)}</div>
            <div ref={(node) => void (plafTags.current[seat] = node)} style={plafTag}>
              ¡Plaf!
            </div>
          </FollowTag>
        </group>
      ))}
    </>
  );
}

// El cartelito con el nombre, siguiendo al chibi (sin heredar su escala de panqueque).
function FollowTag({ chibi, children }: { chibi: Chibi; children: React.ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    group.current?.position.set(chibi.root.position.x, Math.max(chibi.root.position.y, 0) + POND.height * 1.25, chibi.root.position.z);
  });
  return (
    <group ref={group}>
      <Html center zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
        <div style={tagStack}>{children}</div>
      </Html>
    </group>
  );
}

function poseWalking(chibi: Chibi, phase: number, amount: number, now: number) {
  const swing = Math.sin(phase) * 38 * amount;
  const breathe = Math.sin(now / 500) * 1.5 * (1 - amount);
  chibi.arm('Left', 72, swing, 12);
  chibi.arm('Right', 72, -swing, 12);
  chibi.turn('LeftUpperLeg', -swing);
  chibi.turn('RightUpperLeg', swing);
  chibi.turn('LeftLowerLeg', Math.max(0, -Math.sin(phase + 0.9)) * 40 * amount);
  chibi.turn('RightLowerLeg', Math.max(0, Math.sin(phase + 0.9)) * 40 * amount);
  chibi.turn('Spine', 6 * amount + breathe);
}

function poseJumping(chibi: Chibi) {
  chibi.arm('Left', -35, -15, 25);
  chibi.arm('Right', -35, -15, 25);
  chibi.turn('LeftUpperLeg', -45);
  chibi.turn('RightUpperLeg', -20);
  chibi.turn('LeftLowerLeg', 70);
  chibi.turn('RightLowerLeg', 40);
}

// En el agua, con el flotador de patito: chapotea con los brazos (triste si ya terminó).
function poseSwimming(chibi: Chibi, now: number, over: boolean) {
  const paddle = Math.sin(now / (over ? 400 : 110)) * (over ? 10 : 35);
  chibi.arm('Left', over ? 30 : -20, paddle, 30);
  chibi.arm('Right', over ? 30 : -20, -paddle, 30);
  chibi.turn('Head', over ? 18 : -8, 0, 0);
}

// Arriba: el título durante la cuenta, «Ronda N» con el redoble y la flor pedida con su tiempo.
function Hud({ ctx, rounds, bodies, previews }: { ctx: MinigameContext; rounds: PondRound[]; bodies: readonly [PondBody, PondBody]; previews: Previews }) {
  const [, setTick] = useState(0);
  const bar = useRef<HTMLDivElement>(null);
  useEffect(() => {
    let frame = 0;
    let last = '';
    const loop = () => {
      const now = ctx.now();
      const round = pondRoundAt(rounds, now);
      const phase = now < 0 ? 'intro' : now < round.callAt ? 'drum' : now < round.sinkAt ? 'call' : 'sunk';
      const fell = ctx.local.length === 1 && bodies[ctx.local[0]].fallAt !== null;
      const key = `${round.index}:${phase}:${fell}:${ctx.outcome() !== null}`;
      if (key !== last) {
        last = key;
        setTick((n) => n + 1);
      }
      if (bar.current && phase === 'call') {
        const left = round.sinkAt - now;
        bar.current.style.transform = `scaleX(${clamp01(left / (round.sinkAt - round.callAt))})`;
        // Lo último, en rojo y latiendo: ¡ya se hunden!
        bar.current.style.background = left < POND.wobble && Math.floor(left * 10) % 2 === 0 ? '#ff4d4d' : FLOWER_INFO[round.safe].color;
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [ctx, rounds, bodies]);

  const now = ctx.now();
  const round = pondRoundAt(rounds, now);
  if (ctx.outcome()) return null;
  const mine = ctx.local.length === 1 ? bodies[ctx.local[0]] : null;
  let top: React.ReactNode = null;
  if (now < 0)
    top = (
      <div key="intro" style={banner}>
        <div style={{ ...title, animation: POP }}>¡Al nenúfar!</div>
        <div style={hint}>Corre al nenúfar de la flor que levante la rana, antes de que los demás se hundan. Salta encima del otro para aplastarlo.</div>
        <div style={legend}>
          {FLOWERS.map((kind) => previews[kind] && <img key={kind} src={previews[kind]} alt={FLOWER_INFO[kind].name} style={legendImage} />)}
        </div>
      </div>
    );
  else if (now < round.callAt)
    top = (
      <div key={`drum${round.index}`} style={banner}>
        <div style={{ ...roundLabel, animation: POP }}>Ronda {round.index + 1}</div>
      </div>
    );
  else if (now < round.sinkAt) {
    const info = FLOWER_INFO[round.safe];
    const hurry = round.sinkAt - round.callAt < 1.8;
    top = (
      <div key={`call${round.index}`} style={banner}>
        <div style={{ ...callRow, animation: POP }}>
          {previews[round.safe] && <img src={previews[round.safe]} alt="" style={callImage} />}
          <span style={{ ...callName, color: info.color }}>¡{info.name}!</span>
        </div>
        <div style={barTrack}>
          <div ref={bar} style={{ ...barFill, background: info.color }} />
        </div>
        {hurry && <div style={hurryTag}>¡Rápido!</div>}
      </div>
    );
  }
  return (
    <>
      {top}
      {mine?.fallAt != null && <div style={splashText}>¡Al agua!</div>}
      <style>{HUD_KEYFRAMES}</style>
    </>
  );
}

const POP = 'pond-pop 380ms cubic-bezier(.2,.9,.3,1.4) both';
const HUD_KEYFRAMES = `
@keyframes pond-pop { 0% { transform: scale(0.4); opacity: 0 } 70% { transform: scale(1.1); opacity: 1 } 100% { transform: scale(1) } }
@keyframes pond-splash { 0% { transform: translateY(20px) scale(0.5); opacity: 0 } 25% { transform: translateY(0) scale(1.15); opacity: 1 } 80% { opacity: 1 } 100% { transform: translateY(-10px) scale(1); opacity: 0 } }
@keyframes pond-hurry { 0%, 100% { transform: scale(1) } 50% { transform: scale(1.12) } }
`;

const JOYSTICK_RADIUS = 46;

function Controls({ ctx, inputs, onJump }: { ctx: MinigameContext; inputs: React.RefObject<[PondInput, PondInput]>; onJump: (seat: Seat) => void }) {
  const seat = ctx.local[0];
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [pressed, setPressed] = useState(false);
  const track = (x: number, y: number) => {
    const rect = base.current!.getBoundingClientRect();
    const dx = x - (rect.left + rect.width / 2);
    const dy = y - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    const clamp = length > JOYSTICK_RADIUS ? JOYSTICK_RADIUS / length : 1;
    knob.current!.style.transform = `translate(${dx * clamp}px, ${dy * clamp}px)`;
    inputs.current[seat].x = (dx * clamp) / JOYSTICK_RADIUS;
    inputs.current[seat].z = (dy * clamp) / JOYSTICK_RADIUS;
  };
  const release = (id: number) => {
    if (id !== pointer.current) return;
    pointer.current = null;
    knob.current!.style.transform = '';
    inputs.current[seat].x = 0;
    inputs.current[seat].z = 0;
  };
  return (
    <>
      <div
        ref={base}
        style={joystickBase}
        onPointerDown={(e) => {
          pointer.current = e.pointerId;
          e.currentTarget.setPointerCapture(e.pointerId);
          track(e.clientX, e.clientY);
        }}
        onPointerMove={(e) => e.pointerId === pointer.current && track(e.clientX, e.clientY)}
        onPointerUp={(e) => release(e.pointerId)}
        onPointerCancel={(e) => release(e.pointerId)}
      >
        <div ref={knob} style={joystickKnob} />
      </div>
      <div
        role="button"
        style={jumpButton(pressed)}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setPressed(true);
          onJump(seat);
        }}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
      >
        Saltar
      </div>
    </>
  );
}

const tagStack: CSSProperties = { display: 'flex', flexDirection: 'column-reverse', alignItems: 'center', gap: 2, pointerEvents: 'none' };
const nameTag: CSSProperties = {
  font: `600 11px ${SANS}`,
  color: COLORS.overlayText,
  background: COLORS.overlay,
  padding: '2px 7px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
};
const plafTag: CSSProperties = {
  font: `italic 800 22px ${SERIF}`,
  color: '#fff3c4',
  textShadow: `0 2px 0 ${PALETTE.wine}`,
  opacity: 0,
  whiteSpace: 'nowrap',
};

const banner: CSSProperties = {
  position: 'fixed',
  top: 'max(54px, calc(env(safe-area-inset-top) + 42px))',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 3,
  width: 'min(92vw, 360px)',
  pointerEvents: 'none',
  textAlign: 'center',
};
const title: CSSProperties = { font: `italic 800 34px ${SERIF}`, color: '#fff3c4', textShadow: `0 3px 0 ${PALETTE.wine}, 0 6px 18px ${alpha(PALETTE.dusk, 0.5)}` };
const hint: CSSProperties = {
  margin: '6px auto 0',
  padding: '6px 12px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.6),
  font: `13px ${SANS}`,
  color: COLORS.text,
  maxWidth: 300,
};
const roundLabel: CSSProperties = { font: `italic 700 28px ${SERIF}`, color: '#fff3c4', textShadow: `0 3px 0 ${PALETTE.wine}` };
const callRow: CSSProperties = {
  display: 'inline-flex',
  alignItems: 'center',
  gap: 6,
  padding: '2px 16px 2px 6px',
  borderRadius: 40,
  background: alpha(PALETTE.dusk, 0.72),
};
const callImage: CSSProperties = { width: 42, height: 42 };
const callName: CSSProperties = { font: `italic 800 25px ${SERIF}`, textShadow: `0 2px 0 ${alpha('#000', 0.35)}` };
const barTrack: CSSProperties = { margin: '4px auto 0', width: 160, height: 5, borderRadius: 3, background: alpha(PALETTE.dusk, 0.5), overflow: 'hidden' };
const legend: CSSProperties = { display: 'flex', justifyContent: 'center', gap: 2, marginTop: 6 };
const legendImage: CSSProperties = { width: 40, height: 40, borderRadius: 20, background: alpha(PALETTE.dusk, 0.5) };
const hurryTag: CSSProperties = { display: 'inline-block', marginTop: 4, font: `italic 800 16px ${SERIF}`, color: '#ff6b6b', textShadow: `0 2px 0 ${alpha('#000', 0.35)}`, animation: 'pond-hurry 400ms ease-in-out infinite' };
const splashText: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  top: '40%',
  zIndex: 3,
  textAlign: 'center',
  pointerEvents: 'none',
  font: `italic 800 44px ${SERIF}`,
  color: '#dff3ff',
  textShadow: `0 3px 0 #2d6f9e, 0 6px 18px ${alpha(PALETTE.dusk, 0.5)}`,
  animation: 'pond-splash 1.6s ease-out both',
};
const barFill: CSSProperties = { width: '100%', height: '100%', transformOrigin: 'left center' };

const noTouch: CSSProperties = {
  position: 'fixed',
  bottom: 'max(22px, env(safe-area-inset-bottom))',
  zIndex: 2,
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};
const joystickBase: CSSProperties = {
  ...noTouch,
  left: 20,
  width: JOYSTICK_RADIUS * 2 + 30,
  height: JOYSTICK_RADIUS * 2 + 30,
  borderRadius: '50%',
  background: COLORS.overlay,
  border: `1px solid ${COLORS.overlayLine}`,
  display: 'grid',
  placeItems: 'center',
};
const joystickKnob: CSSProperties = { width: 50, height: 50, borderRadius: '50%', background: alpha(PALETTE.pink, 0.85), pointerEvents: 'none' };
const jumpButton = (pressed: boolean): CSSProperties => ({
  ...noTouch,
  right: 20,
  width: 104,
  height: 104,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  background: pressed ? alpha(PALETTE.candle, 0.85) : alpha(PALETTE.dusk, 0.6),
  border: `1px solid ${COLORS.overlayLine}`,
  color: COLORS.overlayText,
  font: `700 18px ${SANS}`,
  transform: pressed ? 'scale(0.94)' : undefined,
});
