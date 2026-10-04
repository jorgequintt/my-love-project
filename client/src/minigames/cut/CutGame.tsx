import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  AdditiveBlending,
  BoxGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  ConeGeometry,
  Path,
  PlaneGeometry,
  RingGeometry,
  Shape,
  ShapeGeometry,
  SphereGeometry,
  TorusGeometry,
  Vector3,
  type Material,
  type PerspectiveCamera,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { CUT, Samurai, bambooY, cutFinish, cutHeight, cutProgress, cutRoundAt, cutRounds, cutScore, type CutRound } from '@shared/minigames/cut.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { blossomTree } from '../../garden/assets';
import { DaySky, SUNSET } from '../DaySky';
import type { MinigameContext } from '../types';

// Un torneo de samuráis en un patio de arena, con público en las gradas. Cada ronda: cartel y tambores, los
// bambúes bajan y quedan colgando asomados arriba; silencio y viento; los sueltan; un corte; la mitad de
// arriba sigue cayendo y la de abajo sale volando; después suben las dos mitades de arriba lado a lado,
// alineadas por el corte, y recién ahí se ven los puntos.
const SAMURAI_X: readonly [number, number] = [-1.15, 1.15];
const BAMBOO_X: readonly [number, number] = [-0.45, 0.45];
// Dónde se muestran las mitades para comparar: al centro, con el corte a esta altura.
const DISPLAY_X: readonly [number, number] = [-0.3, 0.3];
const DISPLAY_LINE = 1.35;
// El foso en el medio del patio: ahí caen las mitades de arriba (y de ahí suben para el juicio).
const PIT = { halfW: 0.66, z: 0.15, halfD: 0.3, depth: 4 };
const CHIBI_SCALE = 0.8;
const VISIBLE_WIDTH = 3.3;
const RADIUS = 0.12;
// El bambú se arma en rodajas, para poder partirlo justo donde pasó la hoja.
const SLICE = 0.05;
const SLICES = Math.round(CUT.length / SLICE);
// El corte dura esto: el desenvaine de un solo movimiento, rápido.
const SLASH = 0.11;
// La tensión del silencio (viñeta y cámara que se acerca) crece muy despacio: llega al máximo en estos segundos.
const TENSION_RISE = 8;
const TENSION_FALL = 1.5;
const REPORT_EVERY_MS = 100;
const CLOUDS = { x: [-16, 16], y: [6, 12], z: [-34, -20], count: 8 } as const;
// Numerales japoneses para el cartel de cada ronda.
const NUMERALS = ['一', '二', '三', '四', '五', '六', '七', '八', '九'];

const KEYS: Record<Seat, string[]> = { 0: ['Space', 'KeyW'], 1: ['ArrowUp', 'Enter'] };

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const easeOutBack = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

export function CutGame({ ctx }: { ctx: MinigameContext }) {
  const rounds = useMemo(() => cutRounds(ctx.seed), [ctx.seed]);
  const samurais = useMemo(() => {
    const pair = [new Samurai(rounds), new Samurai(rounds)] as const;
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!);
    return pair;
  }, [rounds, ctx]);
  // Los cortes del otro, que llegan por red.
  const remoteCuts = useRef<[(number | null)[], (number | null)[]]>([rounds.map(() => null), rounds.map(() => null)]);
  const reported = useRef<[boolean, boolean]>([false, false]);
  if (import.meta.env.DEV) (window as unknown as { __cut: unknown }).__cut = { rounds, samurais, now: ctx.now };

  const cutsOf = (seat: Seat) => (ctx.local.includes(seat) ? samurais[seat].cuts : remoteCuts.current[seat]);

  const slash = (seat: Seat) => {
    if (!ctx.local.includes(seat)) return;
    samurais[seat].cut(ctx.now());
  };
  const handlers = useRef({ slash });
  handlers.current = { slash };

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      for (const seat of ctx.local) {
        const keys = ctx.local.length === 1 ? [...KEYS[0], ...KEYS[1]] : KEYS[seat];
        if (!keys.includes(event.code)) continue;
        event.preventDefault();
        handlers.current.slash(seat);
        return;
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [ctx]);

  // Al terminar la última ronda (o si se corta la partida), cada uno manda su total.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = ctx.now();
      if (t < rounds[rounds.length - 1].end && !ctx.stopped()) return;
      for (const seat of ctx.local) {
        if (reported.current[seat]) continue;
        reported.current[seat] = true;
        ctx.finish(seat, cutFinish(samurais[seat]));
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [ctx, rounds, samurais]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 45, near: 0.1, far: 100, position: [0, 1.6, 6] }} style={{ position: 'fixed', inset: 0, background: SUNSET.horizon }}>
        <Suspense fallback={null}>
          <CutScene ctx={ctx} rounds={rounds} samurais={samurais} remoteCuts={remoteCuts} cutsOf={cutsOf} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} rounds={rounds} cutsOf={cutsOf} onSlash={(seat) => handlers.current.slash(seat)} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  rounds: CutRound[];
  samurais: readonly [Samurai, Samurai];
  remoteCuts: React.RefObject<[(number | null)[], (number | null)[]]>;
  cutsOf: (seat: Seat) => (number | null)[];
};

type Bamboo = { group: Group; slices: Mesh[]; top: Group; bottom: Group; marker: Mesh; ghost: Mesh };
type Particle = { mesh: Mesh; v: Vector3; life: number; max: number; spin: number };

