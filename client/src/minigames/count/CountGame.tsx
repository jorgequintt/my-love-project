import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  BoxGeometry,
  Group,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  Vector3,
  type BufferGeometry,
  type PerspectiveCamera,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import {
  ANIMAL_PLURAL,
  ANIMALS,
  COUNT,
  Counter,
  countFinish,
  countProgress,
  countRoundAt,
  countRounds,
  countScore,
  pathPoint,
  runnerDistance,
  type Animal,
  type CountRound,
} from '@shared/minigames/count.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { bush, flower, roundTree, pineTree } from '../../garden/assets';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import type { MinigameContext } from '../types';
import { animate, makeAnimal, snapshot, type AnimalRig } from './animals';

// Un sendero en el bosque, visto desde arriba: la manada entra por los dos costados (fuera de la pantalla),
// dobla por las curvas de la Y y corre hacia la cámara. Él y Ella, a los costados del sendero principal,
// cada uno con su contador de mano.
const CHIBI_X: readonly [number, number] = [-1.55, 1.55];
const CHIBI_Z = -1;
const FACING: readonly [number, number] = [0.85, -0.85];
const CHIBI_SCALE = 0.8;
const VISIBLE_WIDTH = 7;
// La cámara mira el sendero desde arriba y un poco atrás.
const LOOK_AT = new Vector3(0, 0, -3.2);
const VIEW_DIR = new Vector3(0, 0.58, 0.81).normalize();
const REPORT_EVERY_MS = 100;
// En la revelación: el número sube de a uno, y después se ve cuánto contó cada uno.
const COUNT_UP = 1.2;
const VERDICT_AT = COUNT_UP + 0.35;
const CLOUDS = { x: [-16, 16], y: [6, 12], z: [-40, -24], count: 8 } as const;

// Fotos de cada animal (se sacan al cargar la escena, con su mismo modelo 3D).
type Previews = Partial<Record<Animal, string>>;
// El cartel de la ronda: dónde van los pies de los animales en 3D (en píxeles desde arriba del cartel) y
// el ancho de la columna de cada uno (más angosta si son tres).
const BANNER_TOP = 0.2;
const SHOWCASE_Y = 34 + 116;
const showcaseWidth = (count: number) => (count === 3 ? 116 : 156);
const SHOWCASE_DISTANCE = 3;
// Cada animal del cartel aparece de un saltito, uno después del otro.
const SHOWCASE_POP = 0.35;
const SHOWCASE_STEP = 0.3;
// El recuadro detrás del cartel (en píxeles): así se lee como un cartel y no como animales gigantes en el
// sendero. Se dibuja en 3D, apenas detrás de los animales (el HTML queda encima del lienzo y los taparía).
const CARD = { top: -14, height: 250, maxWidth: 360, margin: 12, radius: 22, distance: SHOWCASE_DISTANCE + 1.2 };
// Cuántas nubecitas de polvo puede haber a la vez.
const DUST = 160;
// El bajo del galope (Hz): una vueltita alegre.
const GALLOP_BASS = [98, 131, 147, 131];

const KEYS: Record<Seat, string[]> = { 0: ['Space', 'KeyW'], 1: ['ArrowUp', 'Enter'] };

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
const easeOutBack = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

export function CountGame({ ctx }: { ctx: MinigameContext }) {
  const rounds = useMemo(() => countRounds(ctx.seed), [ctx.seed]);
  const counters = useMemo(() => {
    const pair = [new Counter(rounds), new Counter(rounds)] as const;
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!);
    return pair;
  }, [rounds, ctx]);
  // Cuándo tocó cada uno por última vez (para la animación del contador).
  const tappedAt = useRef<[number, number]>([-1e9, -1e9]);
  const [previews, setPreviews] = useState<Previews>({});
  const reported = useRef<[boolean, boolean]>([false, false]);
  if (import.meta.env.DEV) (window as unknown as { __count: unknown }).__count = { rounds, counters, now: ctx.now };

  // Lo que contó cada uno en cada ronda; lo del otro llega por red (null si todavía no llegó nada).
  const countsOf = (seat: Seat): number[] | null => (ctx.local.includes(seat) ? counters[seat].counts : ctx.remote.data[seat]);

  const tap = (seat: Seat) => {
    if (!ctx.local.includes(seat)) return;
    if (!counters[seat].tap(ctx.now())) return;
    tappedAt.current[seat] = performance.now();
    ctx.sfx.click();
  };
  const handlers = useRef({ tap });
  handlers.current = { tap };

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      for (const seat of ctx.local) {
        const keys = ctx.local.length === 1 ? [...KEYS[0], ...KEYS[1]] : KEYS[seat];
        if (!keys.includes(event.code)) continue;
        event.preventDefault();
        handlers.current.tap(seat);
        return;
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [ctx]);

  // Cuántos lleva contados, para el otro teléfono; y al terminar la última ronda, el total.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = ctx.now();
      if (t >= 0) for (const seat of ctx.local) ctx.report(seat, countProgress(counters[seat]));
      if (t < rounds[rounds.length - 1].end && !ctx.stopped()) return;
      for (const seat of ctx.local) {
        if (reported.current[seat]) continue;
        reported.current[seat] = true;
        ctx.finish(seat, countFinish(counters[seat]));
      }
    }, REPORT_EVERY_MS);
    return () => window.clearInterval(timer);
  }, [ctx, rounds, counters]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 45, near: 0.1, far: 120, position: [0, 8, 4] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <CountScene ctx={ctx} rounds={rounds} countsOf={countsOf} tappedAt={tappedAt} onPreviews={setPreviews} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} rounds={rounds} countsOf={countsOf} previews={previews} onTap={(seat) => handlers.current.tap(seat)} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  rounds: CountRound[];
  countsOf: (seat: Seat) => number[] | null;
  tappedAt: React.RefObject<[number, number]>;
  onPreviews: (previews: Previews) => void;
};

