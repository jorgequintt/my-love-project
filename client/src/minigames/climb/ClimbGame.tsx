import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  Quaternion,
  RingGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { CLIMB, Climber, climbFinish, climbPath, climbProgress, handFor, onSlab, slabBands, type Band, type Side } from '@shared/minigames/climb.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import type { MinigameContext } from '../types';

// Una aguja de roca en medio del valle: los dos trepan su cara, lado a lado (Él a la izquierda, Ella a la
// derecha), cada uno por su ruta de agarres de colores. Arriba, una cima nevada con un asta para cada uno.
// La cámara sube con el propio.
const LANE_X: readonly [number, number] = [-0.72, 0.72];
const HAND_X = 0.17;
const BODY_Z = 0.3;
const WALL_HALF = 1.75;
const VISIBLE_WIDTH = 4.6;
const CHIBI_SCALE = 0.8;
const REPORT_EVERY_MS = 100;
// Qué tan rápido la animación alcanza a los tirones (y el cuerpo, a las manos).
const PULL_RATE = 16;
const BODY_LAG = 0.35;
const LANE_COLOR: readonly [string, string] = ['#7fb8ff', '#ff8fb6'];
const CLOUDS = { x: [-22, 22], y: [6, 16], z: [-40, -26], count: 9 } as const;

const KEYS: Record<Seat, Record<string, Side>> = {
  0: { KeyA: 'L', KeyD: 'R' },
  1: { ArrowLeft: 'L', ArrowRight: 'R' },
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

export function ClimbGame({ ctx }: { ctx: MinigameContext }) {
  const bands = useMemo(() => slabBands(ctx.seed), [ctx.seed]);
  const path = useMemo(() => climbPath(bands), [bands]);
  const climbers = useMemo(() => {
    const pair = [new Climber(bands), new Climber(bands)] as const;
    // Si se entra a una partida ya empezada (recargó), se sigue desde donde se había mandado.
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!);
    return pair;
  }, [bands, ctx]);
  const fumbles = useRef<[number, number]>([-1e9, -1e9]);
  // Solo para que los botones sepan cuál brilla: se vuelve a dibujar con cada tirón.
  const [, setPulls] = useState(0);
  const [fumble, setFumble] = useState(0);

  const press = (seat: Seat, side: Side) => {
    if (!ctx.local.includes(seat)) return;
    const climber = climbers[seat];
    if (climber.done || ctx.now() < 0) return;
    if (climber.press(side, ctx.now())) {
      ctx.sfx.grip(climber.height / CLIMB.height, onSlab(bands, climber.height));
      setPulls((n) => n + 1);
    } else {
      fumbles.current[seat] = performance.now();
      ctx.sfx.scrape();
      setFumble((n) => n + 1);
    }
    if (climber.finishedAt !== null) ctx.finish(seat, climbFinish(climber));
  };
  const pressRef = useRef(press);
  pressRef.current = press;

  // Teclado: sin servidor, él con A/D y ella con las flechas; en red, cualquiera de los dos juegos de teclas.
  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      for (const seat of ctx.local) {
        const maps = ctx.local.length === 1 ? [KEYS[0], KEYS[1]] : [KEYS[seat]];
        const side = maps.map((m) => m[event.code]).find(Boolean);
        if (side) {
          event.preventDefault();
          pressRef.current(seat, side);
        }
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [ctx]);

  // Se termina con lo trepado al llegar al tope, o en cuanto el otro llega a la cima.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (ctx.now() < ctx.limitSeconds && !ctx.stopped()) return;
      for (const seat of ctx.local) {
        const climber = climbers[seat];
        if (climber.done) continue;
        climber.end();
        ctx.finish(seat, climbFinish(climber));
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [ctx, climbers]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 40, near: 0.1, far: 200, position: [0, 1.5, 8] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <ClimbScene ctx={ctx} climbers={climbers} bands={bands} path={path} fumbles={fumbles} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} climbers={climbers} />
      <Controls ctx={ctx} climbers={climbers} onPress={(seat, side) => pressRef.current(seat, side)} />
      <FumbleHint key={fumble} show={fumble > 0} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  climbers: readonly [Climber, Climber];
  bands: Band[];
  path: number[];
  fumbles: React.RefObject<[number, number]>;
};

// Lo que se sabe de cada uno para dibujarlo: tirones y si ya llegó (lo del otro llega por red).
type Seen = { pulls: number; height: number; finished: boolean };