function CutScene({ ctx, rounds, samurais, remoteCuts, cutsOf }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);

  const mats = useMemo(
    () => ({
      sand: new MeshLambertMaterial({ color: '#ead9b4', flatShading: true }),
      deck: new MeshLambertMaterial({ color: '#a8794f', flatShading: true }),
      stand: new MeshLambertMaterial({ color: '#8a6446', flatShading: true }),
      bamboo: new MeshLambertMaterial({ color: '#a3d46c', flatShading: true }),
      node: new MeshLambertMaterial({ color: '#6fa24c', flatShading: true }),
      cutFace: new MeshLambertMaterial({ color: '#f3edc8', flatShading: true }),
      pitWall: new MeshLambertMaterial({ color: '#4a3a3a', flatShading: true }),
      pitFloor: new MeshBasicMaterial({ color: '#1c1419' }),
      rim: new MeshLambertMaterial({ color: '#b9b0a6', flatShading: true }),
      mountain: new MeshLambertMaterial({ color: '#7d5f93', flatShading: true }),
      snow: new MeshLambertMaterial({ color: '#ffd9cf', flatShading: true }),
      // Los cerezos del jardín tienen tonos de atardecer: de día se los aclara.
      sakura: new MeshLambertMaterial({ vertexColors: true, flatShading: true, emissive: '#4a2a36' }),
      trail: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
      shock: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
      marker: new MeshLambertMaterial({ color: '#e0455d', flatShading: true }),
      ghost: new MeshBasicMaterial({ color: '#e0455d', transparent: true, opacity: 0.6, depthWrite: false }),
      board: new MeshLambertMaterial({ color: '#3a2a26', flatShading: true }),
      boardTrim: new MeshLambertMaterial({ color: '#c8a15a', flatShading: true }),
      line: new MeshBasicMaterial({ color: '#fff3c4', transparent: true, opacity: 0.85, depthWrite: false }),
      judge: new MeshBasicMaterial({ color: '#ffd166', transparent: true, opacity: 0.9, depthWrite: false }),
      blade: new MeshLambertMaterial({ color: '#e8eef4', flatShading: true }),
      hilt: new MeshLambertMaterial({ color: '#2b2230', flatShading: true }),
      guard: new MeshLambertMaterial({ color: '#d4a83a', flatShading: true }),
      band: new MeshLambertMaterial({ color: '#f4efe6', flatShading: true }),
      dot: new MeshLambertMaterial({ color: '#e0455d', flatShading: true }),
      chip: new MeshLambertMaterial({ color: '#b9dc84', flatShading: true }),
      spark: new MeshBasicMaterial({ color: '#ffe27a' }),
      petal: new MeshBasicMaterial({ color: '#ffc4d8', side: DoubleSide }),
      slash: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0, blending: AdditiveBlending, depthWrite: false, side: DoubleSide }),
      banners: ['#c8373f', '#f4efe6', '#3b4a7a', '#c8373f'].map((c) => new MeshLambertMaterial({ color: c, side: DoubleSide, flatShading: true })),
      skin: new MeshLambertMaterial({ color: '#f0c9a8', flatShading: true }),
      people: ['#c8373f', '#3b4a7a', '#e9a23b', '#6f9460', '#9b6fb0', '#f4efe6', '#4b3b52'].map((c) => new MeshLambertMaterial({ color: c, flatShading: true })),
    }),
    [],
  );

  // Un bambú por jugador (se reusa en cada ronda): rodajas con nudos, la marca roja y su «fantasma» (dónde
  // estaba la marca si quedó en la mitad que salió volando).
  const bamboos = useMemo(
    () =>
      ([0, 1] as const).map((): Bamboo => {
        const group = new Group();
        const top = new Group();
        const bottom = new Group();
        group.add(top, bottom);
        const geo = new CylinderGeometry(RADIUS, RADIUS, SLICE, 10);
        const nodeGeo = new CylinderGeometry(RADIUS * 1.12, RADIUS * 1.12, SLICE * 0.6, 10);
        const slices = Array.from({ length: SLICES }, (_, i) => {
          const node = i % 8 === 0;
          const slice = new Mesh(node ? nodeGeo : geo, node ? mats.node : mats.bamboo);
          slice.position.y = (i + 0.5) * SLICE;
          return slice;
        });
        // La marca: una franja roja alrededor del bambú (cortar dentro de ella es perfecto).
        const marker = new Mesh(new CylinderGeometry(RADIUS * 1.08, RADIUS * 1.08, CUT.band, 18, 1, true), mats.marker);
        const ghost = new Mesh(new CylinderGeometry(RADIUS * 1.08, RADIUS * 1.08, CUT.band, 18, 1, true), mats.ghost);
        ghost.visible = false;
        return { group, slices, top, bottom, marker, ghost };
      }),
    [mats],
  );

  // La cara del corte (un disco claro en la base de la mitad de arriba).
  const cutFaces = useMemo(() => ([0, 1] as const).map(() => new Mesh(new CylinderGeometry(RADIUS * 0.98, RADIUS * 0.98, 0.012, 10), mats.cutFace)), [mats]);

  // El destello del corte: un arco de luz que cruza el bambú y se abre.
  const slashes = useMemo(
    () =>
      ([0, 1] as const).map(() => {
        const mesh = new Mesh(new RingGeometry(0.5, 0.58, 32, 1, Math.PI * 0.15, Math.PI * 0.7), mats.slash.clone());
        mesh.scale.set(1, 0.22, 1);
        mesh.visible = false;
        return mesh;
      }),
    [mats],
  );

  const katanas = useMemo(() => chibis.map(() => makeKatana(mats)), [chibis, mats]);
  const sayas = useMemo(() => chibis.map(() => makeSaya(mats)), [chibis, mats]);

  // El fondo: cerezos en flor detrás de las gradas y montañas nevadas en el horizonte.
  const scenery = useMemo(() => {
    const group = new Group();
    const random = createRandom('sakura');
    const variants = [blossomTree(random), blossomTree(random), blossomTree(random)];
    const spots: [number, number, number][] = [
      [-8.5, -11, 0.8],
      [-5.5, -12.5, 0.7],
      [-2.6, -11.5, 0.75],
      [0.4, -13, 0.65],
      [3, -11.2, 0.8],
      [6, -12.4, 0.7],
      [9, -11, 0.8],
    ];
    spots.forEach(([x, z, size], i) => {
      const tree = new Mesh(variants[i % variants.length], mats.sakura);
      tree.position.set(x, 0, z);
      tree.rotation.y = random() * Math.PI * 2;
      tree.scale.setScalar(size);
      group.add(tree);
    });
    const peaks: [number, number, number, number][] = [
      [-42, -62, 16, 15],
      [-18, -70, 22, 20],
      [6, -66, 18, 16],
      [30, -72, 24, 21],
      [52, -60, 15, 13],
    ];
    for (const [x, z, radius, height] of peaks) {
      const peak = new Mesh(new ConeGeometry(radius, height, 7), mats.mountain);
      peak.position.set(x, height / 2 - 1, z);
      const cap = new Mesh(new ConeGeometry(radius * 0.32, height * 0.32, 7), mats.snow);
      cap.position.set(x, height - 1 - height * 0.16, z);
      group.add(peak, cap);
    }
    return group;
  }, [mats]);

  // El suelo de arena con el foso recortado, sus paredes, el fondo oscuro y un borde de piedra.
  const ground = useMemo(() => {
    const group = new Group();
    const shape = new Shape();
    shape.moveTo(-30, -20);
    shape.lineTo(30, -20);
    shape.lineTo(30, 45);
    shape.lineTo(-30, 45);
    shape.closePath();
    const hole = new Path();
    // El plano se acuesta con rotateX(-90°): la Y de la forma es la −Z del mundo.
    hole.moveTo(-PIT.halfW, -(PIT.z + PIT.halfD));
    hole.lineTo(-PIT.halfW, -(PIT.z - PIT.halfD));
    hole.lineTo(PIT.halfW, -(PIT.z - PIT.halfD));
    hole.lineTo(PIT.halfW, -(PIT.z + PIT.halfD));
    hole.closePath();
    shape.holes.push(hole);
    const sand = new Mesh(new ShapeGeometry(shape).rotateX(-Math.PI / 2), mats.sand);
    group.add(sand);
    const wall = (w: number, d: number, x: number, z: number) => {
      const mesh = new Mesh(new BoxGeometry(w, PIT.depth, d), mats.pitWall);
      mesh.position.set(x, -PIT.depth / 2, z);
      group.add(mesh);
    };
    wall(PIT.halfW * 2 + 0.1, 0.05, 0, PIT.z - PIT.halfD - 0.025);
    wall(PIT.halfW * 2 + 0.1, 0.05, 0, PIT.z + PIT.halfD + 0.025);
    wall(0.05, PIT.halfD * 2, -PIT.halfW - 0.025, PIT.z);
    wall(0.05, PIT.halfD * 2, PIT.halfW + 0.025, PIT.z);
    const floor = new Mesh(new PlaneGeometry(PIT.halfW * 2, PIT.halfD * 2).rotateX(-Math.PI / 2), mats.pitFloor);
    floor.position.set(0, -PIT.depth + 0.02, PIT.z);
    group.add(floor);
    const rim = (w: number, d: number, x: number, z: number) => {
      const mesh = new Mesh(new BoxGeometry(w, 0.06, d), mats.rim);
      mesh.position.set(x, 0.03, z);
      group.add(mesh);
    };
    rim(PIT.halfW * 2 + 0.24, 0.12, 0, PIT.z - PIT.halfD - 0.06);
    rim(PIT.halfW * 2 + 0.24, 0.12, 0, PIT.z + PIT.halfD + 0.06);
    rim(0.12, PIT.halfD * 2, -PIT.halfW - 0.06, PIT.z);
    rim(0.12, PIT.halfD * 2, PIT.halfW + 0.06, PIT.z);
    return group;
  }, [mats]);

  // La estela de la hoja: un abanico de luz que sigue el arco del corte y se apaga.
  const trails = useMemo(
    () =>
      chibis.map(() => {
        const mesh = new Mesh(new RingGeometry(0.1, 0.2, 8), mats.trail.clone());
        mesh.visible = false;
        return mesh;
      }),
    [chibis, mats],
  );
  // La onda del corte: un anillo plano que se abre alrededor del bambú.
  const shocks = useMemo(
    () =>
      ([0, 1] as const).map(() => {
        const mesh = new Mesh(new RingGeometry(0.9, 1, 32).rotateX(-Math.PI / 2), mats.shock.clone());
        mesh.visible = false;
        return mesh;
      }),
    [mats],
  );
  const streaks = useRef<(HTMLDivElement | null)[]>([null, null]);
  const shake = useRef(0);
  const punch = useRef(0);
  if (import.meta.env.DEV) (window as unknown as { __cutScene: unknown }).__cutScene = { chibis };

  // Las gradas con público y las banderas (nobori), que se mueven con el viento.
  const arena = useMemo(() => {
    const group = new Group();
    const random = createRandom('torneo');
    const crowd: { mesh: Group; phase: number; base: number }[] = [];
    for (let tier = 0; tier < 3; tier++) {
      const z = -5.6 - tier * 0.6;
      const y = 0.3 + tier * 0.4;
      const step = new Mesh(new BoxGeometry(12, y, 0.6), mats.stand);
      step.position.set(0, y / 2, z);
      group.add(step);
      for (let i = 0; i < 20; i++) {
        const person = new Group();
        const body = new Mesh(new CylinderGeometry(0.11, 0.14, 0.34, 6), mats.people[Math.floor(random() * mats.people.length)]);
        body.position.y = 0.17;
        const head = new Mesh(new SphereGeometry(0.1, 7, 5), mats.skin);
        head.position.y = 0.43;
        person.add(body, head);
        const x = -5.2 + i * 0.55 + (random() - 0.5) * 0.15;
        person.position.set(x, y, z + (random() - 0.5) * 0.1);
        group.add(person);
        crowd.push({ mesh: person, phase: random() * Math.PI * 2, base: y });
      }
    }
    const banners: Mesh[] = [];
    [-2.6, -2.05, 2.05, 2.6].forEach((x, i) => {
      const pole = new Mesh(new CylinderGeometry(0.025, 0.025, 2.6, 5), mats.stand);
      pole.position.set(x, 1.3, -3.2);
      const banner = new Mesh(new PlaneGeometry(0.34, 1.3, 1, 4).translate(0.17, 0, 0), mats.banners[i]);
      banner.position.set(x, 1.9, -3.2);
      group.add(pole, banner);
      banners.push(banner);
    });
    return { group, crowd, banners };
  }, [mats]);

  const particles = useMemo(() => {
    const group = new Group();
    const pool = (count: number, geo: BoxGeometry | PlaneGeometry, material: Material) =>
      Array.from({ length: count }, (): Particle => {
        const mesh = new Mesh(geo, material);
        mesh.visible = false;
        group.add(mesh);
        return { mesh, v: new Vector3(), life: 0, max: 1, spin: 0 };
      });
    return {
      group,
      chips: pool(30, new BoxGeometry(0.05, 0.02, 0.03), mats.chip),
      sparks: pool(30, new BoxGeometry(0.03, 0.03, 0.03), mats.spark),
      petals: pool(40, new PlaneGeometry(0.06, 0.04), mats.petal),
    };
  }, [mats]);

  const popups = useRef<(HTMLDivElement | null)[]>([null, null]);
  const flash = useRef<HTMLDivElement | null>(null);
  const frames = useRef(0);
  const lastReport = useRef(0);
  // Qué ronda y corte están armados en cada bambú (para rearmarlo solo cuando cambia).
  const built = useRef<[string, string]>(['', '']);
  const slashed = useRef<[string, string]>(['', '']);
  const scheduled = useRef(-1);
  const revealed = useRef(-1);
  const lastPetal = useRef(0);

  useEffect(() => {
    chibis.forEach((chibi, seat) => {
      // Parado en su tarima, con la hoja a la altura del pecho.
      chibi.root.position.set(SAMURAI_X[seat], CUT.bladeY - chibi.height * CHEST_Y, 0);
      // Casi de frente, apenas girado hacia su bambú: el desenvaine barre desde la vaina (afuera) hacia adentro,
      // cruza el bambú y termina del lado de adentro, a la vista.
      chibi.root.rotation.y = BASE_YAW[seat];
      const h = chibi.height / CHIBI_SCALE;
      katanas[seat].group.scale.setScalar(h);
      chibi.root.add(katanas[seat].group);
      // La vaina (saya) en la cadera (la izquierda de ella; la derecha de él, que está espejado); cada pose la acomoda.
      sayas[seat].scale.setScalar(h);
      chibi.root.add(sayas[seat]);
      // La estela gira alrededor del hombro, a la altura de la hoja (espejada para quien corta con la izquierda).
      trails[seat].position.copy(mirror(seat as Seat, SHOULDER.clone())).multiplyScalar(h);
      trails[seat].position.y = CHEST_Y * h;
      trails[seat].scale.set(MIRROR[seat], 1, 1);
      // Inclinada hacia la cámara: acostada del todo, se vería de canto.
      trails[seat].rotation.x = 0.35;
      chibi.root.add(trails[seat]);
      // Vincha (hachimaki) blanca con el sol rojo.
      const head = chibi.headLocal(new Vector3());
      const band = new Mesh(new TorusGeometry(0.19 * h, 0.02 * h, 5, 16).rotateX(Math.PI / 2), mats.band);
      band.position.set(0, 0.84 * h - head.y, 0);
      const dot = new Mesh(new BoxGeometry(0.05 * h, 0.04 * h, 0.02 * h), mats.dot);
      dot.position.set(0, 0.84 * h - head.y, 0.195 * h);
      chibi.bones.Head.add(band, dot);
    });
  }, [chibis, katanas, mats, sayas, trails]);

  // El veredicto: los puntos, bien grandes, y arriba en chiquito qué pasó («¡Perfecto!», «Al aire»…).
  const popup = (seat: Seat, points: number, label: string | null, color: string) => {
    const node = popups.current[seat];
    if (!node) return;
    const top = document.createElement('div');
    top.textContent = label ?? '';
    Object.assign(top.style, verdictLabel);
    const big = document.createElement('div');
    big.textContent = String(points);
    Object.assign(big.style, verdictPoints);
    node.replaceChildren(top, big);
    node.style.color = color;
    node.animate(
      [
        { opacity: 0, transform: 'translateY(10px) scale(0.5)' },
        { opacity: 1, transform: 'translateY(-4px) scale(1.25)', offset: 0.15 },
        { opacity: 1, transform: 'translateY(-6px) scale(1)', offset: 0.85 },
        { opacity: 0, transform: 'translateY(-12px) scale(1)' },
      ],
      { duration: (CUT.reveal - 0.2) * 1000, easing: 'ease-out' },
    );
  };

  const burst = (pool: Particle[], at: Vector3, count: number, speed: number, up: number, life: number) => {
    let n = 0;
    for (const p of pool) {
      if (p.life > 0) continue;
      p.mesh.position.copy(at);
      p.v.set((Math.random() - 0.5) * speed, up * (0.4 + Math.random()), (Math.random() - 0.2) * speed * 0.6);
      p.life = p.max = life * (0.7 + Math.random() * 0.6);
      p.spin = (Math.random() - 0.5) * 16;
      p.mesh.visible = true;
      if (++n >= count) break;
    }
  };

  // Música de la presentación (tambores y koto en escala japonesa) y el viento del silencio; se agenda
  // al empezar cada ronda, con el reloj del juego (igual en los dos teléfonos).
  // La presentación de cada ronda, solo con tambores en una sala de piedra: dos golpes de o-daiko (el tambor
  // enorme) mientras el público murmura; un ritmo de taiko que sube de tono y de prisa, con el shime
  // respondiendo; un redoble hasta un golpe final; y el «chon, chon» de las tablitas de madera: silencio. Ahí el
  // público se calla, ellos se ponen en guardia y empieza el viento. Todo con el reloj del juego.
  function scheduleRound(round: CutRound, t: number) {
    const at = (x: number) => round.startAt + x - t;
    if (at(0) < -0.3) return;
    const drum = (kind: 'odaiko' | 'taiko' | 'shime' | 'hyoshigi', x: number, gain: number, pitch = 1) => {
      if (at(x) >= -0.05) ctx.sfx.drum(kind, at(x), gain, pitch);
    };
    // El público, hasta el silencio.
    ctx.sfx.murmur(Math.max(0, at(0)), Math.max(0.5, at(CUT.banner - 0.8)), 0.05, 0.4);
    // Pocos golpes, graves y espaciados, que van creciendo: tres del tambor enorme, cuatro del mediano afinado
    // bajo, cada vez más juntos, y un golpe final hondo. Después, las tablitas: silencio. Igual en todas las rondas.
    const hits: [kind: 'odaiko' | 'taiko', x: number, gain: number, pitch: number][] = [
      ['odaiko', 0, 0.85, 1],
      ['odaiko', 0.9, 0.85, 0.95],
      ['odaiko', 1.6, 0.9, 0.95],
      ['taiko', 2.2, 0.55, 0.68],
      ['taiko', 2.65, 0.6, 0.7],
      ['taiko', 3.0, 0.68, 0.72],
      ['taiko', 3.3, 0.75, 0.74],
      ['odaiko', 3.65, 1, 0.9],
    ];
    for (const [kind, x, gain, pitch] of hits) drum(kind, x, gain, pitch);
    drum('taiko', 3.65, 0.6, 0.62);
    // Las tablitas: silencio.
    drum('hyoshigi', 4.35, 0.6);
    drum('hyoshigi', 4.6, 0.7);
    // Silencio: solo el viento. Entra despacio, sigue mientras cae el bambú y se va antes del juicio.
    ctx.sfx.wind(round.holdAt - 0.1 - t, round.presentAt - round.holdAt + 0.1, 0.12, 2.0, 1.6);
  }

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const t = ctx.now();
    const round = cutRoundAt(rounds, t);
    const over = ctx.outcome() !== null || ctx.stopped();

    // Los cortes del otro, por red.
    for (const seat of [0, 1] as const) {
      if (ctx.local.includes(seat)) continue;
      const data = ctx.remote.data[seat];
      if (data) data.forEach((at, i) => (remoteCuts.current[seat][i] = at >= 0 ? at : null));
      chibis[seat].setGhost(ctx.remote.stale(seat) && !over ? 1 : 0);
    }

    if (!over && t >= round.startAt - 0.05 && scheduled.current !== round.index) {
      scheduled.current = round.index;
      scheduleRound(round, t);
    }
    const holding = !over && t >= round.holdAt && t < round.dropAt;

    for (const seat of [0, 1] as const) {
      const cutAt = cutsOf(seat)[round.index];
      const cutDone = cutAt !== null && t >= cutAt;
      animateBamboo(seat, round, t, cutDone ? cutAt : null, now);
      // El corte: sonido y destello una sola vez (el del otro, cuando llega).
      const key = `${round.index}:${cutAt}`;
      if (cutDone && slashed.current[seat] !== key) {
        slashed.current[seat] = key;
        const { points, air } = cutScore(round, cutAt);
        // Perfecto: dentro de la franja.
        const perfect = points >= 100;
        if (t - cutAt < 0.5) {
          ctx.sfx.slash(perfect && !air);
          startSlash(seat, perfect && !air, now);
          if (!air) burst(particles.chips, new Vector3(BAMBOO_X[seat], CUT.bladeY, 0.2), perfect ? 14 : 8, 2.6, 1.2, 0.7);
          if (perfect && !air) burst(particles.sparks, new Vector3(BAMBOO_X[seat], CUT.bladeY, 0.25), 14, 3, 1.5, 0.6);
        }
      }
      animateSlash(seat, now);
      animateShock(seat, now);
      pose(seat, now, t, round, cutAt);
      animateTrail(seat, t, cutAt, cutAt !== null && cutScore(round, cutAt).points >= 100 && !cutScore(round, cutAt).air);
    }

    // Los puntos, recién cuando las dos mitades están a la vista.
    if (t >= round.revealAt && revealed.current !== round.index && !over) {
      revealed.current = round.index;
      let best = 0;
      for (const seat of [0, 1] as const) {
        const cutAt = cutsOf(seat)[round.index];
        const { points, air } = cutScore(round, cutAt);
        best = Math.max(best, points);
        if (cutAt === null) popup(seat, 0, 'Sin corte', COLORS.muted);
        else if (air) popup(seat, 0, 'Al aire', '#ff9aae');
        else if (points >= 100) popup(seat, points, '¡Perfecto!', '#ffd166');
        else popup(seat, points, null, points >= 70 ? '#ffffff' : '#ff9aae');
      }
      ctx.sfx.taiko(0, 0.4);
      if (best >= 100) ctx.sfx.sparkle();
      ctx.sfx.applause(best / 100, best >= 100 ? 2.2 : 1.4);
    }

    // Viento: pétalos que cruzan durante el silencio; las banderas flamean.
    if (holding && now - lastPetal.current > 90) {
      lastPetal.current = now;
      const p = particles.petals.find((q) => q.life <= 0);
      if (p) {
        p.mesh.position.set(3.2, 0.6 + Math.random() * 2.8, -0.5 + Math.random() * 1.5);
        p.v.set(-(1.6 + Math.random()), (Math.random() - 0.5) * 0.3, 0);
        p.life = p.max = 3;
        p.spin = (Math.random() - 0.5) * 8;
        p.mesh.visible = true;
      }
    }
    const gust = holding ? 1 : 0.35;
    arena.banners.forEach((banner, i) => (banner.rotation.y = Math.sin(now / (holding ? 170 : 420) + i) * 0.5 * gust));
    // El público: se mece tranquilo, se queda quieto en el silencio y salta con los buenos cortes.
    const cheer = t >= round.revealAt && t < round.revealAt + 1.6 ? 1 - (t - round.revealAt) / 1.6 : 0;
    arena.crowd.forEach((person) => {
      const idle = holding ? 0 : 0.015 * Math.sin(now / 300 + person.phase);
      person.mesh.position.y = person.base + idle + cheer * 0.12 * Math.abs(Math.sin(now / 110 + person.phase));
    });

    for (const pool of [particles.chips, particles.sparks, particles.petals]) {
      const petal = pool === particles.petals;
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (!petal) p.v.y -= 6 * dt;
        else p.v.y += Math.sin(now / 200 + p.spin) * 0.02;
        p.mesh.position.addScaledVector(p.v, dt);
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.y += p.spin * 0.6 * dt;
        if (!petal) p.mesh.scale.setScalar(Math.max(0.1, p.life / p.max));
        if (p.life <= 0 || p.mesh.position.x < -3.5) {
          p.life = 0;
          p.mesh.visible = false;
        }
      }
    }

    if (now - lastReport.current > REPORT_EVERY_MS) {
      lastReport.current = now;
      for (const seat of ctx.local) ctx.report(seat, cutProgress(samurais[seat]));
    }

    // Cámara: se acerca un poco en el silencio (la tensión) y vuelve al soltar.
    const aspect = size.width / Math.max(1, size.height);
    const distance = Math.max(4.8, VISIBLE_WIDTH / 2 / (Math.tan((camera.fov * Math.PI) / 360) * aspect));
    const tension = over ? 0 : tensionAt(round, t);
    shake.current = Math.max(0, shake.current - dt * 3.2);
    punch.current = Math.max(0, punch.current - dt * 2.4);
    const jolt = shake.current * shake.current * 0.07;
    const fov = 45 - 6 * punch.current * punch.current;
    if (Math.abs(camera.fov - fov) > 0.01) {
      camera.fov = fov;
      camera.updateProjectionMatrix();
    }
    camera.position.set((Math.random() - 0.5) * jolt, 1.6 + (Math.random() - 0.5) * jolt, distance * (1 - 0.09 * tension));
    camera.lookAt(0, 1.55, 0);
  });

  // Arma el bambú de la ronda y lo mueve: baja y queda colgando; cae; si lo cortaron, la parte de abajo sale
  // volando y la de arriba sigue cayendo; después sube al centro para compararla con la del otro.
  function animateBamboo(seat: Seat, round: CutRound, t: number, cutAt: number | null, now: number) {
    const bamboo = bamboos[seat];
    const face = cutFaces[seat];
    const height = cutAt === null ? null : cutHeight(round, cutAt);
    const split = height ?? 0;
    const key = `${round.index}:${cutAt ?? '-'}`;
    if (built.current[seat] !== key) {
      built.current[seat] = key;
      bamboo.top.clear();
      bamboo.bottom.clear();
      bamboo.top.position.set(0, 0, 0);
      bamboo.top.rotation.set(0, 0, 0);
      bamboo.bottom.position.set(0, 0, 0);
      bamboo.bottom.rotation.set(0, 0, 0);
      for (const slice of bamboo.slices) (slice.position.y > split ? bamboo.top : bamboo.bottom).add(slice);
      bamboo.marker.position.y = round.marker;
      (round.marker > split ? bamboo.top : bamboo.bottom).add(bamboo.marker);
      if (height !== null) {
        face.position.y = height + 0.006;
        bamboo.top.add(face);
      }
      bamboo.ghost.visible = false;
      bamboo.top.add(bamboo.ghost);
    }

    const lowerStart = round.startAt + 1.6;
    const lowerEnd = round.startAt + 3.6;
    const visible = t >= lowerStart;
    bamboo.group.visible = visible;
    if (!visible) return;
    let x = BAMBOO_X[seat];
    let y: number;
    let tilt = 0;
    if (t < lowerEnd) {
      // Baja desde arriba y queda colgando, asomado.
      y = CUT.hang + 3 * (1 - easeOutBack(clamp01((t - lowerStart) / (lowerEnd - lowerStart))));
      tilt = Math.sin(now / 260 + seat) * 0.03;
    } else if (t < round.dropAt) {
      y = CUT.hang;
      // Tiembla apenas con el viento.
      tilt = Math.sin(now / 190 + seat * 2) * (t >= round.holdAt ? 0.018 : 0.008);
    } else {
      y = bambooY(round, t);
    }
    bamboo.group.position.set(x, y, 0.15);
    bamboo.group.rotation.set(0, 0, tilt);

    // La mitad de abajo (si hubo corte): la hoja la saca volando hacia afuera, girando. La de arriba se
    // desliza apenas sobre el corte (hacia donde fue la hoja) y sigue cayendo derecho al foso.
    if (height !== null && cutAt !== null) {
      const k = t - cutAt;
      const away = seat === 0 ? -1 : 1;
      bamboo.top.position.x = away * 0.045 * easeOut(clamp01(k / 0.18));
      const atCut = bambooY(round, cutAt);
      bamboo.bottom.position.set(away * 2.2 * k, atCut - y + 1.5 * k - 5 * k * k, 0.5 * k);
      bamboo.bottom.rotation.set(0, 0, -away * 4 * k);
    }

    // Llegó el momento de comparar: la mitad de arriba (o el bambú entero, si no hubo corte) sube al centro,
    // con el corte a la misma altura que el del otro.
    if (t >= round.presentAt) {
      const k = easeOut(clamp01((t - round.presentAt) / CUT.present));
      const fallen = bambooY(round, round.presentAt);
      const targetY = DISPLAY_LINE - split;
      x = BAMBOO_X[seat] + (DISPLAY_X[seat] - BAMBOO_X[seat]) * k;
      bamboo.group.position.set(x, fallen + (targetY - fallen) * k, 0.3 * k + 0.15);
      bamboo.group.rotation.set(0, 0, 0);
      bamboo.bottom.visible = false;
      // Si la marca quedó en la mitad que salió volando (cortó tarde), se ve su «fantasma» debajo del corte.
      if (height !== null && round.marker < height) {
        bamboo.ghost.visible = k > 0.95;
        bamboo.ghost.position.y = round.marker;
      }
    } else {
      bamboo.bottom.visible = true;
    }
  }

  function startSlash(seat: Seat, perfect: boolean, now: number) {
    // Onda, raya de tinta que cruza la pantalla, temblor y (si fue perfecto) un golpe de cámara y el público.
    const shock = shocks[seat];
    shock.visible = true;
    shock.userData.at = now;
    shock.userData.perfect = perfect;
    shock.position.set(BAMBOO_X[seat], CUT.bladeY, 0.15);
    (shock.material as MeshBasicMaterial).color.set(perfect ? '#ffd166' : '#ffffff');
    const streak = streaks.current[seat];
    if (streak) {
      streak.style.background = perfect
        ? 'linear-gradient(90deg, transparent, #fff3c4 20%, #ffd166 50%, #fff3c4 80%, transparent)'
        : 'linear-gradient(90deg, transparent, #ffffff 25%, #ffffff 75%, transparent)';
      streak.animate(
        [
          { opacity: 1, transform: `scaleX(0.1) scaleY(${perfect ? 2.4 : 1.4})` },
          { opacity: 1, transform: `scaleX(1) scaleY(${perfect ? 1.6 : 1})`, offset: 0.25 },
          { opacity: 0, transform: 'scaleX(1.15) scaleY(0.3)' },
        ],
        { duration: perfect ? 520 : 340, easing: 'ease-out' },
      );
    }
    shake.current = Math.max(shake.current, perfect ? 1 : 0.55);
    if (perfect) {
      punch.current = 1;
      ctx.sfx.ooh(0.12, 0.09);
    }
    const mesh = slashes[seat];
    mesh.visible = true;
    mesh.userData.at = now;
    mesh.userData.perfect = perfect;
    (mesh.material as MeshBasicMaterial).color.set(perfect ? '#ffd166' : '#ffffff');
    mesh.position.set(BAMBOO_X[seat] + (seat === 0 ? 0.25 : -0.25), CUT.bladeY, 0.35);
    mesh.rotation.z = seat === 0 ? Math.PI : 0;
    if (perfect && flash.current) flash.current.animate([{ opacity: 0.55 }, { opacity: 0 }], { duration: 380, easing: 'ease-out' });
  }

  // La estela del corte, del ángulo donde empezó al que va la hoja; después se apaga.
  function animateTrail(seat: Seat, t: number, cutAt: number | null, perfect: boolean) {
    const trail = trails[seat];
    const since = cutAt === null ? Infinity : t - cutAt;
    const fade = 0.35;
    if (since < 0 || since > SLASH + fade) {
      trail.visible = false;
      return;
    }
    const h = chibis[seat].height / CHIBI_SCALE;
    const k = Math.min(1, since / SLASH);
    const e = k * k * (3 - 2 * k);
    // Mismos ángulos que el corte (ver swing): de 70° a 70 − 180·e. En la geometría del anillo, θ = ángulo − 90°.
    // Solo la cola de la hoja (los últimos ~110°), no todo el abanico.
    const head = 70 - 180 * e;
    const tail = Math.min(70, head + 110);
    const from = ((head - 90) * Math.PI) / 180;
    const length = ((tail - head) * Math.PI) / 180;
    if (length < 0.01) {
      trail.visible = false;
      return;
    }
    trail.geometry.dispose();
    trail.geometry = new RingGeometry((ARM + 0.5) * h, (ARM + 0.78) * h, 20, 1, from, length).rotateX(-Math.PI / 2);
    trail.visible = true;
    const material = trail.material as MeshBasicMaterial;
    material.color.set(perfect ? '#ffd166' : '#ffffff');
    material.opacity = (since < SLASH ? 0.6 : 0.6 * (1 - (since - SLASH) / fade)) * (perfect ? 1 : 0.7);
  }

  function animateShock(seat: Seat, now: number) {
    const shock = shocks[seat];
    if (!shock.visible) return;
    const perfect = shock.userData.perfect as boolean;
    const k = (now - (shock.userData.at as number)) / (perfect ? 600 : 400);
    if (k >= 1) {
      shock.visible = false;
      return;
    }
    shock.scale.setScalar(0.15 + (perfect ? 0.9 : 0.55) * easeOut(k));
    (shock.material as MeshBasicMaterial).opacity = 0.8 * (1 - k);
  }

  function animateSlash(seat: Seat, now: number) {
    const mesh = slashes[seat];
    if (!mesh.visible) return;
    const perfect = mesh.userData.perfect as boolean;
    const k = (now - (mesh.userData.at as number)) / (perfect ? 520 : 340);
    if (k >= 1) {
      mesh.visible = false;
      return;
    }
    const grow = (perfect ? 1.1 : 0.8) + k * (perfect ? 0.9 : 0.5);
    mesh.scale.set(grow, 0.22 * (1 - 0.6 * k), 1);
    (mesh.material as MeshBasicMaterial).opacity = (1 - k) ** 1.5;
  }

  // Las poses del samurái, con las dos manos por IK: una en la empuñadura (o donde vaya la katana) y la otra
  // en la vaina. Todo en el espacio del personaje, en fracciones de su altura (`h`), con puntos medidos sobre
  // el cuerpo del chibi (brazos cortos: todo tiene que quedar a su alcance y fuera del cuerpo).
  function pose(seat: Seat, now: number, t: number, round: CutRound, cutAt: number | null) {
    const chibi = chibis[seat];
    const h = chibi.height / CHIBI_SCALE;
    const base = CUT.bladeY - chibi.height * CHEST_Y;
    chibi.reset();
    chibi.root.position.y = base;
    chibi.root.rotation.y = BASE_YAW[seat];
    const outcome = ctx.outcome();
    const since = cutAt === null ? Infinity : t - cutAt;
    const bambooYaw = seat === 0 ? 40 : -40;
    // Al cortar, el cuerpo sigue a la hoja: gira hacia afuera.
    const outward = seat === 0 ? -1 : 1;

    if (outcome?.complete) {
      if (outcome.winner === seat || outcome.winner === null) {
        chibi.root.position.y = base + chibi.celebrate(now);
        drawnOverhead(seat, h);
      } else {
        chibi.sulk(now);
        sheathed(seat, h, false);
      }
      return;
    }
    if (cutAt !== null && since >= 0 && since < SLASH) {
      // El corte: de la vaina, en un solo movimiento y con una mano, la hoja barre horizontal a la altura de la
      // línea, desde afuera hasta el costado de adentro; la vaina se va hacia atrás (saya-biki).
      const k = since / SLASH;
      const e = k * k * (3 - 2 * k);
      chibi.root.rotation.y = BASE_YAW[seat] + MIRROR[seat] * GUARD_TURN * (1 - e) + outward * TWIST * e;
      chibi.crouch(32 + 6 * e, 58 + 12 * e);
      chibi.turn('Spine', 12, (15 - 45 * e) * MIRROR[seat], 0);
      chibi.turn('Head', -5, bambooYaw * (1 - e), 0);
      swing(seat, h, 70 - 180 * e, 1 - e, 0);
      saya(seat, h, e);
      return;
    }
    if (cutAt !== null && since >= SLASH && t < round.revealAt) {
      // Zanshin: quieto después del corte, la katana al costado y un poco atrás, la vaina en la cintura.
      const settle = Math.min(1, (since - SLASH) / 0.3);
      const breathe = Math.sin(now / 900 + seat) * 0.5;
      chibi.root.rotation.y = BASE_YAW[seat] + outward * TWIST;
      chibi.crouch(38, 70);
      chibi.turn('Spine', 10 + breathe, -30 * MIRROR[seat], 0);
      chibi.turn('Head', -6, 10 * MIRROR[seat], 0);
      swing(seat, h, -110 - 8 * settle, 0, -0.18 * settle);
      saya(seat, h, 1);
      return;
    }
    if (t >= round.revealAt && t < round.end) {
      // El veredicto: si fue bueno, alza la katana; si no, la envaina y niega con la cabeza.
      const { points } = cutScore(round, cutAt);
      if (points >= 80) {
        drawnOverhead(seat, h);
        chibi.turn('Head', -10);
      } else {
        sheathed(seat, h, true);
        chibi.turn('Head', 14, Math.sin(now / 140) * 18 * (points < 50 ? 1 : 0.5), 0);
      }
      return;
    }
    // Se pone en guardia al terminar los tambores: se agacha de a poco y lleva la mano a la empuñadura.
    const ready = clamp01((t - (round.holdAt - GET_READY)) / GET_READY);
    if (t >= round.holdAt - GET_READY && t < round.closeAt + 0.5) {
      // En guardia (iai): agachado, una mano en la empuñadura junto a la guarda y la otra en la vaina;
      // quieto, respirando tranquilo.
      const k = ready * ready * (3 - 2 * ready);
      const breathe = Math.sin(now / 1100 + seat * 1.7) * k;
      // Se gira hacia adentro (hacia su bambú y hacia el otro): de perfil, no de frente a la cámara.
      chibi.root.rotation.y = BASE_YAW[seat] + MIRROR[seat] * GUARD_TURN * k;
      chibi.crouch(30 * k, 55 * k);
      chibi.turn('Spine', 14 * k + breathe, 20 * k * MIRROR[seat], 0);
      chibi.turn('Head', -16 * k + breathe * 0.5, (bambooYaw - MIRROR[seat] * GUARD_TURN_DEG) * k, 0);
      sheathed(seat, h, k > 0.45);
      return;
    }
    if (t >= round.startAt && t < round.startAt + 1.4) {
      // Al presentarse la ronda: una reverencia, con la mano en la vaina.
      const k = Math.sin(clamp01((t - round.startAt) / 1.4) * Math.PI);
      chibi.turn('Spine', 35 * k);
      chibi.turn('Head', 15 * k);
      sheathed(seat, h, false);
      return;
    }
    // Esperando: de pie, la mano en la vaina.
    chibi.turn('Spine', 2 + Math.sin(now / 700 + seat));
    sheathed(seat, h, false);
  }

  // La vaina en la cadera: puesta (`pulled` 0) o echada hacia atrás, pegada a la cintura (1). La mano de la
  // vaina la sujeta por la boca.
  function saya(seat: Seat, h: number, pulled: number) {
    const mouth = SAYA_MOUTH.clone().lerp(SAYA_PULLED_MOUTH, pulled);
    const dir = SAYA_DIR.clone().lerp(SAYA_PULLED_DIR, pulled).normalize();
    mirror(seat, mouth).multiplyScalar(h);
    mirror(seat, dir);
    const sheath = sayas[seat];
    sheath.position.copy(mouth);
    sheath.quaternion.setFromUnitVectors(UP, dir);
    const hand = mouth.clone().addScaledVector(dir, 0.05 * h);
    reachLocal(chibis[seat], handOf(seat, 'saya'), hand, mirror(seat, new Vector3(0.45 * h, 0.4 * h, -0.05 * h)));
    return { mouth, dir };
  }

  // Katana envainada; `grip`: con la mano en la empuñadura, junto a la guarda (lista para sacarla).
  function sheathed(seat: Seat, h: number, grip: boolean) {
    const chibi = chibis[seat];
    const { mouth, dir } = saya(seat, h, 0);
    // La guarda apoya en la boca de la vaina; la empuñadura sale hacia adelante.
    placeKatana(seat, mouth, dir, 0.13);
    const hand = mouth.clone().addScaledVector(dir, -0.045 * h);
    if (grip) reachLocal(chibi, handOf(seat, 'katana'), hand, mirror(seat, new Vector3(-0.4 * h, 0.35 * h, 0.05 * h)));
    else chibi.arm(handOf(seat, 'katana'), 72, 0, 10);
  }

  // La hoja horizontal a la altura de la línea, hacia `angle` grados (0 = al frente; + = hacia la vaina);
  // `forward`: cuánto se adelanta la mano (al empezar el corte, para no atravesar el pecho). La mano sigue a la
  // empuñadura, al alcance del brazo.
  function swing(seat: Seat, h: number, angle: number, forward: number, drop: number) {
    const a = (angle * Math.PI) / 180;
    const dir = mirror(seat, new Vector3(Math.sin(a), drop, Math.cos(a)).normalize());
    const flat = mirror(seat, new Vector3(Math.sin(a), 0, Math.cos(a)));
    const grip = mirror(seat, SHOULDER.clone()).multiplyScalar(h).addScaledVector(flat, ARM * h);
    grip.z += forward * 0.08 * h;
    grip.y = CHEST_Y * h;
    placeKatana(seat, grip, dir, 0.05);
    reachLocal(chibis[seat], handOf(seat, 'katana'), grip, grip.clone().add(mirror(seat, new Vector3(-0.1 * h, -0.3 * h, -0.1 * h))));
  }

  // La katana en alto, en una mano: victoria.
  function drawnOverhead(seat: Seat, h: number) {
    const grip = mirror(seat, new Vector3(-0.14 * h, 0.74 * h, 0.05 * h));
    placeKatana(seat, grip, mirror(seat, new Vector3(-0.15, 1, 0.1).normalize()), 0.05);
    reachLocal(chibis[seat], handOf(seat, 'katana'), grip, mirror(seat, new Vector3(-0.45 * h, 0.6 * h, 0)));
    saya(seat, h, 0);
  }

  // La katana con la mano en `hand` y la hoja hacia `dir` (espacio del personaje). `fromGuard`: a qué distancia
  // de la guarda va la mano (en fracciones de h); la guarda está a 0,13 del origen del modelo de la katana.
  function placeKatana(seat: Seat, hand: Vector3, dir: Vector3, fromGuard: number) {
    const h = chibis[seat].height / CHIBI_SCALE;
    const katana = katanas[seat];
    katana.group.position.copy(hand).addScaledVector(dir, -(0.13 - fromGuard) * h);
    katana.group.quaternion.setFromUnitVectors(UP, dir);
  }

  return (
    <>
      {/* Atardecer: luz baja y cálida desde el costado del sol, el cielo del fondo tiñe la niebla. */}
      <fog attach="fog" args={[SUNSET.horizon, 18, 85]} />
      <ambientLight intensity={1.25} color="#ffc4b4" />
      <hemisphereLight args={['#ffb08a', '#6a4a7a', 0.6]} />
      <directionalLight position={[-5, 3.2, 6]} intensity={2.3} color="#ffb877" />
      <DaySky clouds={CLOUDS} sky={SUNSET} />
      <primitive object={ground} />
      <primitive object={scenery} />
      <primitive object={arena.group} />
      <primitive object={particles.group} />
      {([0, 1] as const).map((seat) => (
        <group key={seat}>
          <mesh material={mats.deck} position={[SAMURAI_X[seat], (CUT.bladeY - chibis[seat].height * CHEST_Y) / 2, 0]}>
            <boxGeometry args={[0.9, Math.max(0.05, CUT.bladeY - chibis[seat].height * CHEST_Y), 0.7]} />
          </mesh>
          {/* La línea de la hoja: a esta altura corta la katana. */}
          <mesh material={mats.line} position={[BAMBOO_X[seat], CUT.bladeY, 0.3]}>
            <planeGeometry args={[0.7, 0.02]} />
          </mesh>
          <primitive object={bamboos[seat].group} />
          <primitive object={slashes[seat]} />
          <primitive object={shocks[seat]} />
          {/* La raya de tinta que cruza la pantalla a la altura del corte. */}
          <Html center position={[BAMBOO_X[seat], CUT.bladeY, 0.4]} zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
            <div ref={(node) => void (streaks.current[seat] = node)} style={streakStyle} />
          </Html>
          <primitive object={chibis[seat].root} />
          {/* El veredicto, sobre la mitad que se muestra al centro. */}
          <Html center position={[DISPLAY_X[seat] * 2.4, DISPLAY_LINE + 1.15, 0.4]} zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
            <div ref={(node) => void (popups.current[seat] = node)} style={popupStyle} />
          </Html>
        </group>
      ))}
      {/* La tabla de los jueces (oscura, para que se lean bien las mitades) y la línea de comparación. */}
      <JudgeBoard rounds={rounds} ctx={ctx} board={mats.board} trim={mats.boardTrim} />
      <JudgeLine rounds={rounds} ctx={ctx} material={mats.judge} />
      <Html fullscreen zIndexRange={[3, 0]} style={{ pointerEvents: 'none' }}>
        <div ref={(node) => void (flash.current = node)} style={flashStyle} />
      </Html>
    </>
  );
}

