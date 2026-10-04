import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  AdditiveBlending,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Group,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  OctahedronGeometry,
  PlaneGeometry,
  SphereGeometry,
  Sprite,
  SpriteMaterial,
  TorusGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import {
  EARLY,
  GRAB,
  Grabber,
  ITEM_POINTS,
  NONE,
  grabFinish,
  grabLength,
  grabPoints,
  grabProgress,
  grabRoundAt,
  grabRounds,
  grabWinners,
  type GrabRound,
  type Item,
} from '@shared/minigames/grab.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { bush, flower, roundTree } from '../../garden/assets';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import { snapshotObject } from '../snapshot';
import type { MinigameContext } from '../types';

// Un pícnic en el jardín: la canasta en el medio del mantel, Él a la izquierda y Ella a la derecha, agachados
// y listos para lanzarse. La cámara, de frente y un poco desde arriba.
const CHIBI_X: readonly [number, number] = [-0.95, 0.95];
const CHIBI_Z = 0.1;
const FACING: readonly [number, number] = [Math.PI / 2 - 0.45, -(Math.PI / 2 - 0.45)];
const CHIBI_SCALE = 0.8;
const VISIBLE_WIDTH = 3.4;
const LOOK_AT = new Vector3(0, 0.45, 0);
const VIEW_DIR = new Vector3(0, 0.42, 0.91).normalize();
const REPORT_EVERY_MS = 100;
// Cuánto se lanza hacia la canasta al tocar (m) y cuánto tarda.
const LUNGE = 0.32;
const LUNGE_TIME = 0.14;
const ITEM_SCALE = 1.7;
// Lo bueno brilla (más cuanto más vale) y echa chispitas; la abeja, un halo rojo que late.
const GLOW: Record<Item, { size: number; opacity: number; sparks: number; color: string }> = {
  fresa: { size: 0.75, opacity: 0.55, sparks: 5, color: '#ffe9a0' },
  uvas: { size: 1.0, opacity: 0.75, sparks: 8, color: '#ffe08a' },
  sandia: { size: 1.3, opacity: 0.95, sparks: 12, color: '#ffd166' },
  abeja: { size: 0.95, opacity: 0.6, sparks: 0, color: '#ff4d4d' },
};
// Cuánto tarda en comerse lo que agarró (después de mostrarlo en alto).
const MUNCH_AT = 1.1;
// Los engaños (sacudida o espiada) alejan la cámara un poco, la dejan quieta un momento y después sigue
// acercándose desde ahí. En «segundos de acercamiento» (se acerca del todo en 4 s).
const FEINT_PULL = 1.4;
const FEINT_HOLD = 0.6;
// La musiquita de espera: una vuelta de 16 corcheas (Hz; 0 = silencio), y el bajo en los tiempos fuertes.
const WAIT_TUNE = [330, 0, 392, 0, 440, 392, 330, 0, 294, 0, 330, 0, 392, 0, 0, 0];
const WAIT_BASS = [131, 0, 0, 0, 98, 0, 0, 0, 110, 0, 0, 0, 98, 0, 0, 0];
const WAIT_STEP = 0.2;
// Lanzarse antes de tiempo: tropieza hacia la canasta, se da con la cabeza y cae de espaldas, noqueado.
const TRIP = 0.2;
const KNOCKDOWN = 0.45;
const BURST = 24;
const CLOUDS = { x: [-16, 16], y: [5, 10], z: [-34, -20], count: 8 } as const;

const ITEM_NAMES: Record<Item, string> = {
  fresa: 'fresa',
  uvas: 'uvas',
  sandia: 'sandía',
  abeja: 'abeja',
};
const KEYS: Record<Seat, string[]> = {
  0: ['Space', 'KeyW'],
  1: ['ArrowUp', 'Enter'],
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
const easeOut = (k: number) => 1 - (1 - k) ** 3;
const easeOutBack = (k: number) => 1 + 2.2 * (k - 1) ** 3 + 1.2 * (k - 1) ** 2;
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));

export function GrabGame({ ctx }: { ctx: MinigameContext }) {
  const rounds = useMemo(() => grabRounds(ctx.seed), [ctx.seed]);
  const grabbers = useMemo(() => {
    const pair = [new Grabber(rounds), new Grabber(rounds)] as const;
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!);
    return pair;
  }, [rounds, ctx]);
  const reported = useRef<[boolean, boolean]>([false, false]);
  const [previews, setPreviews] = useState<Previews>({});
  if (import.meta.env.DEV)
    (window as unknown as { __grab: unknown }).__grab = {
      rounds,
      grabbers,
      now: ctx.now,
    };

  // Lo que hizo cada uno en cada ronda; lo del otro llega por red (null si todavía no llegó nada).
  const reactionsOf = (seat: Seat): number[] | null => (ctx.local.includes(seat) ? grabbers[seat].reactions : ctx.remote.data[seat]);

  const press = (seat: Seat) => {
    if (!ctx.local.includes(seat)) return;
    const round = grabbers[seat].press(ctx.now());
    if (!round) return;
    // Al lanzarse, el mismo sonido siempre; si fue antes de tiempo, el golpe contra la canasta suena en la escena.
    ctx.sfx.toss();
  };
  const handlers = useRef({ press });
  handlers.current = { press };

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      for (const seat of ctx.local) {
        const keys = ctx.local.length === 1 ? [...KEYS[0], ...KEYS[1]] : KEYS[seat];
        if (!keys.includes(event.code)) continue;
        event.preventDefault();
        handlers.current.press(seat);
        return;
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [ctx]);

  // Lo que hizo en cada ronda, para el otro teléfono; y al terminar la última, el resultado (con lo del otro).
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = ctx.now();
      if (t >= 0) for (const seat of ctx.local) ctx.report(seat, grabProgress(grabbers[seat]));
      // Un momento después del final, para que llegue lo último del otro.
      if (t < grabLength(rounds) + 0.2 && !ctx.stopped()) return;
      for (const seat of ctx.local) {
        if (reported.current[seat]) continue;
        reported.current[seat] = true;
        const other: Seat = seat === 0 ? 1 : 0;
        ctx.finish(seat, grabFinish(rounds, grabbers[seat].reactions, reactionsOf(other)));
      }
    }, REPORT_EVERY_MS);
    return () => window.clearInterval(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ctx, rounds, grabbers]);

  return (
    <>
      <Canvas
        dpr={[1, 2]}
        flat
        camera={{ fov: 42, near: 0.1, far: 120, position: [0, 2.5, 5] }}
        style={{ position: 'fixed', inset: 0, background: DAY.horizon }}
      >
        <Suspense fallback={null}>
          <GrabScene ctx={ctx} rounds={rounds} reactionsOf={reactionsOf} onPreviews={setPreviews} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} rounds={rounds} reactionsOf={reactionsOf} previews={previews} onPress={(seat) => handlers.current.press(seat)} />
    </>
  );
}

/**
 * Cuándo se resuelve la ronda (quién se lo lleva): en cuanto se sabe lo de los dos (tocaron los dos, o uno
 * tocó antes de tiempo), o al cerrarse la ventana. Antes de eso, null.
 */