function CountScene({ ctx, rounds, countsOf, tappedAt, onPreviews }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const frames = useRef(0);

  // Las fotos de los animales para los botones y los carteles, una vez.
  useEffect(() => {
    onPreviews(Object.fromEntries(ANIMALS.map((kind) => [kind, snapshot(gl, kind)])));
  }, [gl, onPreviews]);

  const mats = useMemo(
    () => ({
      grass: new MeshLambertMaterial({ color: '#8cc46a', flatShading: true }),
      path: new MeshLambertMaterial({ color: '#e6cc9a', flatShading: true }),
      edge: new MeshLambertMaterial({ color: '#cdb07c', flatShading: true }),
      // Los colores del jardín son de atardecer: de día se los aclara.
      garden: new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#6f8a4a' }),
      clicker: new MeshLambertMaterial({ color: '#c8cdd6', flatShading: true }),
      button: new MeshLambertMaterial({ color: '#e0455d', flatShading: true }),
      dust: new MeshLambertMaterial({ color: '#fffaf0', flatShading: true, transparent: true, opacity: 0.75, depthWrite: false }),
    }),
    [],
  );

  // El sendero en Y: el principal hacia la cámara, las dos curvas y las dos entradas desde los costados.
  const path = useMemo(() => {
    const group = new Group();
    const half = 1.15;
    const joinZ = COUNT.enterZ + COUNT.radius;
    const pieces = (material: MeshLambertMaterial, extra: number, y: number) => {
      const main = new Mesh(new PlaneGeometry(2 * (half + extra), COUNT.exitZ + 6 - joinZ).rotateX(-Math.PI / 2), material);
      main.position.set(0, y, (joinZ + COUNT.exitZ + 6) / 2);
      group.add(main);
      for (const side of [-1, 1] as const) {
        // Las curvas (ver `pathPoint`): de la entrada al sendero principal.
        const bend = new Mesh(
          new RingGeometry(COUNT.radius - half - extra, COUNT.radius + half + extra, 24, 1, side === -1 ? 0 : Math.PI / 2, Math.PI / 2).rotateX(-Math.PI / 2),
          material,
        );
        bend.position.set(side * COUNT.radius, y, joinZ);
        const length = COUNT.enterX + 4 - COUNT.radius;
        const entry = new Mesh(new PlaneGeometry(length, 2 * (half + extra)).rotateX(-Math.PI / 2), material);
        entry.position.set(side * (COUNT.radius + length / 2), y, COUNT.enterZ);
        group.add(bend, entry);
      }
    };
    pieces(mats.edge, 0.15, 0.004);
    pieces(mats.path, 0, 0.008);
    return group;
  }, [mats]);

  // El bosque alrededor del sendero: árboles a los costados y al fondo, arbustos y flores (sin taparlo).
  const scenery = useMemo(() => {
    const group = new Group();
    const random = createRandom('count-forest');
    const trees = [roundTree(random), roundTree(random), pineTree(random), pineTree(random)];
    const bushes = [bush(random, false), bush(random, true), bush(random, false)];
    const flowers = [flower(random, 'rose'), flower(random, 'candle'), flower(random, 'pink')];
    const joinZ = COUNT.enterZ + COUNT.radius;
    // Qué tan lejos del sendero queda un punto (para no plantar nada encima).
    const clearance = (x: number, z: number) => {
      const main = z > joinZ ? Math.abs(x) : Infinity;
      const entry = Math.abs(x) > COUNT.radius ? Math.abs(z - COUNT.enterZ) : Infinity;
      const bend = z < joinZ && Math.abs(x) < COUNT.radius + 0.5 ? Math.abs(Math.hypot(Math.abs(x) - COUNT.radius, z - joinZ) - COUNT.radius) : Infinity;
      return Math.min(main, entry, bend) - 1.15;
    };
    const add = (geometry: (typeof trees)[number], x: number, z: number, scale: number) => {
      const mesh = new Mesh(geometry, mats.garden);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = random() * Math.PI * 2;
      mesh.scale.setScalar(scale);
      group.add(mesh);
    };
    const scatter = (count: number, room: number, place: () => [number, number], plant: (x: number, z: number) => void) => {
      for (let placed = 0, tries = 0; placed < count && tries < count * 30; tries++) {
        const [x, z] = place();
        if (clearance(x, z) < room) continue;
        plant(x, z);
        placed++;
      }
    };
    // Árboles a los costados (también entre las entradas y la cámara) y un bosque tupido al fondo.
    scatter(22, 1.6, () => [(random() < 0.5 ? -1 : 1) * (2.9 + random() * 7), -16 + random() * 21], (x, z) =>
      add(trees[Math.floor(random() * trees.length)], x, z, 0.8 + random() * 0.4),
    );
    scatter(14, 1.8, () => [-9 + random() * 18, -12.5 - random() * 5], (x, z) => add(trees[Math.floor(random() * trees.length)], x, z, 0.9 + random() * 0.3));
    scatter(22, 0.45, () => [-8 + random() * 16, -12 + random() * 15], (x, z) => add(bushes[Math.floor(random() * bushes.length)], x, z, 0.7 + random() * 0.4));
    // Un matorral en la horqueta, donde se juntan las dos ramas.
    for (const [x, z, k] of [
      [0, -11.3, 1.3],
      [-0.9, -11.6, 1],
      [0.95, -11.5, 1.1],
    ] as const)
      add(bushes[1], x, z, k);
    scatter(60, 0.1, () => [-7 + random() * 14, -12 + random() * 15], (x, z) => add(flowers[Math.floor(random() * flowers.length)], x, z, 0.9));
    return group;
  }, [mats]);

  // Los contadores de mano (un cuerpo metálico y el botón rojo), frente al pecho de cada uno.
  const clickers = useMemo(
    () =>
      chibis.map((chibi) => {
        const h = chibi.height / CHIBI_SCALE;
        const group = new Group();
        group.add(new Mesh(new BoxGeometry(0.1 * h, 0.07 * h, 0.05 * h), mats.clicker));
        const button = new Mesh(new BoxGeometry(0.035 * h, 0.03 * h, 0.035 * h), mats.button);
        button.position.set(0, 0.045 * h, 0);
        group.add(button);
        group.position.set(0, 0.42 * h, 0.17 * h);
        chibi.root.add(group);
        return { group, button, h };
      }),
    [chibis, mats],
  );

  // Polvito que levantan las patas: una sola malla instanciada (un solo dibujo para todas).
  const dust = useMemo(() => {
    const mesh = new InstancedMesh(new IcosahedronGeometry(0.09, 0), mats.dust, DUST);
    mesh.frustumCulled = false;
    const puffs = Array.from({ length: DUST }, () => ({ x: 0, z: 0, life: 0, size: 0 }));
    return { mesh, puffs, next: 0 };
  }, [mats]);

  useEffect(() => {
    chibis.forEach((chibi, seat) => {
      chibi.root.position.set(CHIBI_X[seat], 0, CHIBI_Z);
      chibi.root.rotation.y = FACING[seat];
    });
  }, [chibis]);

  // La manada de la ronda: se arma de nuevo al cambiar de ronda.
  const herd = useMemo(() => new Group(), []);
  // Los animales de la ronda, en 3D, en el cartel (delante de la cámara).
  const showcase = useMemo(() => new Group(), []);
  const showcaseRigs = useRef<AnimalRig[]>([]);
  const card = useMemo(() => {
    const mesh = new Mesh<BufferGeometry, MeshBasicMaterial>(new PlaneGeometry(1, 1), new MeshBasicMaterial({ color: PALETTE.dusk, transparent: true, opacity: 0, depthWrite: false, fog: false }));
    mesh.userData.key = '';
    showcase.add(mesh);
    return mesh;
  }, [showcase]);
  const rigs = useRef<AnimalRig[]>([]);
  const builtRound = useRef(-1);
  const bubbles = useRef<(HTMLDivElement | null)[]>([null, null]);
  const verdicts = useRef<(HTMLDivElement | null)[]>([null, null]);
  const lastT = useRef(-Infinity);
  const lastTap = useRef<[number, number]>([-1e9, -1e9]);
  const lastShown = useRef(0);
  const nextBeat = useRef(Infinity);
  const dustClock = useRef(0);
  const target = useMemo(() => new Vector3(), []);
  const look = useMemo(() => new Vector3(), []);
  const matrix = useMemo(() => new Matrix4(), []);

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const t = ctx.now();
    const previousT = lastT.current;
    lastT.current = t;
    const crossed = (at: number) => previousT < at && t >= at && t - at < 0.5;
    const round = countRoundAt(rounds, t);
    const outcome = ctx.outcome();

    if (builtRound.current !== round.index) {
      builtRound.current = round.index;
      herd.clear();
      rigs.current = round.herd.map((runner) => {
        const rig = makeAnimal(runner.kind);
        rig.group.visible = false;
        herd.add(rig.group);
        return rig;
      });
      showcase.clear();
      showcase.add(card);
      showcaseRigs.current = round.targets.map((kind) => {
        const rig = makeAnimal(kind);
        rig.group.getObjectByName('shadow')!.visible = false;
        showcase.add(rig.group);
        return rig;
      });
    }

    // Los animales, por el sendero: entran desde los costados (fuera de la pantalla) y doblan hacia la cámara.
    let watched: Vector3 | null = null;
    let closest = Infinity;
    dustClock.current += dt;
    const puffNow = dustClock.current > 0.09;
    if (puffNow) dustClock.current = 0;
    round.herd.forEach((runner, i) => {
      const rig = rigs.current[i];
      const s = runnerDistance(round, runner, t);
      rig.group.visible = s !== null;
      if (s === null) return;
      const point = pathPoint(s, runner.side, runner.x + Math.sin(s * 0.9 + i) * 0.06);
      rig.group.position.set(point.x, 0, point.z);
      rig.group.rotation.y = point.yaw;
      animate(rig, s, i * 0.37);
      // Levanta polvito de vez en cuando (los que saltan, al caer).
      if (puffNow && Math.random() < 0.35) puff(point.x - Math.sin(point.yaw) * 0.25, point.z - Math.cos(point.yaw) * 0.25);
      // Lo que miran los dos: el animal que va llegando a su altura.
      const ahead = CHIBI_Z + 1.5 - point.z;
      if (point.z > COUNT.enterZ + COUNT.radius && ahead > 0 && ahead < closest) {
        closest = ahead;
        watched = rig.group.position;
      }
    });

    function puff(x: number, z: number) {
      const p = dust.puffs[dust.next];
      dust.next = (dust.next + 1) % DUST;
      p.x = x + (Math.random() - 0.5) * 0.15;
      p.z = z + (Math.random() - 0.5) * 0.15;
      p.life = 1;
      p.size = 0.7 + Math.random() * 0.6;
    }
    dust.puffs.forEach((p, i) => {
      p.life = Math.max(0, p.life - dt * 1.8);
      const k = p.life;
      const scale = k > 0 ? p.size * (1.6 - k) * Math.min(1, k * 3) : 0;
      matrix.makeScale(scale, scale * 0.7, scale).setPosition(p.x, 0.05 + (1 - k) * 0.12, p.z);
      dust.mesh.setMatrixAt(i, matrix);
    });
    dust.mesh.instanceMatrix.needsUpdate = true;

    // La música de la manada: un galope que se apura en cada ronda y se calla cuando pasa el último.
    if (!outcome && t >= round.paradeAt - 0.2 && t < round.closeAt - COUNT.grace) {
      const beat = 60 / (132 + 12 * round.index);
      if (nextBeat.current < round.paradeAt || nextBeat.current > t + 1) nextBeat.current = round.paradeAt + Math.max(0, Math.ceil((t - round.paradeAt) / beat)) * beat;
      while (nextBeat.current < t + 0.15) {
        const n = Math.round((nextBeat.current - round.paradeAt) / beat);
        const delay = Math.max(0, nextBeat.current - t);
        // Galope: bombo, y dos golpecitos en tresillo antes del siguiente.
        ctx.sfx.kick(delay, n % 2 === 0 ? 0.22 : 0.14);
        ctx.sfx.hat(delay + (beat * 2) / 3, 0.035);
        ctx.sfx.hat(delay + (beat * 5) / 6, 0.025);
        if (n % 2 === 0) ctx.sfx.bass(GALLOP_BASS[(n / 2) % GALLOP_BASS.length], delay, 0.08, beat * 0.9);
        nextBeat.current += beat;
      }
    }

    const reveal = t >= round.revealAt;
    // Al mostrar cuánto contó cada uno, un sonido para el propio.
    const verdictAt = round.revealAt + VERDICT_AT;
    const verdictNow = crossed(verdictAt) && t < round.end;
    // El número de la revelación sube de a uno, con una notita que sube con él.
    if (!outcome && reveal && t < round.revealAt + COUNT_UP + 0.1) {
      const shown = Math.round(round.answer * clamp01((t - round.revealAt) / COUNT_UP));
      if (shown > lastShown.current) ctx.sfx.note(392 * 2 ** (shown / Math.max(1, round.answer)), 0.08);
      lastShown.current = shown;
    } else lastShown.current = 0;
    // El cartel: cada animal aparece con un «pop».
    round.targets.forEach((_, i) => {
      if (!outcome && crossed(round.startAt + SHOWCASE_POP + SHOWCASE_STEP * i)) ctx.sfx.pop();
    });
    if (!outcome && crossed(round.paradeAt)) ctx.sfx.go();

    for (const seat of [0, 1] as const) {
      const chibi = chibis[seat];
      const local = ctx.local.includes(seat);
      const counts = countsOf(seat);
      const count = counts?.[round.index] ?? null;
      const clicker = clickers[seat];
      chibi.reset();
      chibi.root.position.y = 0;
      const won = outcome?.complete && (outcome.winner === seat || outcome.winner === null);
      // Cómo le fue en la ronda, mientras se ve el veredicto: festeja, asiente o niega con la cabeza.
      const reacting = !outcome && t >= verdictAt && t < round.end && count !== null;
      const off = reacting ? countScore(round, count).off : null;
      if (won) {
        clicker.group.visible = false;
        chibi.root.position.y = chibi.celebrate(now);
      } else if (outcome?.complete) {
        clicker.group.visible = false;
        chibi.sulk(now);
      } else if (off === 0) {
        clicker.group.visible = false;
        chibi.root.position.y = chibi.celebrate(now);
      } else {
        clicker.group.visible = true;
        // Con el contador en las dos manos, frente al pecho; al tocar, baja un poquito y el botón se hunde.
        // Del otro no se ven los toques mientras pasa la manada (no vale copiarse).
        const since = local ? (now - tappedAt.current[seat]) / 1000 : 1;
        const press = since < 0.12 ? 1 - since / 0.12 : 0;
        const h = clicker.h;
        clicker.group.position.set(0, (0.42 - 0.015 * press) * h, 0.17 * h);
        clicker.button.position.y = (0.045 - 0.012 * press) * h;
        const slump = off !== null && off > 1 ? 1 : 0;
        chibi.turn('Spine', 6 + 4 * press + 12 * slump);
        if (off === 1) chibi.turn('Head', 10 + Math.sin(now / 110) * 12, 0, 0);
        else if (slump) chibi.turn('Head', 22, Math.sin(now / 120) * 28, 0);
        else if (watched && !reveal) {
          look.copy(watched as Vector3);
          chibi.root.worldToLocal(look);
          const yaw = Math.max(-70, Math.min(70, (Math.atan2(look.x, look.z) * 180) / Math.PI));
          chibi.turn('Head', 18, yaw, 0);
        } else chibi.turn('Head', 8 + Math.sin(now / 700 + seat) * 2, 0, 0);
        chibi.root.updateMatrixWorld(true);
        const at = (x: number) => chibi.root.localToWorld(target.set(x * h, (0.42 - 0.015 * press) * h, 0.15 * h));
        chibi.reach('Right', at(-0.05).clone(), chibi.root.localToWorld(new Vector3(-0.4 * h, 0.2 * h, -0.1 * h)));
        chibi.reach('Left', at(0.05).clone(), chibi.root.localToWorld(new Vector3(0.4 * h, 0.2 * h, -0.1 * h)));
      }

      // Arriba de la cabeza: cuánto lleva (el propio) mientras pasan; del otro, «?».
      const bubble = bubbles.current[seat];
      if (bubble) {
        const parading = !outcome && t >= round.paradeAt && t < round.revealAt + VERDICT_AT;
        const text = !parading ? '' : local ? String(count ?? 0) : '?';
        if (bubble.textContent !== text) bubble.textContent = text;
        bubble.style.opacity = parading ? '1' : '0';
        const since = local ? (now - tappedAt.current[seat]) / 1000 : 1;
        bubble.style.transform = `scale(${1 + 0.3 * Math.max(0, 1 - since / 0.15)})`;
        // Cada toque suelta un «+1» que sube y se desvanece.
        if (local && tappedAt.current[seat] !== lastTap.current[seat]) {
          lastTap.current[seat] = tappedAt.current[seat];
          if (parading && bubble.parentElement) floatPlusOne(bubble.parentElement);
        }
      }
      const verdict = verdicts.current[seat];
      if (verdict) {
        const showing = !outcome && t >= verdictAt && t < round.end;
        if (showing) {
          const key = `${round.index}:${count}`;
          if (verdict.dataset.key !== key) {
            verdict.dataset.key = key;
            const score = countScore(round, count);
            const known = count !== null;
            verdict.style.color = !known ? '#fff6ee' : score.off === 0 ? '#9ff08a' : score.off === 1 ? '#ffd166' : '#ffb3b3';
            const label = !known
              ? '…'
              : score.off === 0
                ? '¡Exacto! +3'
                : score.off === 1
                  ? '¡Casi! +1'
                  : `${count > round.answer ? 'Sobran' : 'Faltan'} ${score.off}`;
            verdict.innerHTML = `<div class="count-verdict-number">${known ? count : '?'}</div><div class="count-verdict-label">${label}</div>`;
          }
          const k = clamp01((t - verdictAt) / 0.25);
          verdict.style.opacity = String(Math.min(k, clamp01((round.end - t) / 0.4)));
          verdict.style.transform = `scale(${0.6 + 0.4 * easeOutBack(k)})`;
        } else verdict.style.opacity = '0';
      }
      if (verdictNow && local && !outcome) {
        const score = countScore(round, count);
        if (score.off === 0) ctx.sfx.sparkle();
        else if (score.off === 1) ctx.sfx.pop();
        else ctx.sfx.stumble();
      }
    }

    // La cámara: el sendero entero de alto, y los dos contadores de ancho.
    const aspect = size.width / Math.max(1, size.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(9, VISIBLE_WIDTH / 2 / (halfHeight * aspect));
    camera.position.copy(LOOK_AT).addScaledVector(VIEW_DIR, distance);
    camera.lookAt(LOOK_AT);
    camera.updateMatrixWorld();

    // El cartel: los animales en 3D, delante de la cámara; cada uno aparece de un saltito y salta en su lugar.
    const bannerK = (t - round.startAt) / (round.paradeAt - round.startAt);
    const banner = !outcome && t >= 0 && bannerK >= 0 && bannerK < 1;
    showcase.visible = banner;
    if (banner) {
      const shown = showcaseRigs.current.length;
      const leave = clamp01((1 - bannerK) / 0.15);
      // El recuadro: del tamaño del cartel, con la misma entrada y salida que su texto.
      const pixel = (2 * CARD.distance * Math.tan((camera.fov * Math.PI) / 360)) / size.height;
      const width = Math.min(CARD.maxWidth, size.width - 2 * CARD.margin);
      const key = `${width}:${size.height}`;
      if (card.userData.key !== key) {
        card.userData.key = key;
        card.geometry.dispose();
        card.geometry = roundedRect(width * pixel, CARD.height * pixel, CARD.radius * pixel);
      }
      const cy = BANNER_TOP * size.height + CARD.top + CARD.height / 2;
      const center = target.set(0, 1 - (cy / size.height) * 2, 0.5).unproject(camera).sub(camera.position).normalize();
      card.position.copy(camera.position).addScaledVector(center, CARD.distance);
      card.quaternion.copy(camera.quaternion);
      card.material.opacity = 0.62 * Math.min(1, bannerK / 0.12, leave);
      showcaseRigs.current.forEach((rig, i) => {
        const pop = Math.min(easeOutBack(clamp01((t - round.startAt - SHOWCASE_POP - SHOWCASE_STEP * i) / 0.3)), leave);
        const px = (i - (shown - 1) / 2) * showcaseWidth(shown);
        const py = BANNER_TOP * size.height + SHOWCASE_Y;
        const point = target.set((px / size.width) * 2, 1 - (py / size.height) * 2, 0.5).unproject(camera);
        point.sub(camera.position).normalize();
        rig.group.position.copy(camera.position).addScaledVector(point, SHOWCASE_DISTANCE);
        rig.group.quaternion.copy(camera.quaternion);
        // Un poco de lado (tres cuartos, mirando hacia el centro), meciéndose.
        rig.group.rotateY(Math.sign((shown - 1) / 2 - i) * 0.55 + Math.sin(now / 500 + i) * 0.25);
        rig.group.scale.setScalar(Math.max(0.001, (shown === 3 ? 0.72 : 0.85) * pop));
        animate(rig, now / 1400, i * 0.5);
      });
    }
  });

  return (
    <>
      <DaySky clouds={CLOUDS} />
      <fog attach="fog" args={[DAY.horizon, 22, 60]} />
      <ambientLight intensity={1.5} color="#fff2f2" />
      <directionalLight position={[4, 9, 5]} intensity={2.2} color="#fff1d6" />
      <mesh material={mats.grass} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -10]}>
        <planeGeometry args={[80, 80]} />
      </mesh>
      <primitive object={path} />
      <primitive object={scenery} />
      <primitive object={dust.mesh} />
      <primitive object={herd} />
      <primitive object={showcase} />
      {([0, 1] as const).map((seat) => (
        <primitive key={seat} object={chibis[seat].root}>
          <Html center position={[0, (chibis[seat].height / CHIBI_SCALE) * 1.2, 0]} zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
            <div style={nameTag}>{name(seat)}</div>
          </Html>
          <Html center position={[0, (chibis[seat].height / CHIBI_SCALE) * 1.55, 0]} zIndexRange={[3, 0]} style={{ pointerEvents: 'none' }}>
            <div ref={(node) => void (bubbles.current[seat] = node)} style={bubble} />
            <div ref={(node) => void (verdicts.current[seat] = node)} style={verdictStyle} />
          </Html>
        </primitive>
      ))}
    </>
  );
}