// La tabla de los jueces detrás de las dos mitades: sube con ellas y se va al terminar la ronda.
function JudgeBoard({ rounds, ctx, board, trim }: { rounds: CutRound[]; ctx: MinigameContext; board: Material; trim: Material }) {
  const group = useMemo(() => {
    const g = new Group();
    const panel = new Mesh(new BoxGeometry(1.2, 1.9, 0.04), board);
    const top = new Mesh(new BoxGeometry(1.32, 0.07, 0.07), trim);
    top.position.y = 0.97;
    const bottom = top.clone();
    bottom.position.y = -0.97;
    g.add(panel, top, bottom);
    g.position.set(0, DISPLAY_LINE + 0.45, 0.12);
    g.visible = false;
    return g;
  }, [board, trim]);
  useFrame(() => {
    const t = ctx.now();
    const round = cutRoundAt(rounds, t);
    const k = easeOut(clamp01((t - round.presentAt) / CUT.present)) * clamp01((round.end - t) / 0.3);
    group.visible = k > 0.01 && ctx.outcome() === null;
    group.scale.set(1, Math.max(0.01, k), 1);
  });
  return <primitive object={group} />;
}

// Una raya dorada a la altura de los cortes, mientras se comparan las dos mitades.
function JudgeLine({ rounds, ctx, material }: { rounds: CutRound[]; ctx: MinigameContext; material: MeshBasicMaterial }) {
  const mesh = useMemo(() => {
    const line = new Mesh(new PlaneGeometry(1.2, 0.012), material);
    line.position.set(0, DISPLAY_LINE, 0.46);
    return line;
  }, [material]);
  useFrame(() => {
    const t = ctx.now();
    const round = cutRoundAt(rounds, t);
    const k = clamp01((t - round.presentAt - CUT.present * 0.7) / 0.3);
    mesh.visible = k > 0 && t < round.end && ctx.outcome() === null;
    mesh.scale.x = Math.max(0.01, k);
  });
  return <primitive object={mesh} />;
}