function ClimbScene({ ctx, climbers, bands, path, fumbles }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  // Medidas que dependen del modelo: dónde agarran las manos (sobre los pies) y dónde termina la pared.
  const reach = chibis[0].height * 0.9;
  const top = CLIMB.height + chibis[0].height * 0.55;
  const holdY = (pull: number) => (pull <= 0 ? reach - 0.14 : Math.min(path[Math.min(pull, path.length - 1)] + reach, top - 0.05));

  const mats = useMemo(
    () => ({
      rock: new MeshLambertMaterial({ vertexColors: true, flatShading: true }),
      back: new MeshLambertMaterial({ color: '#6f6058', flatShading: true }),
      snow: new MeshLambertMaterial({ color: '#f4f7fb', flatShading: true }),
      grass: new MeshLambertMaterial({ color: '#8cc46a', flatShading: true }),
      far: new MeshLambertMaterial({ color: '#9fb4cc', flatShading: true }),
      farSnow: new MeshLambertMaterial({ color: '#eef3fa', flatShading: true }),
      cloud: new MeshLambertMaterial({ color: '#ffffff', flatShading: true, emissive: '#dfe9f2', emissiveIntensity: 0.4 }),
      pole: new MeshLambertMaterial({ color: '#8a6a4a', flatShading: true }),
      tent: new MeshLambertMaterial({ color: '#e8845c', flatShading: true }),
      log: new MeshLambertMaterial({ color: '#7a5236', flatShading: true }),
      flame: new MeshBasicMaterial({ color: '#ffb347' }),
      bird: new MeshLambertMaterial({ color: '#3d3a4a', side: DoubleSide }),
      halo: new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, opacity: 0.9, depthWrite: false }),
      pebble: new MeshLambertMaterial({ color: '#8a776a', flatShading: true }),
      flags: [0, 1].map((seat) => new MeshLambertMaterial({ color: LANE_COLOR[seat], flatShading: true, side: DoubleSide })),
    }),
    [],
  );

  // La cara de la aguja: roca facetada con franjas lisas (más claras), nieve arriba, borde irregular; y el
  // cuerpo de la aguja detrás.
  const cliff = useMemo(() => {
    const random = createRandom('climb-cliff');
    const bottom = -0.6;
    const height = top - bottom;
    const geometry = new PlaneGeometry(WALL_HALF * 2, height, 16, 70);
    geometry.translate(0, bottom + height / 2, 0);
    const position = geometry.getAttribute('position');
    const colors: number[] = [];
    const color = new Color();
    const rock = [new Color('#9a8778'), new Color('#8a776a'), new Color('#a39080')];
    const slab = new Color('#cfc8bf');
    const snow = new Color('#f4f7fb');
    for (let i = 0; i < position.count; i++) {
      const x = position.getX(i);
      const y = position.getY(i);
      const smooth = onSlab(bands, y - reach * 0.5);
      const inLane = LANE_X.some((lane) => Math.abs(x - lane) < 0.45);
      let z = smooth ? -0.03 : inLane ? -0.02 - random() * 0.06 : -0.05 - random() * 0.22;
      // Los bordes, irregulares: la aguja no es una tabla.
      if (Math.abs(Math.abs(x) - WALL_HALF) < 0.01) {
        position.setX(i, x + Math.sign(x) * (random() - 0.6) * 0.35);
        z -= 0.2;
      }
      position.setZ(i, z);
      color.copy(rock[Math.floor(random() * rock.length)]);
      if (smooth) color.copy(slab).offsetHSL(0, 0, (random() - 0.5) * 0.03);
      const snowy = clamp01((y - (top - 2.2)) / 1.2);
      if (snowy > 0 && random() < snowy + 0.2) color.lerp(snow, Math.min(1, snowy * 1.2));
      colors.push(color.r, color.g, color.b);
    }
    geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
    geometry.computeVertexNormals();
    const group = new Group();
    group.add(new Mesh(geometry, mats.rock));
    const body = new Mesh(new BoxGeometry(WALL_HALF * 2 - 0.2, height, 3), mats.back);
    body.position.set(0, bottom + height / 2, -1.65);
    group.add(body);
    // La cima: una meseta nevada.
    const summit = new Mesh(new BoxGeometry(WALL_HALF * 2 + 0.1, 0.35, 3.2), mats.snow);
    summit.position.set(0, top - 0.17, -1.6);
    group.add(summit);
    for (let i = 0; i < 6; i++) {
      const lump = new Mesh(new IcosahedronGeometry(0.25 + random() * 0.25, 0), mats.snow);
      lump.position.set(-WALL_HALF + random() * WALL_HALF * 2, top, -1.2 - random() * 1.6);
      lump.scale.y = 0.5;
      group.add(lump);
    }
    return group;
  }, [bands, mats, reach, top]);

  // Los agarres de cada ruta (del color de cada uno); en la roca lisa son chiquitos y grises.
  const holds = useMemo(() => {
    const geometry = new DodecahedronGeometry(0.06, 0);
    return ([0, 1] as const).map((seat) => {
      const mesh = new InstancedMesh(geometry, new MeshLambertMaterial({ color: '#ffffff', flatShading: true }), path.length);
      const matrix = new Matrix4();
      const random = createRandom(`climb-holds-${seat}`);
      const tint = new Color(LANE_COLOR[seat]);
      const grey = new Color('#b3aba2');
      for (let pull = 1; pull < path.length; pull++) {
        const side = handFor(pull - 1);
        const smooth = onSlab(bands, path[pull - 1]);
        const s = smooth ? 0.55 : 0.9 + random() * 0.3;
        matrix.compose(
          new Vector3(LANE_X[seat] + (side === 'L' ? -HAND_X : HAND_X) + (random() - 0.5) * 0.04, holdY(pull) - 0.03, 0.01),
          new Quaternion().setFromAxisAngle(new Vector3(random(), random(), random()).normalize(), random() * Math.PI),
          new Vector3(s, s * 0.8, s * 0.7),
        );
        mesh.setMatrixAt(pull, matrix);
        mesh.setColorAt(pull, smooth ? grey : tint);
      }
      mesh.setMatrixAt(0, new Matrix4().makeScale(0, 0, 0));
      mesh.setColorAt(0, tint);
      mesh.instanceMatrix.needsUpdate = true;
      return mesh;
    });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [bands, path, reach, top]);

  // El valle: montañas lejanas, nubes que pasan junto a la aguja, pájaros, y el campamento abajo.
  const scenery = useMemo(() => {
    const random = createRandom('climb-valley');
    const group = new Group();
    for (let i = 0; i < 9; i++) {
      const h = 9 + random() * 12;
      const x = -34 + i * 8.5 + (random() - 0.5) * 4;
      const z = -30 - random() * 14;
      const peak = new Mesh(new ConeGeometry(h * 0.55, h, 6), mats.far);
      peak.position.set(x, h / 2 - 1, z);
      peak.rotation.y = random() * Math.PI;
      const cap = new Mesh(new ConeGeometry(h * 0.17, h * 0.3, 6), mats.farSnow);
      cap.position.set(x, h - 1 - h * 0.15 + 0.02, z);
      cap.rotation.y = peak.rotation.y;
      group.add(peak, cap);
    }
    const ground = new Mesh(new PlaneGeometry(200, 200), mats.grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.02;
    group.add(ground);
    const tent = new Mesh(new ConeGeometry(0.55, 0.7, 4), mats.tent);
    tent.position.set(1.75, 0.35, 1.2);
    tent.rotation.y = Math.PI / 4;
    group.add(tent);
    for (let i = 0; i < 3; i++) {
      const log = new Mesh(new CylinderGeometry(0.035, 0.035, 0.4, 5), mats.log);
      log.rotation.set(Math.PI / 2, (i / 3) * Math.PI, 0);
      log.position.set(-1.7, 0.04, 1.2);
      group.add(log);
    }
    return group;
  }, [mats]);
  const flame = useMemo(() => {
    const mesh = new Mesh(new ConeGeometry(0.12, 0.32, 6), mats.flame);
    mesh.position.set(-1.7, 0.2, 1.2);
    return mesh;
  }, [mats]);
  const clouds = useMemo(() => {
    const random = createRandom('climb-clouds');
    return Array.from({ length: 9 }, (_, i) => {
      const group = new Group();
      for (let j = 0; j < 4; j++) {
        const puff = new Mesh(new IcosahedronGeometry(0.4 + random() * 0.35, 0), mats.cloud);
        puff.position.set(j * 0.5 - 0.75, (random() - 0.5) * 0.25, (random() - 0.5) * 0.4);
        group.add(puff);
      }
      const side = i % 2 === 0 ? -1 : 1;
      group.position.set(side * (2.6 + random() * 1.8), 2.5 + i * 1.2 + random(), -1.5 + random() * 2.5);
      group.userData.speed = 0.08 + random() * 0.12;
      return group;
    });
  }, [mats]);
  const birds = useMemo(
    () =>
      [0, 1, 2].map(() => {
        const group = new Group();
        const wings = [-1, 1].map((side) => {
          const wing = new Mesh(new PlaneGeometry(0.22, 0.07), mats.bird);
          wing.geometry.translate(side * 0.11, 0, 0);
          group.add(wing);
          return wing;
        });
        group.userData = { wings, x: -99, y: 0, speed: 0, next: 1 + Math.random() * 4 };
        return group;
      }),
    [mats],
  );
  // En la cima, un asta para cada uno: la bandera sube cuando llega.
  const flags = useMemo(
    () =>
      ([0, 1] as const).map((seat) => {
        const group = new Group();
        const pole = new Mesh(new CylinderGeometry(0.02, 0.02, 0.95, 6), mats.pole);
        pole.position.y = 0.47;
        // Hacia afuera: que el festejo no la tape.
        const outward = seat === 0 ? -1 : 1;
        const cloth = new Mesh(new PlaneGeometry(0.38, 0.26), mats.flags[seat]);
        cloth.geometry.translate(0.19 * outward, 0, 0);
        const flag = new Group();
        flag.add(cloth);
        flag.position.set(0.02 * outward, 0.2, 0);
        group.add(pole, flag);
        group.position.set(LANE_X[seat] + outward * 0.45, top, -0.75);
        return { group, flag };
      }),
    [mats, top],
  );
  // El agarre que toca, brillando (solo el del propio).
  const halos = useMemo(
    () =>
      ctx.local.map(() => {
        const mesh = new Mesh(new RingGeometry(0.075, 0.105, 20), mats.halo);
        mesh.renderOrder = 3;
        return mesh;
      }),
    [ctx.local, mats],
  );
  // Piedritas que caen al resbalarse.
  const pebbles = useMemo(
    () =>
      Array.from({ length: 12 }, () => {
        const mesh = new Mesh(new DodecahedronGeometry(0.025, 0), mats.pebble);
        mesh.visible = false;
        mesh.userData = { vy: 0, vx: 0, life: 0 };
        return mesh;
      }),
    [mats],
  );
  const nextPebble = useRef(0);

  const shown = useRef([0, 0]);
  const seenFumble = useRef<[number, number]>([-1e9, -1e9]);
  const summitAt = useRef<[number | null, number | null]>([null, null]);
  const lastReport = useRef(0);
  const frames = useRef(0);
  const focus = useRef(1);
  const windy = useRef(false);

  useEffect(() => {
    chibis.forEach((chibi, i) => {
      chibi.root.position.set(LANE_X[i], 0, BODY_Z);
      chibi.root.rotation.y = Math.PI;
    });
  }, [chibis]);

  const hand = new Vector3();
  const pole = new Vector3();

  useFrame((_, rawDt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const dt = Math.min(rawDt, 0.05);
    const wall = performance.now();
    const outcome = ctx.outcome();

    // Nubes y pájaros de paso; la fogata del campamento.
    for (const cloud of clouds) {
      cloud.position.x += cloud.userData.speed * dt * Math.sign(cloud.position.x || 1);
      if (Math.abs(cloud.position.x) > 7) cloud.position.x = Math.sign(cloud.position.x) * 2.4;
    }
    for (const bird of birds) {
      const d = bird.userData;
      d.next -= dt;
      if (d.x < -99 + 1 && d.next <= 0) {
        d.x = -6;
        d.y = focus.current + 0.5 + Math.random() * 2;
        d.speed = 1.2 + Math.random() * 0.8;
      }
      if (d.x > -98) {
        d.x += d.speed * dt;
        bird.position.set(d.x, d.y + Math.sin(d.x * 2) * 0.1, -2.5);
        const flap = Math.sin(wall / 70 + d.speed * 10) * 0.7;
        d.wings[0].rotation.y = flap;
        d.wings[1].rotation.y = -flap;
        if (d.x > 6) {
          d.x = -99;
          d.next = 2 + Math.random() * 5;
        }
      }
      bird.visible = d.x > -98;
    }
    flame.scale.set(1 + Math.sin(wall / 60) * 0.12, 1 + Math.sin(wall / 45) * 0.2, 1);

    const seen: [Seen, Seen] = [0, 1].map((seat) => {
      if (ctx.local.includes(seat as Seat)) {
        const climber = climbers[seat];
        return { pulls: climber.pulls, height: climber.height, finished: climber.finishedAt !== null };
      }
      const data = ctx.remote.data[seat as Seat];
      return { pulls: data?.[2] ?? 0, height: data?.[0] ?? 0, finished: (data?.[1] ?? -1) >= 0 };
    }) as [Seen, Seen];

    for (const seat of [0, 1] as const) {
      const chibi = chibis[seat];
      const local = ctx.local.includes(seat);
      const state = seen[seat];
      if (!local) chibi.setGhost(ctx.remote.stale(seat) && !state.finished && !outcome ? 1 : 0);
      // Lo remoto llega a saltos: se lo alcanza suave, sin quedar más de un par de tirones atrás.
      const target = Math.min(state.pulls, path.length - 1);
      let value = shown.current[seat] + (target - shown.current[seat]) * (1 - Math.exp(-PULL_RATE * dt));
      value = Math.max(value, target - 2);
      shown.current[seat] = value;

      if (state.finished && summitAt.current[seat] === null && value > path.length - 1.5) {
        summitAt.current[seat] = wall;
        ctx.sfx.sparkle();
      }
      const summit = summitAt.current[seat] === null ? null : (wall - summitAt.current[seat]!) / 1000;
      const flag = flags[seat];
      const raise = summit === null ? 0 : easeOut(clamp01((summit - 0.5) / 0.8));
      flag.flag.position.y = 0.2 + 0.62 * raise;
      flag.flag.rotation.y = Math.sin(wall / 180 + seat) * 0.3 * raise;
      flag.flag.visible = raise > 0;

      chibi.reset();
      const won = outcome?.complete && (outcome.winner === seat || outcome.winner === null);
      if (summit !== null) {
        // Se sube a la meseta de la cima, planta su bandera y festeja (o espera, si todavía no se sabe).
        const mantle = easeOut(clamp01(summit / 0.5));
        const y = path[path.length - 1] + (top - path[path.length - 1]) * mantle;
        const z = BODY_Z + (-0.45 - BODY_Z) * mantle;
        let hop = 0;
        if (mantle >= 1) {
          chibi.root.rotation.y = 0;
          if (won) hop = chibi.celebrate(wall);
          else {
            chibi.arm('Left', -60, Math.sin(wall / 150) * 20, 20);
            chibi.arm('Right', 72, 0, 12);
          }
        } else {
          chibi.root.rotation.y = Math.PI;
          chibi.crouch(40 * (1 - mantle), 70 * (1 - mantle));
          chibi.arm('Left', -50, -30, 30);
          chibi.arm('Right', -50, -30, 30);
        }
        chibi.root.position.set(LANE_X[seat], y + hop, z);
        continue;
      }

      // Trepando: el cuerpo sube un poco detrás de las manos; la mano del tirón en curso viaja de su agarre
      // anterior al nuevo, con un arco hacia afuera. Las piernas se alternan.
      const pulls = Math.floor(value);
      const f = value - pulls;
      const body = Math.max(0, value - BODY_LAG);
      const b0 = Math.floor(body);
      const bodyY = path[Math.min(b0, path.length - 1)] + (path[Math.min(b0 + 1, path.length - 1)] - path[Math.min(b0, path.length - 1)]) * (body - b0);
      const fumbleAge = local ? (wall - fumbles.current[seat]) / 1000 : 1;
      const slip = fumbleAge < 0.35 ? Math.sin((fumbleAge / 0.35) * Math.PI) : 0;
      chibi.root.position.set(LANE_X[seat] + Math.sin(wall / 30) * 0.01 * slip, bodyY, BODY_Z);
      chibi.root.rotation.y = Math.PI;
      const legs = Math.cos(value * Math.PI);
      chibi.turn('Spine', 10);
      chibi.turn('Head', -18 + (outcome?.complete && !won ? 30 : 0), slip * 20, 0);
      chibi.turn('LeftUpperLeg', -25 - 30 * (0.5 + 0.5 * legs));
      chibi.turn('LeftLowerLeg', 30 + 45 * (0.5 + 0.5 * legs));
      chibi.turn('RightUpperLeg', -25 - 30 * (0.5 - 0.5 * legs));
      chibi.turn('RightLowerLeg', 30 + 45 * (0.5 - 0.5 * legs));
      chibi.arm('Left', -40, -20, 30);
      chibi.arm('Right', -40, -20, 30);
      chibi.root.updateMatrixWorld(true);
      const h = chibi.height / CHIBI_SCALE;
      for (const side of ['L', 'R'] as const) {
        // El último tirón que hizo esta mano.
        let last = pulls;
        while (last > 0 && handFor(last - 1) !== side) last--;
        let y = holdY(last);
        let out = 0;
        const moving = f > 0.001 && handFor(pulls) === side && pulls + 1 < path.length;
        if (moving) {
          y = holdY(last) + (holdY(pulls + 1) - holdY(last)) * easeOut(f);
          out = Math.sin(f * Math.PI) * 0.08;
        }
        // La mano equivocada se resbala un poco para abajo.
        const wrong = slip > 0 && handFor(climbers[seat].pulls) !== side;
        if (wrong) y -= 0.08 * slip;
        hand.set(LANE_X[seat] + (side === 'L' ? -HAND_X : HAND_X), y, 0.07 + out);
        const s = side === 'L' ? 1 : -1;
        chibi.reach(side === 'L' ? 'Left' : 'Right', hand, chibi.root.localToWorld(pole.set(s * 0.5 * h, 0.25 * h, -0.2 * h)));
      }

      // Piedritas al resbalarse (una vez por resbalón).
      if (local && fumbles.current[seat] !== seenFumble.current[seat]) {
        seenFumble.current[seat] = fumbles.current[seat];
        for (let i = 0; i < 4; i++) {
          const pebble = pebbles[nextPebble.current];
          nextPebble.current = (nextPebble.current + 1) % pebbles.length;
          pebble.visible = true;
          pebble.position.set(LANE_X[seat] + (Math.random() - 0.5) * 0.4, bodyY + reach * 0.8, 0.1);
          pebble.userData = { vy: 0.5 + Math.random(), vx: (Math.random() - 0.5) * 0.8, life: 1.2 };
        }
      }

      // El agarre que toca, brillando.
      const localIndex = ctx.local.indexOf(seat);
      if (localIndex >= 0) {
        const halo = halos[localIndex];
        const next = climbers[seat].pulls + 1;
        halo.visible = !climbers[seat].done && next < path.length && ctx.now() >= -3;
        if (halo.visible) {
          halo.position.set(LANE_X[seat] + (handFor(next - 1) === 'L' ? -HAND_X : HAND_X), holdY(next) - 0.03, 0.08);
          halo.scale.setScalar(1 + 0.18 * Math.sin(wall / 110));
        }
      }
    }
    for (const pebble of pebbles) {
      const d = pebble.userData;
      if (d.life <= 0) continue;
      d.life -= dt;
      d.vy -= 9 * dt;
      pebble.position.x += d.vx * dt;
      pebble.position.y += d.vy * dt;
      pebble.rotation.x += 10 * dt;
      if (d.life <= 0) pebble.visible = false;
    }

    // Arriba sopla viento.
    const mine = ctx.local.reduce<number>((sum, seat) => sum + climbers[seat].height, 0) / ctx.local.length;
    if (!windy.current && mine > CLIMB.height * 0.6) {
      windy.current = true;
      ctx.sfx.wind(0, 9, 0.05, 2, 3);
    }

    // Lo propio para el otro teléfono: altura, si llegó y cuántos tirones lleva.
    if (wall - lastReport.current > REPORT_EVERY_MS) {
      lastReport.current = wall;
      for (const seat of ctx.local) ctx.report(seat, climbProgress(climbers[seat]));
    }

    // La cámara sube con el propio (sin servidor, con los dos); al final, a la cima.
    const followed = ctx.local.reduce<number>((sum, seat) => sum + Math.max(0, shown.current[seat] - BODY_LAG), 0) / ctx.local.length;
    const f0 = Math.floor(followed);
    const height = path[Math.min(f0, path.length - 1)] + (path[Math.min(f0 + 1, path.length - 1)] - path[Math.min(f0, path.length - 1)]) * (followed - f0);
    const aim = outcome?.complete ? top + 0.2 : height + reach * 0.6;
    focus.current += (aim - focus.current) * (1 - Math.exp(-(outcome ? 2 : 5) * dt));
    const aspect = size.width / Math.max(1, size.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(5, VISIBLE_WIDTH / 2 / (halfHeight * aspect));
    camera.position.set(0, focus.current + 0.9, distance);
    camera.lookAt(0, focus.current, 0);
  });

  return (
    <>
      <DaySky clouds={CLOUDS} />
      <ambientLight intensity={1.5} color="#fff2f2" />
      <directionalLight position={[3, 10, 8]} intensity={2.4} color="#fff1d6" />
      <primitive object={scenery} />
      <primitive object={flame} />
      <primitive object={cliff} />
      {holds.map((mesh, i) => (
        <primitive key={`holds${i}`} object={mesh} />
      ))}
      {clouds.map((cloud, i) => (
        <primitive key={`cloud${i}`} object={cloud} />
      ))}
      {birds.map((bird, i) => (
        <primitive key={`bird${i}`} object={bird} />
      ))}
      {halos.map((halo, i) => (
        <primitive key={`halo${i}`} object={halo} />
      ))}
      {pebbles.map((pebble, i) => (
        <primitive key={`pebble${i}`} object={pebble} />
      ))}
      {flags.map((flag, i) => (
        <primitive key={`flag${i}`} object={flag.group} />
      ))}
      {([0, 1] as const).map((seat) => (
        <primitive key={seat} object={chibis[seat].root}>
          <Html center position={[0, (chibis[seat].height / CHIBI_SCALE) * 1.12, 0]} style={nameTag} zIndexRange={[2, 0]}>
            {name(seat)}
          </Html>
        </primitive>
      ))}
    </>
  );
}

// Arriba: el título durante la cuenta. A la derecha, la altura de los dos camino a la cima.
function Hud({ ctx, climbers }: { ctx: MinigameContext; climbers: readonly [Climber, Climber] }) {
  const markers = useRef<(HTMLDivElement | null)[]>([null, null]);
  const meters = useRef<HTMLDivElement>(null);
  const [intro, setIntro] = useState(true);
  useEffect(() => {
    let frame = 0;
    const loop = () => {
      const now = ctx.now();
      if (intro !== now < 0) setIntro(now < 0);
      for (const seat of [0, 1] as const) {
        const height = ctx.local.includes(seat) ? climbers[seat].height : (ctx.remote.data[seat]?.[0] ?? 0);
        const marker = markers.current[seat];
        if (marker) marker.style.bottom = `${(clamp01(height / CLIMB.height) * 100).toFixed(1)}%`;
      }
      if (meters.current) meters.current.textContent = `${climbers[ctx.local[0]].height.toFixed(1)} m`;
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [ctx, climbers, intro]);
  if (ctx.outcome()) return null;
  return (
    <>
      {intro && (
        <div style={banner}>
          <div style={title}>¡A la cima!</div>
          <div style={hint}>Toca la mano que brilla: izquierda, derecha, izquierda… ¡sin repetir! En la roca lisa se sube más lento.</div>
        </div>
      )}
      <div style={meter}>
        <div style={summitIcon}>🚩</div>
        <div style={track}>
          {([0, 1] as const).map((seat) => (
            <div key={seat} ref={(node) => void (markers.current[seat] = node)} style={markerDot(seat, ctx.local.includes(seat))}>
              {name(seat).slice(0, 1)}
            </div>
          ))}
        </div>
        <div ref={meters} style={metersText} />
      </div>
    </>
  );
}

function Controls({ ctx, climbers, onPress }: { ctx: MinigameContext; climbers: readonly [Climber, Climber]; onPress: (seat: Seat, side: Side) => void }) {
  const pair = ctx.local.length === 1;
  return (
    <div style={controls}>
      <style>{KEYFRAMES}</style>
      {ctx.local.map((seat) => {
        const next = climbers[seat].next;
        const done = climbers[seat].done;
        return (
          <div key={seat} style={group}>
            {!pair && <span style={groupLabel}>{name(seat)}</span>}
            {(['L', 'R'] as const).map((side) => {
              const lit = !done && side === next;
              return (
                <button
                  key={side}
                  style={button(pair, lit)}
                  onPointerDown={(event) => {
                    event.preventDefault();
                    onPress(seat, side);
                  }}
                  aria-label={side === 'L' ? 'Mano izquierda' : 'Mano derecha'}
                >
                  <span style={handIcon(side)}>✋</span>
                  <span style={buttonLabel}>{side === 'L' ? 'Izquierda' : 'Derecha'}</span>
                </button>
              );
            })}
          </div>
        );
      })}
    </div>
  );
}

function FumbleHint({ show }: { show: boolean }) {
  const [visible, setVisible] = useState(show);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 700);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <div style={fumbleHint}>¡La otra mano!</div> : null;
}

const KEYFRAMES = `
@keyframes climb-glow { 0%, 100% { box-shadow: 0 0 0 0 ${alpha(PALETTE.candle, 0.7)} } 50% { box-shadow: 0 0 0 7px ${alpha(PALETTE.candle, 0)} } }
@keyframes climb-hint { 0% { transform: translateX(-50%) scale(0.6); opacity: 0 } 30% { transform: translateX(-50%) scale(1.1); opacity: 1 } 100% { transform: translateX(-50%) scale(1); opacity: 1 } }
`;

const nameTag: CSSProperties = {
  font: `600 12px ${SANS}`,
  color: COLORS.overlayText,
  background: COLORS.overlay,
  padding: '2px 8px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

const banner: CSSProperties = {
  position: 'fixed',
  top: 'max(54px, calc(env(safe-area-inset-top) + 42px))',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 3,
  width: 'min(90vw, 340px)',
  pointerEvents: 'none',
  textAlign: 'center',
};
const title: CSSProperties = { font: `italic 800 34px ${SERIF}`, color: '#fff3c4', textShadow: `0 3px 0 ${PALETTE.wine}, 0 6px 18px ${alpha(PALETTE.dusk, 0.5)}` };
const hint: CSSProperties = { margin: '6px auto 0', padding: '6px 12px', borderRadius: 12, background: alpha(PALETTE.dusk, 0.6), font: `13px ${SANS}`, color: COLORS.text };

const meter: CSSProperties = {
  position: 'fixed',
  right: 10,
  top: '22%',
  height: '38%',
  zIndex: 2,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
  pointerEvents: 'none',
};
const summitIcon: CSSProperties = { fontSize: 16 };
const track: CSSProperties = { position: 'relative', flex: 1, width: 8, borderRadius: 4, background: alpha(PALETTE.dusk, 0.45), border: `1px solid ${alpha('#fff', 0.35)}` };
const markerDot = (seat: Seat, mine: boolean): CSSProperties => ({
  position: 'absolute',
  left: '50%',
  bottom: 0,
  transform: 'translate(-50%, 50%)',
  width: mine ? 22 : 18,
  height: mine ? 22 : 18,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  background: LANE_COLOR[seat],
  border: `2px solid ${mine ? '#fff' : alpha('#fff', 0.6)}`,
  font: `700 10px ${SANS}`,
  color: PALETTE.dusk,
  zIndex: mine ? 2 : 1,
});
const metersText: CSSProperties = { font: `600 11px ${SANS}`, color: COLORS.overlayText, background: COLORS.overlay, padding: '1px 6px', borderRadius: 8, whiteSpace: 'nowrap' };

const controls: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(14px, env(safe-area-inset-bottom))',
  zIndex: 2,
  display: 'flex',
  justifyContent: 'center',
  gap: 14,
  padding: '0 12px',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};

const group: CSSProperties = { display: 'flex', alignItems: 'center', gap: 12, flex: 1, justifyContent: 'center' };
const groupLabel: CSSProperties = { font: `600 12px ${SANS}`, color: COLORS.muted };

const button = (big: boolean, lit: boolean): CSSProperties => ({
  flex: big ? 1 : undefined,
  width: big ? undefined : 64,
  height: big ? 96 : 64,
  borderRadius: 22,
  border: `2px solid ${lit ? PALETTE.candle : COLORS.overlayLine}`,
  background: lit ? alpha(PALETTE.candle, 0.92) : alpha(PALETTE.dusk, 0.45),
  color: lit ? PALETTE.dusk : alpha('#fff', 0.45),
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  touchAction: 'none',
  transform: lit ? 'scale(1.04)' : 'scale(0.96)',
  transition: 'transform 80ms, background 80ms',
  animation: lit ? 'climb-glow 700ms ease-out infinite' : undefined,
});
const handIcon = (side: Side): CSSProperties => ({ fontSize: 30, lineHeight: 1, transform: side === 'L' ? 'scaleX(-1)' : undefined });
const buttonLabel: CSSProperties = { font: `700 13px ${SANS}` };

const fumbleHint: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 130,
  transform: 'translateX(-50%)',
  zIndex: 3,
  pointerEvents: 'none',
  font: `italic 800 20px ${SERIF}`,
  color: '#fff3c4',
  textShadow: `0 2px 0 ${PALETTE.wine}`,
  animation: 'climb-hint 250ms ease-out both',
};