// Un rectángulo de esquinas redondeadas, centrado (en unidades del mundo).
function roundedRect(width: number, height: number, radius: number) {
  const [w, h, r] = [width / 2, height / 2, Math.min(radius, width / 2, height / 2)];
  const shape = new Shape();
  shape.moveTo(-w + r, -h);
  shape.lineTo(w - r, -h);
  shape.quadraticCurveTo(w, -h, w, -h + r);
  shape.lineTo(w, h - r);
  shape.quadraticCurveTo(w, h, w - r, h);
  shape.lineTo(-w + r, h);
  shape.quadraticCurveTo(-w, h, -w, h - r);
  shape.lineTo(-w, -h + r);
  shape.quadraticCurveTo(-w, -h, -w + r, -h);
  return new ShapeGeometry(shape, 6);
}

// Un «+1» que sale de la burbuja, sube y se desvanece.
function floatPlusOne(container: HTMLElement) {
  const plus = document.createElement('div');
  plus.textContent = '+1';
  Object.assign(plus.style, floaterStyle);
  plus.style.left = `${50 + (Math.random() - 0.5) * 40}%`;
  container.appendChild(plus);
  plus.animate(
    [
      { transform: 'translate(-50%, 0) scale(0.6)', opacity: 1 },
      { transform: 'translate(-50%, -16px) scale(1.15)', opacity: 1, offset: 0.3 },
      { transform: 'translate(-50%, -44px) scale(1)', opacity: 0 },
    ],
    { duration: 650, easing: 'ease-out' },
  ).onfinish = () => plus.remove();
}