const UP = new Vector3(0, 1, 0);

// Cuánta tensión hay en `t` (0 a 1): sube casi sin notarse desde que se hace silencio, se sostiene mientras cae
// el bambú y se suelta despacio recién al empezar el juicio.
function tensionAt(round: CutRound, t: number) {
  const peak = (at: number) => Math.min(1, Math.max(0, (at - round.holdAt) / TENSION_RISE));
  if (t < round.holdAt) return 0;
  if (t < round.presentAt) return peak(t) ** 1.2;
  return peak(round.presentAt) ** 1.2 * Math.max(0, 1 - (t - round.presentAt) / TENSION_FALL);
}
// Puntos del cuerpo del samurái, en fracciones de su altura (espacio del personaje: adelante +Z, su izquierda +X).
// (Medidos sobre el chibi: hombros a 0,55 de alto y a ±0,16 del centro; brazo de 0,21; cintura de ±0,12 de
// ancho y ±0,08 de fondo.)
const CHEST_Y = 0.55;
const SHOULDER = new Vector3(-0.16, 0.55, 0);
const ARM = 0.2;
// La vaina puesta: la boca adelante de la cadera y la vaina saliendo hacia el costado y atrás, por fuera del
// cuerpo; echada atrás (después del corte): la boca pegada a la cintura y la vaina hacia atrás.
const SAYA_MOUTH = new Vector3(0.09, 0.41, 0.14);
const SAYA_DIR = new Vector3(0.55, -0.2, -0.81).normalize();
const SAYA_PULLED_MOUTH = new Vector3(0.14, 0.4, 0.04);
const SAYA_PULLED_DIR = new Vector3(0.45, -0.22, -0.87).normalize();
// Cuánto dura ponerse en guardia, al final de los tambores.
const GET_READY = 0.9;