function resolvedAt(round: GrabRound, a: number, b: number, t: number) {
  const known = (r: number) => r !== NONE;
  if (known(a) && known(b)) {
    const at = Math.min(round.closeAt, round.openAt + Math.max(a, b, 0) + 0.12);
    return t >= at ? at : null;
  }
  return t >= round.closeAt ? round.closeAt : null;
}

// Fotos de cada cosa que puede salir (se sacan al cargar la escena, con sus mismos modelos).
type Previews = Partial<Record<Item, string>>;

type SceneProps = {
  ctx: MinigameContext;
  rounds: GrabRound[];
  reactionsOf: (seat: Seat) => number[] | null;
  onPreviews: (previews: Previews) => void;
};

type Pose = {
  lunge: number;
  early: number;
  won: boolean;
  stung: boolean;
  resolved: number | null;
};

function GrabScene({ ctx, rounds, reactionsOf, onPreviews }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const gl = useThree((s) => s.gl);
  const frames = useRef(0);

  const mats = useMemo(
    () => ({
      grass: new MeshLambertMaterial({ color: '#8cc46a', flatShading: true }),
      garden: new MeshLambertMaterial({
        vertexColors: true,
        flatShading: true,
        emissive: '#6f8a4a',
      }),
      wicker: new MeshLambertMaterial({ color: '#c8904e', flatShading: true }),
      wickerDark: new MeshLambertMaterial({
        color: '#a06a34',
        flatShading: true,
      }),
      inside: new MeshLambertMaterial({ color: '#4a2f22', flatShading: true }),
      cloth: new MeshLambertMaterial({ color: '#e0455d', flatShading: true }),
      strawberry: new MeshLambertMaterial({
        color: '#e8344a',
        flatShading: true,
      }),
      leaf: new MeshLambertMaterial({ color: '#5aa84a', flatShading: true }),
      grape: new MeshLambertMaterial({ color: '#7b4bb0', flatShading: true }),
      stem: new MeshLambertMaterial({ color: '#6b4a2a', flatShading: true }),
      rind: new MeshLambertMaterial({ color: '#3f9a4a', flatShading: true }),
      flesh: new MeshLambertMaterial({ color: '#f4586a', flatShading: true }),
      seed: new MeshLambertMaterial({ color: '#2b1d1d' }),
      bee: new MeshLambertMaterial({ color: '#ffcc33', flatShading: true }),
      black: new MeshLambertMaterial({ color: '#2b2230', flatShading: true }),
      wing: new MeshBasicMaterial({
        color: '#ffffff',
        transparent: true,
        opacity: 0.75,
        side: DoubleSide,
        depthWrite: false,
      }),
      star: new MeshBasicMaterial({ color: '#ffd84a' }),
      spark: new MeshBasicMaterial({
        color: '#fff3b0',
        transparent: true,
        blending: AdditiveBlending,
        depthWrite: false,
      }),
      angry: new MeshBasicMaterial({ color: '#e0283c' }),
      bump: new MeshLambertMaterial({ color: '#ff8a8a', flatShading: true }),
      plate: new MeshLambertMaterial({ color: '#f4f1ea', flatShading: true }),
      bread: new MeshLambertMaterial({ color: '#f0c987', flatShading: true }),
      filling: new MeshLambertMaterial({ color: '#8cc46a', flatShading: true }),
      cup: new MeshLambertMaterial({ color: '#9fc6e8', flatShading: true }),
      tea: new MeshLambertMaterial({ color: '#a8643a' }),
    }),
    [],
  );

  // El mantel a cuadros (una textura chiquita, sin suavizar: cuadros nítidos).
  const blanket = useMemo(() => {
    const canvas = document.createElement('canvas');
    canvas.width = 8;
    canvas.height = 8;
    const g = canvas.getContext('2d')!;
    for (let y = 0; y < 8; y++)
      for (let x = 0; x < 8; x++) {
        g.fillStyle = (x + y) % 2 === 0 ? '#e0455d' : '#fff6ee';
        g.fillRect(x, y, 1, 1);
      }
    const texture = new CanvasTexture(canvas);
    texture.magFilter = NearestFilter;
    texture.colorSpace = 'srgb';
    return new MeshLambertMaterial({ map: texture });
  }, []);

  // El jardín alrededor.
  const scenery = useMemo(() => {
    const group = new Group();
    const random = createRandom('grab-garden');
    const trees = [roundTree(random), roundTree(random)];
    const bushes = [bush(random, false), bush(random, true)];
    const flowers = [flower(random, 'rose'), flower(random, 'candle'), flower(random, 'pink')];
    const add = (geometry: (typeof trees)[number], x: number, z: number, scale: number) => {
      const mesh = new Mesh(geometry, mats.garden);
      mesh.position.set(x, 0, z);
      mesh.rotation.y = random() * Math.PI * 2;
      mesh.scale.setScalar(scale);
      group.add(mesh);
    };
    for (let i = 0; i < 9; i++) add(trees[i % 2], -7 + i * 1.75 + random() * 0.6, -6 - random() * 3, 0.9 + random() * 0.3);
    for (let i = 0; i < 10; i++) add(bushes[i % 2], (i % 2 ? 1 : -1) * (2.2 + random() * 2.5), -3.5 + random() * 3, 0.7 + random() * 0.4);
    for (let i = 0; i < 40; i++) {
      const x = (random() - 0.5) * 10;
      const z = -5 + random() * 6.5;
      if (Math.abs(x) < 1.7 && z > -1.2) continue;
      add(flowers[i % 3], x, z, 0.9);
    }
    return group;
  }, [mats]);

  // La canasta: cuerpo de mimbre (con tiras), el asa, y la tapa con bisagra atrás (se abre hacia atrás).
  const basket = useMemo(() => {
    const group = new Group();
    const body = new Mesh(new BoxGeometry(0.62, 0.34, 0.44), mats.wicker);
    body.position.y = 0.17;
    group.add(body);
    for (let i = 0; i < 3; i++) {
      const band = new Mesh(new BoxGeometry(0.64, 0.035, 0.46), mats.wickerDark);
      band.position.y = 0.06 + i * 0.11;
      group.add(band);
    }
    const inside = new Mesh(new BoxGeometry(0.56, 0.02, 0.38), mats.inside);
    inside.position.y = 0.335;
    group.add(inside);
    const handle = new Mesh(new TorusGeometry(0.2, 0.025, 5, 12, Math.PI), mats.wickerDark);
    handle.position.set(0, 0.34, 0);
    group.add(handle);
    const lid = new Group();
    lid.position.set(0, 0.34, -0.22);
    const lidBoard = new Mesh(new BoxGeometry(0.64, 0.05, 0.46), mats.wicker);
    lidBoard.position.set(0, 0.025, 0.22);
    const cloth = new Mesh(new BoxGeometry(0.2, 0.052, 0.47), mats.cloth);
    cloth.position.set(0, 0.026, 0.22);
    lid.add(lidBoard, cloth);
    group.add(lid);
    return { group, lid };
  }, [mats]);

  // Lo que sale de la canasta: uno de cada, y se muestra el de la ronda.
  const items = useMemo(() => {
    const make = (item: Item) => {
      const group = new Group();
      if (item === 'fresa') {
        const berry = new Mesh(new ConeGeometry(0.11, 0.2, 7).rotateX(Math.PI), mats.strawberry);
        berry.scale.set(1, 1, 1);
        const top = new Mesh(new ConeGeometry(0.09, 0.04, 6), mats.leaf);
        top.position.y = 0.11;
        group.add(berry, top);
      } else if (item === 'uvas') {
        const grape = new SphereGeometry(0.045, 6, 5);
        const spots = [
          [0, 0.08, 0],
          [-0.05, 0.04, 0.02],
          [0.05, 0.04, 0.02],
          [0, 0.03, -0.04],
          [-0.03, -0.01, 0.02],
          [0.03, -0.01, 0],
          [0, -0.06, 0.01],
        ];
        for (const [x, y, z] of spots) {
          const g = new Mesh(grape, mats.grape);
          g.position.set(x, y, z);
          group.add(g);
        }
        const stem = new Mesh(new CylinderGeometry(0.008, 0.008, 0.06), mats.stem);
        stem.position.y = 0.14;
        group.add(stem);
      } else if (item === 'sandia') {
        const rind = new Mesh(new CylinderGeometry(0.2, 0.2, 0.07, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), mats.rind);
        const flesh = new Mesh(new CylinderGeometry(0.175, 0.175, 0.08, 14, 1, false, -Math.PI / 2, Math.PI).rotateX(Math.PI / 2), mats.flesh);
        group.add(rind, flesh);
        for (let i = 0; i < 5; i++) {
          const a = -Math.PI / 2 + ((i + 0.5) / 5) * Math.PI;
          const seed = new Mesh(new BoxGeometry(0.015, 0.025, 0.09), mats.seed);
          seed.position.set(Math.sin(a) * 0.1, -Math.cos(a) * 0.1, 0);
          group.add(seed);
        }
        group.rotation.z = Math.PI;
        const holder = new Group();
        holder.add(group);
        holder.position.y = -0.05;
        const wrap = new Group();
        wrap.add(holder);
        return wrap;
      } else {
        const body = new Mesh(new SphereGeometry(0.085, 8, 6), mats.bee);
        body.scale.set(1, 1, 1.35);
        group.add(body);
        for (const z of [-0.035, 0.035]) {
          const stripe = new Mesh(new TorusGeometry(0.083, 0.012, 4, 12), mats.black);
          stripe.position.z = z;
          group.add(stripe);
        }
        const sting = new Mesh(new ConeGeometry(0.028, 0.08, 5).rotateX(-Math.PI / 2), mats.black);
        sting.position.z = -0.15;
        group.add(sting);
        // Cara de enojada: ojos negros, cejas en V (bajan hacia el medio) y la venita de enojo en la frente.
        const eyes = new SphereGeometry(0.022, 6, 5);
        for (const side of [-1, 1]) {
          const eye = new Mesh(eyes, mats.black);
          eye.position.set(side * 0.036, 0.025, 0.1);
          const brow = new Mesh(new BoxGeometry(0.05, 0.012, 0.012), mats.black);
          brow.position.set(side * 0.034, 0.055, 0.108);
          brow.rotation.z = side * 0.55;
          group.add(eye, brow);
        }
        const vein = new Group();
        for (let i = 0; i < 4; i++) {
          const bar = new Mesh(new BoxGeometry(0.035, 0.01, 0.01), mats.angry);
          const a = (i * Math.PI) / 2 + Math.PI / 4;
          bar.position.set(Math.cos(a) * 0.018, Math.sin(a) * 0.018, 0);
          bar.rotation.z = a + Math.PI / 2;
          vein.add(bar);
        }
        vein.position.set(0.045, 0.078, 0.1);
        vein.name = 'vein';
        group.add(vein);
        for (const side of [-1, 1]) {
          const wing = new Mesh(new PlaneGeometry(0.1, 0.06).translate(0.05, 0, 0), mats.wing);
          wing.position.set(side * 0.02, 0.07, 0);
          wing.rotation.set(-Math.PI / 2, 0, side === -1 ? Math.PI : 0);
          wing.name = 'wing';
          group.add(wing);
        }
      }
      return group;
    };
    const all = {
      fresa: make('fresa'),
      uvas: make('uvas'),
      sandia: make('sandia'),
      abeja: make('abeja'),
    } as Record<Item, Group>;
    // Grandes, que se vean bien desde lejos (el tamaño se aplica a un hijo: el de afuera se escala al irse).
    for (const [item, group] of Object.entries(all)) {
      const inner = new Group();
      // La abeja, más grande: que se le vea bien la cara de enojada.
      inner.scale.setScalar(item === 'abeja' ? ITEM_SCALE * 1.45 : ITEM_SCALE);
      inner.add(...group.children);
      group.add(inner);
      all[item as Item] = group;
    }
    // El brillo y las chispitas (o el halo rojo de la abeja).
    const glowTexture = (() => {
      const canvas = document.createElement('canvas');
      canvas.width = canvas.height = 64;
      const g = canvas.getContext('2d')!;
      const gradient = g.createRadialGradient(32, 32, 0, 32, 32, 32);
      gradient.addColorStop(0, 'rgba(255,255,255,1)');
      gradient.addColorStop(0.35, 'rgba(255,255,255,0.45)');
      gradient.addColorStop(1, 'rgba(255,255,255,0)');
      g.fillStyle = gradient;
      g.fillRect(0, 0, 64, 64);
      return new CanvasTexture(canvas);
    })();
    const fx = {} as Record<Item, { glow: Sprite; sparks: Mesh[] }>;
    for (const item of Object.keys(all) as Item[]) {
      const style = GLOW[item];
      const glow = new Sprite(
        new SpriteMaterial({
          map: glowTexture,
          color: style.color,
          blending: AdditiveBlending,
          depthWrite: false,
          transparent: true,
          opacity: style.opacity,
        }),
      );
      glow.scale.setScalar(style.size);
      const sparks = Array.from({ length: style.sparks }, () => {
        const spark = new Mesh(new OctahedronGeometry(0.035, 0), mats.spark);
        all[item].add(spark);
        return spark;
      });
      all[item].add(glow);
      all[item].visible = false;
      fx[item] = { glow, sparks };
    }
    return { groups: all, fx, previews: {} as Previews };
  }, [mats]);

  // Las fotos para el cartel y los carteles de puntos, sin el brillo. Ya montada la escena (el renderer tiene
  // su tamaño: sacarlas antes lo deja con el viewport de la foto).
  useEffect(() => {
    for (const item of Object.keys(items.groups) as Item[]) {
      const group = items.groups[item];
      const { glow, sparks } = items.fx[item];
      [glow, ...sparks].forEach((o) => (o.visible = false));
      group.rotation.set(0, item === 'abeja' ? -0.4 : 0.4, 0);
      group.position.set(0, 0, 0);
      group.scale.setScalar(1);
      items.previews[item] = snapshotObject(gl, group, {
        from: new Vector3(0, 0.12, item === 'sandia' ? 1.45 : 1.15),
        at: new Vector3(0, item === 'sandia' ? -0.05 : 0, 0),
      });
      [glow, ...sparks].forEach((o) => (o.visible = true));
    }
    onPreviews({ ...items.previews });
  }, [items, gl, onPreviews]);

  // Estallido de chispas doradas al agarrar una fruta.
  const burst = useMemo(() => {
    const group = new Group();
    const parts = Array.from({ length: BURST }, () => {
      const mesh = new Mesh(new OctahedronGeometry(0.04, 0), mats.star);
      mesh.visible = false;
      group.add(mesh);
      return { mesh, v: new Vector3(), life: 0 };
    });
    return { group, parts };
  }, [mats]);
  const fire = (at: Vector3) => {
    for (const p of burst.parts) {
      p.mesh.position.copy(at);
      p.v.set((Math.random() - 0.5) * 2.4, 1 + Math.random() * 1.6, (Math.random() - 0.5) * 2.4);
      p.life = 0.5 + Math.random() * 0.3;
      p.mesh.visible = true;
    }
  };

  // El chichón rojo de a quien le picó la abeja.
  const bumps = useMemo(
    () =>
      chibis.map((chibi) => {
        const mesh = new Mesh(new SphereGeometry(0.07, 7, 5), mats.bump);
        mesh.visible = false;
        mesh.position.set(0.05 * (chibi.height / CHIBI_SCALE), (chibi.height / CHIBI_SCALE) * 0.98, 0.12 * (chibi.height / CHIBI_SCALE));
        chibi.root.add(mesh);
        return mesh;
      }),
    [chibis, mats],
  );

  // Lo del pícnic: platos con sándwiches y tazas de té en las esquinas del mantel.
  const props = useMemo(() => {
    const group = new Group();
    const plate = (x: number, z: number) => {
      const dish = new Mesh(new CylinderGeometry(0.16, 0.13, 0.025, 14), mats.plate);
      dish.position.set(x, 0.015, z);
      group.add(dish);
      for (const [dx, dz, r] of [
        [-0.04, 0, 0.3],
        [0.05, 0.03, -0.4],
      ]) {
        const sandwich = new Group();
        const slice = new BoxGeometry(0.1, 0.018, 0.1);
        const bottom = new Mesh(slice, mats.bread);
        const filling = new Mesh(new BoxGeometry(0.105, 0.012, 0.105), mats.filling);
        filling.position.y = 0.015;
        const top = new Mesh(slice, mats.bread);
        top.position.y = 0.03;
        sandwich.add(bottom, filling, top);
        sandwich.position.set(x + dx, 0.04, z + dz);
        sandwich.rotation.y = r;
        group.add(sandwich);
      }
    };
    const cup = (x: number, z: number) => {
      const body = new Mesh(new CylinderGeometry(0.05, 0.04, 0.08, 10), mats.cup);
      body.position.set(x, 0.045, z);
      const tea = new Mesh(new CylinderGeometry(0.045, 0.045, 0.005, 10), mats.tea);
      tea.position.set(x, 0.08, z);
      const handle = new Mesh(new TorusGeometry(0.025, 0.008, 4, 8), mats.cup);
      handle.position.set(x + 0.055, 0.05, z);
      group.add(body, tea, handle);
    };
    plate(-1.05, 0.62);
    plate(1.1, -0.55);
    cup(1.2, 0.7);
    cup(-1.2, -0.6);
    cup(-0.85, 0.72);
    return group;
  }, [mats]);

  // Estrellitas del mareo (al lanzarse antes de tiempo contra la tapa cerrada).
  const dizzy = useMemo(
    () =>
      chibis.map((chibi) => {
        const group = new Group();
        for (let i = 0; i < 3; i++) group.add(new Mesh(new OctahedronGeometry(0.06, 0), mats.star));
        group.visible = false;
        group.position.y = (chibi.height / CHIBI_SCALE) * 1.05;
        chibi.root.add(group);
        return group;
      }),
    [chibis, mats],
  );

  useEffect(() => {
    chibis.forEach((chibi, seat) => {
      chibi.root.position.set(CHIBI_X[seat], 0, CHIBI_Z);
      chibi.root.rotation.y = FACING[seat];
    });
  }, [chibis]);

  const popups = useRef<(HTMLDivElement | null)[]>([null, null]);
  const lastT = useRef(-Infinity);
  const shakeAt = useRef(-1e9);
  // Cuándo se resolvió cada ronda: se fija la primera vez (si no, al cerrarse la ventana cambiaba y las
  // animaciones del que agarró se repetían).
  const resolvedRounds = useRef(new Map<number, number>());
  // Cuándo se lanzó antes de tiempo cada uno (en la ronda actual): desde ahí, el tropiezo y el golpe.
  const earlyAt = useRef<[{ round: number; at: number } | null, { round: number; at: number } | null]>([null, null]);
  const nextNote = useRef(0);
  const target = useMemo(() => new Vector3(), []);
  const pole = useMemo(() => new Vector3(), []);

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const t = ctx.now();
    const previousT = lastT.current;
    lastT.current = t;
    const crossed = (at: number) => previousT < at && t >= at && t - at < 0.4;
    const round = grabRoundAt(rounds, t);
    const outcome = ctx.outcome();
    const reactions = ([0, 1] as const).map((seat) => reactionsOf(seat)?.[round.index] ?? NONE) as [number, number];
    let resolved: number | null = null;
    if (!outcome) {
      resolved = resolvedRounds.current.get(round.index) ?? resolvedAt(round, reactions[0], reactions[1], t);
      if (resolved !== null) resolvedRounds.current.set(round.index, resolved);
    }
    const winners = grabWinners(reactions[0], reactions[1]);
    const open = t >= round.openAt;

    // La canasta: quieta, se sacude o espía (engaños), y se abre de golpe.
    let lid = 0;
    let shake = 0;
    if (!outcome) {
      for (const feint of round.feints) {
        const k = (t - feint.at) / GRAB.feint;
        if (k < 0 || k > 1) continue;
        if (feint.kind === 'shake') shake = Math.sin(k * Math.PI * 9) * (1 - k) * 0.12;
        else lid = Math.sin(k * Math.PI) * 0.35;
        if (crossed(feint.at)) feint.kind === 'shake' ? ctx.sfx.rattle() : ctx.sfx.squeak();
      }
      if (open) lid = 1.9 * easeOutBack(clamp01((t - round.openAt) / 0.16));
      // La musiquita de espera: punteada, mientras está cerrada; se apaga de golpe en cada engaño (y vuelve)
      // y al abrirse se corta.
      if (t >= round.readyAt && t < round.openAt) {
        if (nextNote.current < round.readyAt || nextNote.current > t + 1) nextNote.current = round.readyAt + Math.ceil((t - round.readyAt) / WAIT_STEP) * WAIT_STEP;
        while (nextNote.current < t + 0.1 && nextNote.current < round.openAt) {
          const step = Math.round((nextNote.current - round.readyAt) / WAIT_STEP) % WAIT_TUNE.length;
          let volume = 1;
          for (const feint of round.feints) {
            const since = nextNote.current - feint.at;
            if (since >= 0 && since < 1.2) volume = Math.min(volume, since < 0.7 ? 0.12 : 0.12 + (0.88 * (since - 0.7)) / 0.5);
          }
          const delay = Math.max(0, nextNote.current - t);
          if (WAIT_TUNE[step]) ctx.sfx.pluck(WAIT_TUNE[step], delay, 0.06 * volume);
          if (WAIT_BASS[step]) ctx.sfx.pluck(WAIT_BASS[step], delay, 0.07 * volume);
          nextNote.current += WAIT_STEP;
        }
      }
      if (crossed(round.openAt)) {
        shakeAt.current = now;
        ctx.sfx.pop();
        if (round.item === 'abeja') ctx.sfx.buzz(0.8);
        else ctx.sfx.ding();
      }
    }
    basket.lid.rotation.x = -lid;
    basket.group.rotation.z = shake;
    basket.group.position.y = Math.abs(shake) * 0.3;

    // Lo que salió: sube de la canasta y flota (brillando, o la abeja enojada); al resolverse, vuela a las manos
    // (o a la cara) de quien lo agarró. La fruta se la come; la abeja se queda zumbándole alrededor.
    for (const item of Object.keys(items.groups) as Item[]) items.groups[item].visible = false;
    const shown = items.groups[round.item];
    const { glow, sparks } = items.fx[round.item];
    const bee = round.item === 'abeja';
    const taker = resolved !== null ? (winners[0] ? 0 : winners[1] ? 1 : null) : null;
    if (!outcome && open) {
      shown.visible = true;
      const rise = easeOutBack(clamp01((t - round.openAt) / 0.25));
      const float = new Vector3(0, 0.2 + 0.55 * rise + Math.sin(now / 250) * 0.03, 0);
      if (bee) {
        // Zigzag nervioso, siempre mirando hacia adelante (la cara de enojada a la vista).
        float.x = Math.sin(now / 140) * 0.14 + Math.sin(now / 47) * 0.03;
        float.z = 0.08 + Math.cos(now / 190) * 0.06;
        float.y += Math.sin(now / 60) * 0.02;
        shown.rotation.set(0, Math.sin(now / 160) * 0.5, Math.sin(now / 90) * 0.15);
        shown.traverse((o) => {
          if (o.name === 'wing') o.rotation.y = Math.sin(now / 18) * 0.6;
          // La venita late al revés (se encoge en vez de hincharse), para comparar.
          if (o.name === 'vein') o.scale.setScalar(1 - 0.3 * Math.abs(Math.sin(now / 110)));
        });
      } else shown.rotation.set(0, now / 600, 0);
      let scale = 1;
      let shine = 1;
      if (resolved !== null && taker !== null) {
        const k = easeOut(clamp01((t - resolved) / 0.3));
        const chibi = chibis[taker];
        const h = chibi.height / CHIBI_SCALE;
        if (bee) {
          // Le da vueltas a la cabeza, zumbando.
          const a = now / 160;
          const head = chibi.root.localToWorld(target.set(Math.cos(a) * 0.3 * h, 1.05 * h + Math.sin(now / 70) * 0.03, Math.sin(a) * 0.3 * h));
          float.lerp(head, k);
        } else {
          const head = chibi.root.localToWorld(target.set(0, 1.2 * h, 0));
          float.lerp(head, k);
          // Y se la come: se achica de a mordiscos.
          const munch = clamp01((t - resolved - MUNCH_AT) / 0.45);
          scale = munch > 0 ? Math.max(0.001, 1 - munch) * (1 + 0.15 * Math.sin(munch * Math.PI * 6)) : 1;
          if (crossed(resolved + MUNCH_AT) || crossed(resolved + MUNCH_AT + 0.22)) ctx.sfx.thunk();
        }
        shine = Math.max(0, 1 - (t - resolved) / 0.4);
      } else if (resolved !== null) {
        // Nadie: se queda y se va encogiendo.
        scale = Math.max(0.001, 1 - clamp01((t - resolved - 0.8) / 0.4));
      }
      shown.scale.setScalar(scale);
      shown.position.copy(float);
      // El brillo late (la abeja, rápido y rojo); las chispitas giran y titilan.
      const pulse = bee ? 0.75 + 0.25 * Math.sin(now / 70) : 0.85 + 0.15 * Math.sin(now / 200);
      (glow.material as SpriteMaterial).opacity = GLOW[round.item].opacity * pulse * (bee ? 1 : shine) * clamp01(rise);
      glow.scale.setScalar(GLOW[round.item].size * (0.9 + 0.1 * pulse));
      sparks.forEach((spark, i) => {
        const a = now / 700 + (i / sparks.length) * Math.PI * 2;
        const r = 0.22 + 0.08 * Math.sin(now / 300 + i * 1.7);
        spark.position.set(Math.cos(a) * r, Math.sin(now / 260 + i) * 0.14, Math.sin(a) * r);
        spark.scale.setScalar(Math.max(0.001, shine * clamp01(rise) * (0.5 + 0.5 * Math.abs(Math.sin(now / 150 + i * 2.1)))));
      });
      if (resolved !== null && crossed(resolved)) {
        const localTaker = taker !== null && ctx.local.includes(taker as Seat);
        // Chispas doradas solo con la fruta (las rojas de la abeja parecían sangre).
        if (taker !== null && !bee) fire(float);
        if (bee && taker !== null) localTaker ? ctx.sfx.stumble() : ctx.sfx.buzz(0.3);
        else if (taker !== null) localTaker ? ctx.sfx.sparkle() : ctx.sfx.pop();
      }
    }
    for (const p of burst.parts) {
      if (p.life <= 0) continue;
      p.life -= dt;
      p.v.y -= 6 * dt;
      p.mesh.position.addScaledVector(p.v, dt);
      p.mesh.rotation.y += 10 * dt;
      p.mesh.scale.setScalar(Math.max(0.001, Math.min(1, p.life * 3)));
      if (p.life <= 0) p.mesh.visible = false;
    }

    for (const seat of [0, 1] as const) {
      const chibi = chibis[seat];
      const h = chibi.height / CHIBI_SCALE;
      const reaction = reactions[seat];
      const pose: Pose = {
        lunge: reaction >= 0 ? clamp01((t - round.openAt - reaction) / LUNGE_TIME) : 0,
        early: reaction === EARLY ? 1 : 0,
        won: resolved !== null && winners[seat] && round.item !== 'abeja',
        stung: resolved !== null && winners[seat] && round.item === 'abeja',
        resolved,
      };
      chibi.reset();
      chibi.root.position.set(CHIBI_X[seat], 0, CHIBI_Z);
      chibi.root.rotation.set(0, FACING[seat], 0, 'YXZ');
      if (reaction === EARLY && earlyAt.current[seat]?.round !== round.index) earlyAt.current[seat] = { round: round.index, at: t };
      const tripAt = reaction === EARLY ? earlyAt.current[seat]!.at : null;
      dizzy[seat].visible = false;
      bumps[seat].visible = !outcome && pose.stung;
      if (pose.stung) bumps[seat].scale.setScalar(Math.max(0.001, easeOutBack(clamp01((t - resolved!) / 0.3))));
      const gameWon = outcome?.complete && (outcome.winner === seat || outcome.winner === null);
      if (gameWon) {
        chibi.root.position.y = chibi.celebrate(now);
      } else if (outcome?.complete) {
        chibi.sulk(now);
      } else if (t < round.readyAt) {
        // Entre rondas (y en la cuenta regresiva): de pie, con los brazos al costado, respirando.
        const breathe = Math.sin(now / 600 + seat);
        chibi.turn('Spine', 4 + breathe * 2);
        chibi.arm('Left', 72 + breathe * 2, 4, 12);
        chibi.arm('Right', 72 + breathe * 2, 4, 12);
      } else if (pose.early && tripAt !== null) {
        // Se lanzó con la canasta cerrada: tropieza hacia adelante, se da con la cabeza contra la canasta
        // (¡bonk!) y cae de espaldas, noqueado, con estrellitas.
        const since = t - tripAt;
        const forward = new Vector3(Math.sin(FACING[seat]), 0, Math.cos(FACING[seat]));
        if (crossed(tripAt + TRIP)) {
          ctx.sfx.bonk();
          shakeAt.current = now;
        }
        let pitch: number;
        let reach: number;
        if (since < TRIP) {
          const k = easeOut(since / TRIP);
          pitch = 0.75 * k;
          reach = 0.3 * k;
          chibi.arm('Left', 20, -70 * k, 10);
          chibi.arm('Right', 20, -70 * k, 10);
        } else {
          const k = easeOutBack(clamp01((since - TRIP) / KNOCKDOWN));
          pitch = 0.75 - (0.75 + Math.PI / 2) * k;
          // Cae de espaldas, pero con los pies junto a la canasta (así la cabeza queda en pantalla).
          reach = 0.3 + 0.35 * k;
          chibi.arm('Left', 40 - 60 * k, 10, 20);
          chibi.arm('Right', 40 - 60 * k, 10, 20);
          chibi.turn('LeftUpperLeg', -40 * k);
          chibi.turn('RightUpperLeg', -25 * k);
          chibi.turn('Head', 10, Math.sin(now / 180) * 15 * k, 0);
        }
        chibi.root.rotation.x = pitch;
        chibi.root.position.addScaledVector(forward, reach);
        // Tirado: un poco levantado para que la espalda quede sobre el mantel.
        if (pitch < 0) chibi.root.position.y = 0.04 * h * Math.min(1, -pitch);
        dizzy[seat].visible = since > TRIP;
        dizzy[seat].children.forEach((star, i) => {
          const a = now / 250 + (i * Math.PI * 2) / 3;
          star.position.set(Math.cos(a) * 0.18 * h, Math.sin(a * 2) * 0.03 * h, Math.sin(a) * 0.18 * h);
          star.rotation.y = now / 200;
        });
      } else if (pose.stung) {
        // ¡Le picó! Salta con las manos en la cara.
        const k = (t - resolved!) / 0.5;
        chibi.root.position.y = Math.abs(Math.sin(k * Math.PI * 2)) * 0.12 * h * Math.max(0, 1 - k / 3);
        chibi.arm('Left', -10, -60, 110);
        chibi.arm('Right', -10, -60, 110);
        chibi.turn('Head', -15, Math.sin(now / 90) * 20, 0);
      } else if (pose.won) {
        // Lo agarró: de pie, con lo que agarró bien alto.
        const k = easeOut(clamp01((t - resolved!) / 0.3));
        chibi.arm('Left', -80 * k, -10, 20);
        chibi.arm('Right', -80 * k, -10, 20);
        chibi.root.position.y = Math.abs(Math.sin(now / 160)) * 0.05 * h * k;
      } else {
        // En guardia, o lanzándose: agachado, inclinado hacia la canasta, con las manos listas.
        const lunge = easeOut(pose.lunge);
        const tense = t < round.openAt ? Math.sin(now / 70) * 0.8 : 0;
        const lost = resolved !== null && reaction >= 0 && !winners[seat];
        chibi.crouch(45 - 25 * lunge, 80 - 40 * lunge);
        chibi.turn('Spine', 25 + 25 * lunge + tense);
        chibi.turn('Head', -15 - 10 * lunge + (lost ? 30 : 0), 0, 0);
        const forward = new Vector3(Math.sin(FACING[seat]), 0, Math.cos(FACING[seat]));
        chibi.root.position.addScaledVector(forward, LUNGE * lunge);
        chibi.root.updateMatrixWorld(true);
        const reachZ = 0.22 + 0.25 * lunge;
        chibi.reach(
          'Left',
          chibi.root.localToWorld(target.set(0.1 * h, 0.35 * h, reachZ * h)).clone(),
          chibi.root.localToWorld(pole.set(0.4 * h, 0.2 * h, -0.1 * h)).clone(),
        );
        chibi.reach(
          'Right',
          chibi.root.localToWorld(target.set(-0.1 * h, 0.35 * h, reachZ * h)).clone(),
          chibi.root.localToWorld(pole.set(-0.4 * h, 0.2 * h, -0.1 * h)).clone(),
        );
      }

      // Arriba de la cabeza: lo que ganó (con la foto) o el piquete, o «tarde»; y abajo el tiempo, del mismo
      // tamaño para los dos (así se comparan de un vistazo). O «¡muy pronto!».
      const popup = popups.current[seat];
      if (popup) {
        let main = '';
        let time = '';
        let color = '#fff6ee';
        let picture: string | undefined;
        if (!outcome && t >= round.readyAt) {
          if (reaction === EARLY && (ctx.local.includes(seat) || resolved !== null)) {
            main = '¡Muy pronto!';
            color = '#ffb3b3';
          } else if (resolved !== null) {
            const [points] = grabPoints(round, reaction, seat === 0 ? reactions[1] : reactions[0]);
            time = reaction >= 0 ? `${reaction.toFixed(2).replace('.', ',')} s` : '';
            if (points > 0) {
              main = `+${points}`;
              color = PALETTE.candle;
              picture = items.previews[round.item];
            } else if (points < 0) {
              main = `${points}`.replace('-', '−');
              color = '#ff8a8a';
              picture = items.previews.abeja;
            } else if (time) main = 'tarde';
          }
        }
        const key = `${round.index}:${main}:${time}`;
        if (popup.dataset.key !== key) {
          popup.dataset.key = key;
          const big = main.startsWith('+') || main.startsWith('−');
          popup.innerHTML = main
            ? `<div class="${big ? 'grab-main' : 'grab-note'}">${picture ? `<img src="${picture}" width="40" height="40" alt="" />` : ''}<span>${main}</span></div>${time ? `<div class="grab-time">${time}</div>` : ''}`
            : '';
          if (main)
            popup.animate([{ transform: 'scale(0.5)' }, { transform: 'scale(1.2)', offset: 0.6 }, { transform: 'scale(1)' }], {
              duration: 300,
              easing: 'ease-out',
            });
        }
        popup.style.color = color;
        popup.style.opacity = main ? '1' : '0';
      }
    }

    // La cámara: los dos y la canasta de ancho.
    const aspect = size.width / Math.max(1, size.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    // Mientras se espera, la cámara se acerca despacito; al abrirse vuelve de golpe y tiembla un poco.
    const back = !outcome && t >= round.openAt ? 1 - clamp01((t - round.openAt) / 0.25) : 0;
    // Mientras se espera se acerca; cada engaño (sacudida o espiada) la aleja un poco de golpe, con un temblor,
    // la deja quieta un momento y después sigue acercándose desde ahí.
    const zoomAt = (time: number) => {
      let zoom = time - round.readyAt;
      for (const feint of round.feints) {
        const since = time - feint.at;
        if (since < 0) continue;
        zoom -= FEINT_PULL * easeOut(clamp01(since / 0.12)) + Math.min(since, FEINT_HOLD);
      }
      return Math.max(-0.35, zoom / 4);
    };
    if (!outcome) for (const feint of round.feints) if (crossed(feint.at)) shakeAt.current = now;
    const push = !outcome && t >= round.readyAt && t < round.openAt ? Math.min(1, zoomAt(t)) : back * Math.min(1, zoomAt(round.openAt));
    const distance = Math.max(4.2, VISIBLE_WIDTH / 2 / (halfHeight * aspect)) * (1 - 0.1 * push);
    camera.position.copy(LOOK_AT).addScaledVector(VIEW_DIR, distance);
    const jolt = Math.max(0, 1 - (now - shakeAt.current) / 300) * 0.035;
    camera.position.x += (Math.random() - 0.5) * jolt;
    camera.position.y += (Math.random() - 0.5) * jolt;
    camera.lookAt(LOOK_AT);
  });

  return (
    <>
      <DaySky clouds={CLOUDS} />
      <fog attach="fog" args={[DAY.horizon, 16, 45]} />
      <ambientLight intensity={1.5} color="#fff2f2" />
      <directionalLight position={[3, 7, 5]} intensity={2.2} color="#fff1d6" />
      <mesh material={mats.grass} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0, -8]}>
        <planeGeometry args={[70, 70]} />
      </mesh>
      <mesh material={blanket} rotation={[-Math.PI / 2, 0, 0]} position={[0, 0.005, 0.05]}>
        <planeGeometry args={[2.9, 1.7]} />
      </mesh>
      <primitive object={scenery} />
      <primitive object={basket.group} />
      <primitive object={props} />
      <primitive object={burst.group} />
      {(Object.keys(items.groups) as Item[]).map((item) => (
        <primitive key={item} object={items.groups[item]} />
      ))}
      {([0, 1] as const).map((seat) => (
        <group key={seat}>
          <primitive object={chibis[seat].root} />
          {/* Los carteles, fijos sobre donde está parado (no giran con el cuerpo si se cae). */}
          <group position={[CHIBI_X[seat], 0, CHIBI_Z]}>
            <Html center position={[0, chibis[seat].height * 1.2, 0]} zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
              <div style={nameTag}>{name(seat)}</div>
            </Html>
            <Html center position={[0, chibis[seat].height * 1.5, 0]} zIndexRange={[3, 0]} style={{ pointerEvents: 'none' }}>
              <div ref={(node) => void (popups.current[seat] = node)} style={popupStyle} />
            </Html>
          </group>
        </group>
      ))}
    </>
  );
}