type HudProps = {
  ctx: MinigameContext;
  rounds: CountRound[];
  countsOf: (seat: Seat) => number[] | null;
  previews: Previews;
  onTap: (seat: Seat) => void;
};

function Hud({ ctx, rounds, countsOf, previews, onTap }: HudProps) {
  const [, setTick] = useState(0);
  useEffect(() => {
    let frame = 0;
    const loop = () => {
      setTick((n) => n + 1);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, []);
  const t = ctx.now();
  const round = countRoundAt(rounds, t);
  const pair = ctx.local.length === 2;
  const ended = ctx.outcome() !== null || ctx.stopped();
  // Los puntos de cada uno, sumando solo las rondas ya reveladas.
  const scoreOf = (seat: Seat) =>
    rounds.reduce((sum, r) => (t >= r.revealAt + VERDICT_AT ? sum + countScore(r, countsOf(seat)?.[r.index] ?? null).points : sum), 0);
  const bannerK = (t - round.startAt) / (round.paradeAt - round.startAt);
  const showBanner = !ended && t >= 0 && bannerK >= 0 && bannerK < 1;
  const bannerOpacity = showBanner ? Math.min(1, bannerK / 0.12, (1 - bannerK) / 0.15) : 0;
  const armed = !ended && t >= round.paradeAt && t <= round.closeAt;
  const revealing = !ended && t >= round.revealAt && t < round.end;
  const rising = clamp01((t - round.revealAt) / COUNT_UP);
  const final = round.index === rounds.length - 1;
  const picture = (animal: Animal, size: number) =>
    previews[animal] ? <img src={previews[animal]} width={size} height={size} alt={animal} style={{ display: 'block' }} /> : <span style={{ width: size, height: size }} />;
  return (
    <>
      <style>{CSS}</style>
      {([0, 1] as const).map((seat) => (
        <div key={seat} style={panel(seat)}>
          <div style={panelName}>{name(seat)}</div>
          <div style={panelScore}>{scoreOf(seat)}</div>
        </div>
      ))}
      {!ended && t >= 0 && !showBanner && (
        <div style={roundBadge}>
          {round.targets.map((animal) => (
            <span key={animal}>{picture(animal, 26)}</span>
          ))}
          <span>
            · {round.index + 1}/{rounds.length}
          </span>
        </div>
      )}
      {showBanner && (
        // Los animales se ven en 3D en el hueco del medio (los dibuja la escena).
        <div style={{ ...banner, opacity: bannerOpacity }}>
          <div style={bannerRound}>{final ? '¡Ronda final!' : `Ronda ${round.index + 1}`}</div>
          <div style={showcaseRow}>
            {round.targets.map((animal) => (
              <div key={animal} style={{ ...showcaseColumn, width: showcaseWidth(round.targets.length) }}>
                <div style={{ height: 124 }} />
                <div style={showcaseName}>{ANIMAL_PLURAL[animal]}</div>
              </div>
            ))}
          </div>
          <div style={bannerText}>{round.targets.length === 1 ? '¡A contar!' : '¡Cuéntalos juntos!'}</div>
        </div>
      )}
      {revealing && (
        <div style={{ ...revealCard, opacity: Math.min(1, (t - round.revealAt) / 0.2, (round.end - t) / 0.4) }}>
          <div style={revealLabel}>Eran</div>
          <div style={revealNumber}>{Math.round(round.answer * rising)}</div>
          <div style={revealRow}>
            {round.targets.map((animal, i) => (
              <div key={animal} style={revealColumn}>
                {picture(animal, 36)}
                {round.targets.length > 1 && <span style={revealEach}>{Math.round(round.each[i] * rising)}</span>}
              </div>
            ))}
          </div>
        </div>
      )}
      <div style={buttonsRow(ended)}>
        {ctx.local.map((seat) => (
          <button
            key={seat}
            className="count-button"
            style={tapButton(pair, armed)}
            onPointerDown={(event) => {
              event.preventDefault();
              onTap(seat);
            }}
            onContextMenu={(event) => event.preventDefault()}
            aria-label="Contar"
          >
            <span style={buttonPictures}>
              {round.targets.map((animal) => (
                <span key={animal}>{picture(animal, pair ? 30 : round.targets.length === 3 ? 40 : 48)}</span>
              ))}
            </span>
            <span style={buttonLabel(pair)}>¡Contar!</span>
            {pair && <span style={buttonName}>{name(seat)}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

const CSS = `
.count-button { transition: transform 50ms ease-out, filter 50ms, opacity 200ms; }
.count-button:active { transform: scale(0.95); filter: brightness(1.12); }
.count-verdict-number { font: italic 900 44px ${SERIF}; line-height: 44px; }
.count-verdict-label { font: italic 800 16px ${SERIF}; white-space: nowrap; }
`;

const nameTag: CSSProperties = {
  font: `600 11px ${SANS}`,
  color: COLORS.overlayText,
  background: COLORS.overlay,
  padding: '1px 7px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
};
const bubble: CSSProperties = {
  minWidth: 38,
  padding: '2px 10px',
  borderRadius: 14,
  background: '#fff6ee',
  color: PALETTE.dusk,
  font: `italic 900 24px ${SERIF}`,
  textAlign: 'center',
  whiteSpace: 'nowrap',
  boxShadow: `0 3px 0 ${alpha(PALETTE.dusk, 0.3)}`,
  opacity: 0,
  transition: 'opacity 200ms',
};
const floaterStyle: Partial<CSSStyleDeclaration> = {
  position: 'absolute',
  top: '-6px',
  font: `italic 900 20px ${SERIF}`,
  color: '#fff6ee',
  textShadow: `0 2px 0 #e0455d, 0 0 8px ${alpha(PALETTE.dusk, 0.5)}`,
  pointerEvents: 'none',
  whiteSpace: 'nowrap',
};
const verdictStyle: CSSProperties = {
  position: 'absolute',
  left: '50%',
  top: '50%',
  translate: '-50% -70%',
  textAlign: 'center',
  whiteSpace: 'nowrap',
  opacity: 0,
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 12px ${alpha(PALETTE.dusk, 0.7)}`,
};
const banner: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: `${BANNER_TOP * 100}%`,
  transform: 'translateX(-50%)',
  zIndex: 3,
  textAlign: 'center',
  pointerEvents: 'none',
};
const shadow = `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 14px ${alpha(PALETTE.dusk, 0.6)}`;
// Alto fijo: la escena pone los animales justo debajo (ver SHOWCASE_Y).
const bannerRound: CSSProperties = { height: 34, font: `italic 800 24px ${SERIF}`, lineHeight: '34px', color: '#fff6ee', textShadow: shadow, whiteSpace: 'nowrap' };
const showcaseRow: CSSProperties = { display: 'flex', justifyContent: 'center', gap: 0 };
const showcaseColumn: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center' };
const showcaseName: CSSProperties = {
  padding: '1px 12px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.6),
  font: `italic 800 18px ${SERIF}`,
  color: '#fff6ee',
  whiteSpace: 'nowrap',
};
const bannerText: CSSProperties = { font: `italic 900 30px ${SERIF}`, color: '#fff6ee', textShadow: `0 3px 0 #e0455d, 0 8px 22px ${alpha(PALETTE.dusk, 0.6)}`, whiteSpace: 'nowrap' };
const revealCard: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: '30%',
  transform: 'translate(-50%, -50%)',
  zIndex: 3,
  padding: '8px 22px 10px',
  borderRadius: 18,
  background: alpha(PALETTE.dusk, 0.7),
  textAlign: 'center',
  pointerEvents: 'none',
};
const revealLabel: CSSProperties = { font: `italic 700 17px ${SERIF}`, color: '#fff6ee', whiteSpace: 'nowrap' };
const revealRow: CSSProperties = { display: 'flex', gap: 10, justifyContent: 'center' };
const revealColumn: CSSProperties = { display: 'flex', alignItems: 'center' };
const revealEach: CSSProperties = { font: `italic 800 18px ${SERIF}`, color: '#fff6ee' };
const revealNumber: CSSProperties = { font: `italic 900 64px ${SERIF}`, lineHeight: 1, color: PALETTE.candle };

const panel = (seat: Seat): CSSProperties => ({
  position: 'fixed',
  top: 'max(48px, calc(env(safe-area-inset-top) + 40px))',
  [seat === 0 ? 'left' : 'right']: 10,
  zIndex: 2,
  minWidth: 76,
  padding: '5px 10px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.6),
  border: `1px solid ${COLORS.line}`,
  textAlign: seat === 0 ? 'left' : 'right',
  pointerEvents: 'none',
});
const panelName: CSSProperties = { font: `600 11px ${SANS}`, color: COLORS.muted };
const panelScore: CSSProperties = { font: `italic 800 22px ${SERIF}`, color: PALETTE.pink, lineHeight: 1.1 };
const roundBadge: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: 'max(54px, calc(env(safe-area-inset-top) + 46px))',
  transform: 'translateX(-50%)',
  zIndex: 2,
  padding: '4px 12px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.6),
  display: 'flex',
  alignItems: 'center',
  gap: 2,
  font: `italic 700 15px ${SERIF}`,
  color: PALETTE.pink,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};
const buttonsRow = (ended: boolean): CSSProperties => ({
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(18px, env(safe-area-inset-bottom))',
  zIndex: 2,
  display: 'flex',
  justifyContent: 'center',
  gap: 12,
  padding: '0 16px',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  opacity: ended ? 0 : 1,
  transition: 'opacity 300ms',
});
const tapButton = (pair: boolean, armed: boolean): CSSProperties => ({
  flex: 1,
  maxWidth: pair ? 170 : 320,
  height: pair ? 76 : 96,
  borderRadius: 26,
  border: 'none',
  padding: 0,
  display: 'flex',
  flexDirection: pair ? 'column' : 'row',
  alignItems: 'center',
  justifyContent: 'center',
  gap: pair ? 0 : 8,
  background: `radial-gradient(circle at 35% 25%, #ffffff55, transparent 60%), #e0455d`,
  boxShadow: `0 4px 0 ${alpha(PALETTE.dusk, 0.35)}, 0 6px 16px ${alpha(PALETTE.dusk, 0.35)}`,
  color: '#fff6ee',
  opacity: armed ? 1 : 0.45,
  touchAction: 'none',
});
const buttonLabel = (pair: boolean): CSSProperties => ({ font: `italic 900 ${pair ? 18 : 28}px ${SERIF}` });
const buttonPictures: CSSProperties = { display: 'flex', alignItems: 'center' };
const buttonName: CSSProperties = { font: `600 10px ${SANS}`, marginTop: 1 };