// Los dos llevan la vaina en la cadera de adentro (la que mira al otro) y cortan de adentro hacia afuera: la hoja
// pasa por el bambú al principio del corte y termina del lado de afuera, a la vista. Para eso Ella está espejada
// (vaina a la derecha, desenvaina con la izquierda). `mirror` da vuelta la X de un punto o dirección del personaje.
const MIRROR: readonly [number, number] = [1, -1];
// Hacia dónde mira cada uno en reposo, y cuánto gira el cuerpo hacia adentro al cortar (radianes).
const BASE_YAW: readonly [number, number] = [0.45, -0.45];
const TWIST = 0.5;
// En guardia, cuánto más se gira hacia adentro (rad).
const GUARD_TURN = 0.55;
const GUARD_TURN_DEG = (GUARD_TURN * 180) / Math.PI;
const mirror = (seat: Seat, v: Vector3) => v.set(v.x * MIRROR[seat], v.y, v.z);
// Quien no está espejado desenvaina con la derecha (vaina a la izquierda); quien sí, al revés.
const handOf = (seat: Seat, hand: 'katana' | 'saya'): 'Left' | 'Right' => ((hand === 'katana') === (MIRROR[seat] === 1) ? 'Right' : 'Left');

// Lleva la mano a un punto del espacio del personaje (el codo hacia `pole`, también en ese espacio).
function reachLocal(chibi: Chibi, side: 'Left' | 'Right', target: Vector3, pole: Vector3) {
  chibi.root.updateMatrixWorld(true);
  chibi.reach(side, chibi.root.localToWorld(target.clone()), chibi.root.localToWorld(pole.clone()));
}