type HudProps = {
  ctx: MinigameContext;
  rounds: GrabRound[];
  reactionsOf: (seat: Seat) => number[] | null;
  previews: Previews;
  onPress: (seat: Seat) => void;
};

// El orden en que se muestran en el cartel: de la que menos vale a la que más, y la abeja al final.
const LEGEND: Item[] = ['fresa', 'uvas', 'sandia', 'abeja'];

function Hud({ ctx, rounds, reactionsOf, previews, onPress }: HudProps) {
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
  const round = grabRoundAt(rounds, t);
  const pair = ctx.local.length === 2;
  const ended = ctx.outcome() !== null || ctx.stopped();
  const all = ([0, 1] as const).map((seat) => reactionsOf(seat));
  // Los puntos de cada uno, sumando las rondas ya resueltas.
  const scoreOf = (seat: Seat) =>
    rounds.reduce((sum, r) => {
      const a = all[0]?.[r.index] ?? NONE;
      const b = all[1]?.[r.index] ?? NONE;
      if (t < r.readyAt || resolvedAt(r, a, b, t) === null) return sum;
      return sum + grabPoints(r, a, b)[seat];
    }, 0);
  const bannerK = (t - round.startAt) / (round.readyAt - round.startAt);
  const showBanner = !ended && t >= 0 && bannerK >= 0 && bannerK < 1;
  // En la cuenta regresiva, el cartel con lo que vale cada cosa.
  const intro = !ended && t < 0;
  const bannerOpacity = showBanner ? Math.min(1, bannerK / 0.15, (1 - bannerK) / 0.2) : 0;
  const armedFor = (seat: Seat) => !ended && t >= round.readyAt && t <= round.closeAt && (all[seat]?.[round.index] ?? NONE) === NONE;
  const open = t >= round.openAt && t <= round.closeAt;
  const final = round.index === rounds.length - 1;
  return (
    <>
      <style>{CSS}</style>
      {([0, 1] as const).map((seat) => {
        const score = scoreOf(seat);
        return (
          <div key={seat} style={panel(seat)}>
            <div style={panelName}>{name(seat)}</div>
            {/* Al cambiar, el número salta (la clave nueva vuelve a disparar la animación). */}
            <div key={score} className={t > 0.5 ? 'grab-bump' : undefined} style={panelScore}>
              {score < 0 ? `−${-score}` : score}
            </div>
          </div>
        );
      })}
      {!ended && t >= 0 && !showBanner && <div style={roundBadge}>{`Ronda ${round.index + 1}/${rounds.length}`}</div>}
      {/* Lo que vale cada cosa, chiquito, siempre a la vista (fuera del primer cartel, que lo explica en grande). */}
      {!ended && !intro && (
        <div style={miniLegend}>
          {LEGEND.map((item) => (
            <span key={item} style={miniItem}>
              {previews[item] && <img src={previews[item]} width={18} height={18} alt={ITEM_NAMES[item]} style={{ display: 'block' }} />}
              <span
                style={{
                  color: ITEM_POINTS[item] > 0 ? PALETTE.candle : '#ff8a8a',
                }}
              >
                {ITEM_POINTS[item] > 0 ? `+${ITEM_POINTS[item]}` : `−${-ITEM_POINTS[item]}`}
              </span>
            </span>
          ))}
        </div>
      )}
      {(showBanner || intro) && (
        <div style={{ ...banner, opacity: intro ? Math.min(1, (t + 0.3) / -0.3 + 1, 1) : bannerOpacity }}>
          {!intro && <div style={bannerText}>{final ? '¡Ronda final!' : `Ronda ${round.index + 1}`}</div>}
          {intro && <div style={bannerText}>¡Manos a la canasta!</div>}
          {intro && (
            <>
              <div style={legendRow}>
                {LEGEND.map((item) => (
                  <div key={item} style={legendCard(item === 'abeja')}>
                    {previews[item] ? (
                      <img src={previews[item]} width={48} height={48} alt={ITEM_NAMES[item]} style={{ display: 'block' }} />
                    ) : (
                      <div style={{ height: 48 }} />
                    )}
                    <div style={legendPoints(ITEM_POINTS[item])}>{ITEM_POINTS[item] > 0 ? `+${ITEM_POINTS[item]}` : `−${-ITEM_POINTS[item]}`}</div>
                    <div style={legendName}>{item === 'abeja' ? '¡pica!' : ITEM_NAMES[item]}</div>
                  </div>
                ))}
              </div>
              <div style={bannerHint}>Agarra la fruta · a la abeja, ¡ni la toques!</div>
            </>
          )}
        </div>
      )}
      {!ended && open && t < round.openAt + 0.6 && (
        <div className="grab-flash" style={flash(round.item === 'abeja')}>
          {round.item === 'abeja' ? '¡Abeja! ¡No!' : `¡${ITEM_NAMES[round.item]}! +${ITEM_POINTS[round.item]}`}
        </div>
      )}
      <div style={buttonsRow(ended)}>
        {ctx.local.map((seat) => (
          <button
            key={seat}
            className="grab-button"
            style={grabButton(pair, armedFor(seat))}
            onPointerDown={(event) => {
              event.preventDefault();
              onPress(seat);
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <span style={buttonLabel(pair)}>¡Agarra!</span>
            {pair && <span style={buttonName}>{name(seat)}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

const CSS = `
.grab-button { transition: transform 50ms ease-out, filter 50ms, opacity 150ms; }
.grab-button:active { transform: scale(0.92); filter: brightness(1.12); }
.grab-main { display: flex; align-items: center; justify-content: center; gap: 2px; font: italic 900 36px ${SERIF}; line-height: 40px; }
.grab-note { display: flex; align-items: center; justify-content: center; height: 40px; font: italic 900 22px ${SERIF}; }
.grab-time { font: italic 900 24px ${SERIF}; color: #fff6ee; text-align: center; }
@keyframes grab-bump { 0% { transform: scale(1); } 35% { transform: scale(1.6); color: #ffd166; } 100% { transform: scale(1); } }
.grab-bump { animation: grab-bump 450ms ease-out; transform-origin: left center; display: inline-block; }
@keyframes grab-flash { 0% { transform: translate(-50%, -50%) scale(0.4); } 60% { transform: translate(-50%, -50%) scale(1.15); } 100% { transform: translate(-50%, -50%) scale(1); } }
.grab-flash { animation: grab-flash 260ms ease-out; }
`;

const nameTag: CSSProperties = {
  font: `600 11px ${SANS}`,
  color: COLORS.overlayText,
  background: COLORS.overlay,
  padding: '1px 7px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
};
const popupStyle: CSSProperties = {
  font: `italic 900 22px ${SERIF}`,
  whiteSpace: 'nowrap',
  textAlign: 'center',
  opacity: 0,
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 12px ${alpha(PALETTE.dusk, 0.7)}`,
};
const banner: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: '26%',
  transform: 'translate(-50%, -50%)',
  zIndex: 3,
  padding: '8px 12px 10px',
  borderRadius: 18,
  background: alpha(PALETTE.dusk, 0.62),
  textAlign: 'center',
  pointerEvents: 'none',
};
const bannerText: CSSProperties = {
  font: `italic 900 34px ${SERIF}`,
  color: '#fff6ee',
  textShadow: `0 3px 0 #e0455d`,
  whiteSpace: 'nowrap',
};
const bannerHint: CSSProperties = {
  marginTop: 6,
  font: `600 12px ${SANS}`,
  color: COLORS.muted,
  whiteSpace: 'nowrap',
};
const legendRow: CSSProperties = {
  display: 'flex',
  gap: 6,
  justifyContent: 'center',
  marginTop: 6,
};
const legendCard = (bad: boolean): CSSProperties => ({
  width: 66,
  padding: '4px 0 5px',
  borderRadius: 12,
  background: bad ? alpha('#e0283c', 0.3) : alpha('#ffd166', 0.16),
  border: `1px solid ${bad ? alpha('#ff6b6b', 0.7) : alpha('#ffd166', 0.45)}`,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
});
const legendPoints = (points: number): CSSProperties => ({
  font: `italic 900 22px ${SERIF}`,
  lineHeight: 1,
  color: points > 0 ? PALETTE.candle : '#ff8a8a',
});
const legendName: CSSProperties = {
  font: `600 11px ${SANS}`,
  color: '#fff6ee',
};
const miniLegend: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'calc(max(18px, env(safe-area-inset-bottom)) + 104px)',
  transform: 'translateX(-50%)',
  zIndex: 2,
  display: 'flex',
  gap: 8,
  padding: '2px 8px',
  borderRadius: 10,
  background: alpha(PALETTE.dusk, 0.45),
  pointerEvents: 'none',
};
const miniItem: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 1,
  font: `italic 800 12px ${SERIF}`,
};
const flash = (bad: boolean): CSSProperties => ({
  position: 'fixed',
  left: '50%',
  top: '24%',
  transform: 'translate(-50%, -50%)',
  zIndex: 3,
  font: `italic 900 38px ${SERIF}`,
  color: bad ? '#ffd0d0' : '#fff6ee',
  textShadow: `0 3px 0 ${bad ? '#b01e2e' : '#e0a020'}, 0 8px 22px ${alpha(PALETTE.dusk, 0.6)}`,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
  textTransform: 'capitalize',
});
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
const panelName: CSSProperties = {
  font: `600 11px ${SANS}`,
  color: COLORS.muted,
};
const panelScore: CSSProperties = {
  font: `italic 800 22px ${SERIF}`,
  color: PALETTE.pink,
  lineHeight: 1.1,
};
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
  gap: 16,
  padding: '0 16px',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  opacity: ended ? 0 : 1,
  transition: 'opacity 300ms',
});
// El botón no cambia al abrirse la canasta: hay que mirar la canasta, no el botón.
const grabButton = (pair: boolean, armed: boolean): CSSProperties => ({
  flex: 1,
  maxWidth: pair ? 170 : 320,
  height: pair ? 76 : 96,
  borderRadius: 26,
  border: 'none',
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  background: `radial-gradient(circle at 35% 25%, #ffffff55, transparent 60%), #e0455d`,
  boxShadow: `0 4px 0 ${alpha(PALETTE.dusk, 0.35)}, 0 6px 16px ${alpha(PALETTE.dusk, 0.35)}`,
  color: '#fff6ee',
  opacity: armed ? 1 : 0.45,
  touchAction: 'none',
});
const buttonLabel = (pair: boolean): CSSProperties => ({
  font: `italic 900 ${pair ? 22 : 32}px ${SERIF}`,
});
const buttonName: CSSProperties = { font: `600 10px ${SANS}`, marginTop: 1 };