// La vaina: laqueada oscura, con la boca y la punta doradas; sale desde la guarda hacia +Y. Unidades: altura del chibi.
function makeSaya(mats: { hilt: Material; guard: Material }) {
  const group = new Group();
  const body = new Mesh(new BoxGeometry(0.05, 0.74, 0.065), mats.hilt);
  body.position.y = 0.37;
  const mouth = new Mesh(new BoxGeometry(0.058, 0.03, 0.072), mats.guard);
  mouth.position.y = 0.015;
  const tip = new Mesh(new BoxGeometry(0.058, 0.04, 0.072), mats.guard);
  tip.position.y = 0.72;
  group.add(body, mouth, tip);
  return group;
}

// Katana: empuñadura oscura, guarda dorada y hoja clara, hacia +Y desde la mano. Unidades: altura del chibi.
function makeKatana(mats: { blade: Material; hilt: Material; guard: Material }) {
  const group = new Group();
  const hilt = new Mesh(new BoxGeometry(0.035, 0.2, 0.035), mats.hilt);
  hilt.position.y = 0.02;
  const guard = new Mesh(new CylinderGeometry(0.055, 0.055, 0.015, 8), mats.guard);
  guard.position.y = 0.13;
  const blade = new Mesh(new BoxGeometry(0.02, 0.7, 0.045), mats.blade);
  blade.position.y = 0.49;
  group.add(hilt, guard, blade);
  return { group };
}

type HudProps = {
  ctx: MinigameContext;
  rounds: CutRound[];
  cutsOf: (seat: Seat) => (number | null)[];
  onSlash: (seat: Seat) => void;
};

function Hud({ ctx, rounds, cutsOf, onSlash }: HudProps) {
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
  const round = cutRoundAt(rounds, t);
  const pair = ctx.local.length === 2;
  const ended = ctx.outcome() !== null || ctx.stopped();
  // El puntaje de cada uno, sumando solo las rondas ya reveladas.
  const scoreOf = (seat: Seat) => rounds.reduce((sum, r) => (t >= r.revealAt ? sum + cutScore(r, cutsOf(seat)[r.index]).points : sum), 0);
  // El cartel de la ronda: entra, se queda y se va antes del silencio.
  const bannerK = (t - round.startAt) / (round.holdAt - 0.7 - round.startAt);
  const showBanner = !ended && t >= 0 && bannerK >= 0 && bannerK < 1;
  const bannerOpacity = showBanner ? Math.min(1, bannerK / 0.12, (1 - bannerK) / 0.18) : 0;
  const bannerScale = showBanner ? 1 + 0.25 * Math.max(0, 1 - bannerK / 0.12) : 1;
  // El silencio: la pantalla se oscurece en los bordes muy despacio, casi sin que se note, hasta el juicio.
  const tension = ended ? 0 : tensionAt(round, t);
  const armed = !ended && t >= round.holdAt && t <= round.closeAt;
  const final = round.index === rounds.length - 1;
  return (
    <>
      <style>{BUTTON_CSS}</style>
      <div style={{ ...vignette, opacity: tension }} />
      {([0, 1] as const).map((seat) => (
        <div key={seat} style={panel(seat)}>
          <div style={panelName}>{name(seat)}</div>
          <div style={panelScore}>{scoreOf(seat)}</div>
        </div>
      ))}
      {!ended && t >= 0 && !showBanner && <div style={roundBadge}>{`${NUMERALS[round.index]} · ${round.index + 1} / ${rounds.length}`}</div>}
      {showBanner && (
        <div style={{ ...banner, opacity: bannerOpacity, transform: `translate(-50%, -50%) scale(${bannerScale})` }}>
          <div style={bannerNumeral}>{NUMERALS[round.index]}</div>
          <div style={bannerText}>{final ? '¡Ronda final!' : `Ronda ${round.index + 1}`}</div>
        </div>
      )}
      <div style={buttonsRow(ended)}>
        {ctx.local.map((seat) => (
          <button
            key={seat}
            className="cut-button"
            style={slashButton(pair, armed)}
            onPointerDown={(event) => {
              event.preventDefault();
              onSlash(seat);
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <span style={buttonLabel(pair)}>¡Corta!</span>
            {pair && <span style={buttonName}>{name(seat)}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

const BUTTON_CSS = `.cut-button { transition: transform 60ms ease-out, filter 60ms, opacity 200ms; } .cut-button:active { transform: scale(0.9); filter: brightness(1.12); }`;

const verdictLabel: Partial<CSSStyleDeclaration> = { font: `italic 800 16px ${SERIF}`, minHeight: '19px', lineHeight: '19px' };
const verdictPoints: Partial<CSSStyleDeclaration> = { font: `italic 900 52px ${SERIF}`, lineHeight: '52px' };
const popupStyle: CSSProperties = {
  font: `italic 800 19px ${SERIF}`,
  textAlign: 'center',
  whiteSpace: 'nowrap',
  opacity: 0,
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 12px ${alpha(PALETTE.dusk, 0.7)}`,
  pointerEvents: 'none',
};
const streakStyle: CSSProperties = { width: 420, height: 5, borderRadius: 3, opacity: 0, boxShadow: '0 0 14px rgba(255, 246, 214, 0.9)', pointerEvents: 'none' };
const flashStyle: CSSProperties = { position: 'absolute', inset: 0, background: '#fff6d6', opacity: 0, pointerEvents: 'none' };
const vignette: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1,
  pointerEvents: 'none',
  background: 'radial-gradient(ellipse at center, transparent 40%, rgba(20, 12, 24, 0.62) 100%)',
};
const banner: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: '40%',
  zIndex: 3,
  textAlign: 'center',
  pointerEvents: 'none',
};
const bannerNumeral: CSSProperties = {
  font: `900 92px ${SERIF}`,
  lineHeight: 1,
  color: '#fff6ee',
  textShadow: `0 4px 0 #c8373f, 0 8px 24px ${alpha(PALETTE.dusk, 0.6)}`,
};
const bannerText: CSSProperties = {
  marginTop: 4,
  font: `italic 800 24px ${SERIF}`,
  color: '#fff6ee',
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 14px ${alpha(PALETTE.dusk, 0.6)}`,
  whiteSpace: 'nowrap',
};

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
  gap: 60,
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  opacity: ended ? 0 : 1,
  transition: 'opacity 300ms',
});
const slashButton = (pair: boolean, armed: boolean): CSSProperties => {
  const size = pair ? 80 : 104;
  return {
    width: size,
    height: size,
    borderRadius: '50%',
    border: 'none',
    padding: 0,
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    background: `radial-gradient(circle at 35% 30%, #ffffff55, transparent 60%), #e0455d`,
    boxShadow: `0 4px 0 ${alpha(PALETTE.dusk, 0.35)}, 0 6px 16px ${alpha(PALETTE.dusk, 0.35)}`,
    color: '#fff6ee',
    opacity: armed ? 1 : 0.45,
    touchAction: 'none',
  };
};
const buttonLabel = (pair: boolean): CSSProperties => ({ font: `italic 800 ${pair ? 15 : 19}px ${SERIF}` });
const buttonName: CSSProperties = { font: `600 10px ${SANS}`, marginTop: 1 };
