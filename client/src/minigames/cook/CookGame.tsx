import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  Box3,
  BoxGeometry,
  CanvasTexture,
  ConeGeometry,
  CylinderGeometry,
  EdgesGeometry,
  Group,
  LineBasicMaterial,
  LineSegments,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  NearestFilter,
  PlaneGeometry,
  RepeatWrapping,
  SphereGeometry,
  Vector3,
  type PerspectiveCamera,
} from 'three';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import {
  COOK,
  Kitchen,
  KITCHEN,
  SLOTS,
  STATIONS,
  DISHES,
  cookFinish,
  cookerContent,
  guide,
  itemsOf,
  readSnapshot,
  rolesFor,
  starsFor,
  type ActionResult,
  type Cooker,
  type Dish,
  type Item,
  type Role,
  type Seen,
  type Station,
  type StationState,
} from '@shared/minigames/cook.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import { snapshotObject } from '../snapshot';
import type { MinigameContext } from '../types';
import { DISH_INFO, ItemPool, makeItem } from './items';

// La cocina del carrito, vista desde arriba y de frente: el mostrador del medio la parte en dos. Quien
// prepara, abajo (cerca de la cámara); quien cocina, arriba.
const LOOK_AT = new Vector3(0, 0, -0.35);
const VIEW_DIR = new Vector3(0, 1.35, 0.78).normalize();
const VISIBLE_WIDTH = 4.8;
const HEIGHT = 0.95;
const COUNTER = 0.48;
const REPORT_EVERY_MS = 50;
// Quien no sirve espera un poco al final, por si llega tarde el último plato servido por el otro.
const LATE_SERVE = 1.2;
const CLOUDS = { x: [-16, 16], y: [5, 10], z: [-34, -20], count: 8 } as const;

const KEYS: Record<Seat, { up: string; down: string; left: string; right: string; act: string[] }> = {
  0: { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', act: ['Space', 'KeyE'] },
  1: { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', act: ['Enter', 'ShiftRight'] },
};

const ROLE_INFO: Record<Role, { title: string; hint: string }> = {
  prep: { title: 'Tú preparas', hint: 'Los pasos amarillos son tuyos: sacar, picar y servir. Pasa lo picado por el mostrador.' },
  cook: { title: 'Tú cocinas', hint: 'Los pasos celestes son tuyos: freír o licuar lo que te pasen, y devolver el plato por el mostrador. ¡Que no se queme!' },
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
const other = (seat: Seat): Seat => (seat === 0 ? 1 : 0);
const clamp01 = (k: number) => Math.min(1, Math.max(0, k));
const formatTime = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

type Inputs = [{ x: number; z: number }, { x: number; z: number }];
// Fotos de las cosas (para los tickets y las recetas).
type Previews = Partial<Record<Item, string>>;

export function CookGame({ ctx }: { ctx: MinigameContext }) {
  const roles = useMemo(() => rolesFor(ctx.plays), [ctx.plays]);
  const kitchens = useMemo(() => {
    const pair: [Kitchen | null, Kitchen | null] = [null, null];
    for (const seat of ctx.local) {
      pair[seat] = new Kitchen(ctx.seed, roles[seat], (data) => {
        // Sin servidor (los dos aquí), el evento va directo a la otra cocina.
        const partner = pair[other(seat)];
        if (partner) partner.receive(data);
        else ctx.event(seat, data);
      });
    }
    return pair;
  }, [ctx, roles]);
  const inputs = useRef<Inputs>([
    { x: 0, z: 0 },
    { x: 0, z: 0 },
  ]);
  const results = useRef<{ seat: Seat; result: ActionResult; at: number }[]>([]);
  const [previews, setPreviews] = useState<Previews>({});
  // Lo que tiene el otro en su mitad (lo actualiza la escena), para que la guía no pida de más.
  const theirs = useRef<Item[]>([]);
  if (import.meta.env.DEV) (window as unknown as { __cook: unknown }).__cook = { kitchens, now: ctx.now, inputs, roles, guide, STATIONS, SLOTS, theirs, itemsOf };

  const act = (seat: Seat) => {
    const kitchen = kitchens[seat];
    const now = ctx.now();
    if (!kitchen || now < 0 || now >= COOK.length) return;
    const result = kitchen.act(now);
    if (!result) return;
    results.current.push({ seat, result, at: now });
    const sfx = ctx.sfx;
    if (result === 'grab' || result === 'take') sfx.pop();
    else if (result === 'drop' || result === 'pass') sfx.clink();
    else if (result === 'chop') sfx.thunk();
    else if (result === 'chopped') sfx.ding();
    else if (result === 'cook') sfx.toss();
    else if (result === 'serve') sfx.sparkle();
    else if (result === 'wrong') sfx.fizzle();
    else if (result === 'trash') sfx.toss();
  };
  const actRef = useRef(act);
  actRef.current = act;

  // Teclado: sin servidor, él con WASD y espacio, ella con las flechas y Enter; en red, cualquiera.
  useEffect(() => {
    const held = new Set<string>();
    const mapsFor = (seat: Seat) => (ctx.local.length === 1 ? [KEYS[0], KEYS[1]] : [KEYS[seat]]);
    const update = () => {
      for (const seat of ctx.local) {
        const on = (key: 'up' | 'down' | 'left' | 'right') => mapsFor(seat).some((m) => held.has(m[key]));
        const x = (on('right') ? 1 : 0) - (on('left') ? 1 : 0);
        const z = (on('down') ? 1 : 0) - (on('up') ? 1 : 0);
        if (x || z || keyboardDriven.current[seat]) {
          inputs.current[seat] = { x, z };
          keyboardDriven.current[seat] = x !== 0 || z !== 0;
        }
      }
    };
    const down = (event: KeyboardEvent) => {
      const seat = ctx.local.find((s) => mapsFor(s).some((m) => Object.values(m).flat().includes(event.code)));
      if (seat === undefined) return;
      event.preventDefault();
      if (!event.repeat && mapsFor(seat).some((m) => m.act.includes(event.code))) actRef.current(seat);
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
  }, [ctx]);
  const keyboardDriven = useRef<[boolean, boolean]>([false, false]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 40, near: 0.1, far: 150, position: [0, 8, 8] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <CookScene ctx={ctx} kitchens={kitchens} roles={roles} inputs={inputs} results={results} theirs={theirs} onPreviews={setPreviews} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} kitchens={kitchens} roles={roles} previews={previews} theirs={theirs} />
      <Controls ctx={ctx} kitchens={kitchens} inputs={inputs} onAct={(seat) => actRef.current(seat)} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  kitchens: [Kitchen | null, Kitchen | null];
  roles: [Role, Role];
  inputs: React.RefObject<Inputs>;
  results: React.RefObject<{ seat: Seat; result: ActionResult; at: number }[]>;
  theirs: React.RefObject<Item[]>;
  onPreviews: (previews: Previews) => void;
};

// Lo que hace falta para dibujar a un chibi (propio o del otro).
type Body = { x: number; z: number; yaw: number; speed: number; holding: Item | null; chopAt: number };

type StationView = { station: Station; group: Group; anchor: Group; bar: Group; fill: Mesh; key: string; flame?: Mesh };

function CookScene({ ctx, kitchens, roles, inputs, results, theirs, onPreviews }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(
    () =>
      [el, ella].map((gltf) => {
        const raw = new Box3().setFromObject(gltf.scene);
        const chibi = new Chibi(gltf, HEIGHT / (raw.max.y - raw.min.y));
        chibi.root.userData.scale = chibi.root.scale.x;
        return chibi;
      }) as [Chibi, Chibi],
    [el, ella],
  );
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);
  const pool = useMemo(() => new ItemPool(), []);

  const mats = useMemo(() => {
    // El piso: baldosas en damero.
    const canvas = document.createElement('canvas');
    canvas.width = canvas.height = 2;
    const paint = canvas.getContext('2d')!;
    paint.fillStyle = '#f3e6d4';
    paint.fillRect(0, 0, 2, 2);
    paint.fillStyle = '#e2cdb3';
    paint.fillRect(0, 0, 1, 1);
    paint.fillRect(1, 1, 1, 1);
    const tiles = new CanvasTexture(canvas);
    tiles.magFilter = NearestFilter;
    tiles.wrapS = tiles.wrapT = RepeatWrapping;
    tiles.repeat.set(9, 13);
    tiles.colorSpace = 'srgb';
    return {
      floor: new MeshLambertMaterial({ map: tiles }),
      grass: new MeshLambertMaterial({ color: '#8cc46a' }),
      wall: new MeshLambertMaterial({ color: '#9fe0c9', flatShading: true }),
      wallDark: new MeshLambertMaterial({ color: '#7cc7ad', flatShading: true }),
      counter: new MeshLambertMaterial({ color: '#f7f1e8', flatShading: true }),
      counterSide: new MeshLambertMaterial({ color: '#e7a36b', flatShading: true }),
      wood: new MeshLambertMaterial({ color: '#c9935a', flatShading: true }),
      woodDark: new MeshLambertMaterial({ color: '#9b6a3c', flatShading: true }),
      metal: new MeshLambertMaterial({ color: '#b9bec6', flatShading: true }),
      dark: new MeshLambertMaterial({ color: '#3a3640', flatShading: true }),
      oil: new MeshLambertMaterial({ color: '#f3c24a', flatShading: true }),
      glass: new MeshLambertMaterial({ color: '#dff3ff', transparent: true, opacity: 0.45 }),
      flame: new MeshBasicMaterial({ color: '#ff8a3c' }),
      up: new MeshLambertMaterial({ color: '#ffe8a3', flatShading: true }),
      down: new MeshLambertMaterial({ color: '#bfe6ff', flatShading: true }),
      barBack: new MeshBasicMaterial({ color: '#2d2833', transparent: true, opacity: 0.75, depthTest: false }),
      barFill: new MeshBasicMaterial({ color: '#7ee07e', depthTest: false }),
      barBurn: new MeshBasicMaterial({ color: '#ff5a4a', depthTest: false }),
      awning: [new MeshLambertMaterial({ color: '#ff8fb6', flatShading: true }), new MeshLambertMaterial({ color: '#fff3e0', flatShading: true })],
      highlight: new LineBasicMaterial({ color: PALETTE.candle }),
    };
  }, []);

  // La cocina: piso, paredes bajas del carrito, el mostrador del medio con sus lugares, y el toldo arriba.
  const room = useMemo(() => {
    const group = new Group();
    const w = KITCHEN.halfWidth * 2 + 0.2;
    const d = KITCHEN.back * 2 + 0.7;
    const floor = new Mesh(new PlaneGeometry(w, d), mats.floor);
    floor.rotation.x = -Math.PI / 2;
    group.add(floor);
    const ground = new Mesh(new PlaneGeometry(80, 80), mats.grass);
    ground.rotation.x = -Math.PI / 2;
    ground.position.y = -0.01;
    group.add(ground);
    const wall = (x: number, z: number, sx: number, sy: number, sz: number, material = mats.wall) => {
      const mesh = new Mesh(new BoxGeometry(sx, sy, sz), material);
      mesh.position.set(x, sy / 2, z);
      group.add(mesh);
    };
    wall(-KITCHEN.halfWidth - 0.1, 0, 0.2, 0.6, d);
    wall(KITCHEN.halfWidth + 0.1, 0, 0.2, 0.6, d);
    wall(0, -KITCHEN.back - 0.45, w + 0.4, 1.3, 0.2, mats.wallDark);
    wall(0, KITCHEN.back + 0.4, w + 0.4, 0.25, 0.2);
    // Toldo a rayas sobre la pared del fondo.
    for (let i = 0; i < 10; i++) {
      const stripe = new Mesh(new BoxGeometry(w / 10, 0.05, 0.5), mats.awning[i % 2]);
      stripe.position.set(-w / 2 + (i + 0.5) * (w / 10), 1.35, -KITCHEN.back - 0.2);
      stripe.rotation.x = 0.35;
      group.add(stripe);
    }
    // El mostrador del medio, con los lugares: amarillos (suben) y celestes (bajan), con su flechita.
    const counter = new Mesh(new BoxGeometry(w, COUNTER, 0.6), mats.counterSide);
    counter.position.y = COUNTER / 2;
    group.add(counter);
    const top = new Mesh(new BoxGeometry(w, 0.04, 0.66), mats.counter);
    top.position.y = COUNTER + 0.02;
    group.add(top);
    for (const slot of SLOTS) {
      const mat = new Mesh(new BoxGeometry(0.44, 0.012, 0.44), slot.from === 'prep' ? mats.up : mats.down);
      mat.position.set(slot.x, COUNTER + 0.045, 0);
      const arrow = new Mesh(new ConeGeometry(0.06, 0.12, 3), slot.from === 'prep' ? mats.up : mats.down);
      arrow.rotation.x = slot.from === 'prep' ? -Math.PI / 2 : Math.PI / 2;
      arrow.position.set(slot.x, COUNTER + 0.06, slot.from === 'prep' ? -0.26 : 0.26);
      group.add(mat, arrow);
    }
    return group;
  }, [mats]);

  // Los puestos: mesada con lo suyo encima, un lugar para lo que tenga y una barrita de progreso.
  const stations = useMemo<StationView[]>(
    () =>
      STATIONS.map((station) => {
        const group = new Group();
        group.position.set(station.x, 0, station.z);
        const block = new Mesh(new BoxGeometry(0.62, COUNTER, 0.62), station.kind === 'crate' ? mats.wood : mats.counterSide);
        block.position.y = COUNTER / 2;
        const top = new Mesh(new BoxGeometry(0.66, 0.04, 0.66), station.kind === 'crate' ? mats.woodDark : mats.counter);
        top.position.y = COUNTER + 0.02;
        group.add(block, top);
        const anchor = new Group();
        anchor.position.y = COUNTER + 0.04;
        group.add(anchor);
        const view: StationView = { station, group, anchor, bar: new Group(), fill: new Mesh(), key: '' };
        switch (station.kind) {
          case 'crate':
            // Un montoncito de lo que da.
            for (let i = 0; i < 3; i++) {
              const item = makeItem(station.item!);
              item.position.set((i - 1) * 0.14, 0.01 + (i % 2) * 0.03, (i % 2) * 0.1 - 0.05);
              item.rotation.y = i * 1.3;
              group.add(item);
              item.position.y += COUNTER + 0.04;
            }
            break;
          case 'board': {
            const board = new Mesh(new BoxGeometry(0.46, 0.03, 0.32), mats.wood);
            board.position.y = COUNTER + 0.055;
            const knife = new Mesh(new BoxGeometry(0.2, 0.01, 0.04), mats.metal);
            knife.position.set(0.12, COUNTER + 0.08, 0.13);
            group.add(board, knife);
            anchor.position.y = COUNTER + 0.07;
            break;
          }
          case 'trash': {
            const bin = new Mesh(new CylinderGeometry(0.22, 0.18, 0.5, 10), mats.metal);
            bin.position.y = COUNTER + 0.02;
            group.remove(block, top);
            group.add(bin);
            break;
          }
          case 'window': {
            const frame = new Mesh(new BoxGeometry(0.1, 1.1, 0.7), mats.wallDark);
            frame.position.set(-0.3, 0.55 + COUNTER, 0);
            const bell = new Mesh(new SphereGeometry(0.07, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), mats.metal);
            bell.position.set(0.18, COUNTER + 0.04, 0.2);
            group.add(frame, bell);
            break;
          }
          case 'fryer': {
            const pan = new Mesh(new CylinderGeometry(0.22, 0.18, 0.08, 14), mats.dark);
            pan.position.y = COUNTER + 0.08;
            const oil = new Mesh(new CylinderGeometry(0.19, 0.19, 0.01, 14), mats.oil);
            oil.position.y = COUNTER + 0.115;
            const flame = new Mesh(new ConeGeometry(0.16, 0.12, 8), mats.flame);
            flame.position.y = COUNTER + 0.02;
            flame.rotation.x = Math.PI;
            group.add(pan, oil, flame);
            view.flame = flame;
            anchor.position.y = COUNTER + 0.1;
            break;
          }
          case 'blender': {
            const base = new Mesh(new BoxGeometry(0.22, 0.12, 0.22), mats.dark);
            base.position.y = COUNTER + 0.1;
            const jar = new Mesh(new CylinderGeometry(0.12, 0.09, 0.32, 10), mats.glass);
            jar.position.y = COUNTER + 0.32;
            group.add(base, jar);
            anchor.position.y = COUNTER + 0.18;
            break;
          }
        }
        // Barrita de progreso (picar, cocinar), siempre de frente a la cámara.
        const back = new Mesh(new PlaneGeometry(0.5, 0.08), mats.barBack);
        const fill = new Mesh(new PlaneGeometry(0.46, 0.05), mats.barFill);
        fill.geometry.translate(0.23, 0, 0);
        fill.position.set(-0.23, 0, 0.001);
        back.renderOrder = fill.renderOrder = 10;
        view.bar.add(back, fill);
        view.bar.position.set(station.x, COUNTER + 0.75, station.z + 0.1);
        view.bar.visible = false;
        view.fill = fill;
        return view;
      }),
    [mats],
  );
  const slotAnchors = useMemo(
    () =>
      SLOTS.map((slot) => {
        const anchor = new Group();
        anchor.position.set(slot.x, COUNTER + 0.05, 0);
        anchor.userData.key = '';
        return anchor;
      }),
    [],
  );
  // Lo que lleva cada uno en las manos.
  const carried = useMemo(
    () =>
      [0, 1].map(() => {
        const group = new Group();
        group.userData.key = '';
        return group;
      }),
    [],
  );
  // Fotos para los tickets y las recetas (después de montar, con el renderer listo).
  const gl = useThree((s) => s.gl);
  useEffect(() => {
    const shots: Previews = {};
    for (const item of ['platano', 'mamey', 'tostones', 'batido'] as const) {
      shots[item] = snapshotObject(gl, makeItem(item), { size: 96, from: new Vector3(0, 0.42, 0.42), at: new Vector3(0, 0.06, 0), fov: 30 });
    }
    onPreviews(shots);
  }, [gl, onPreviews]);
  // La flechita que salta sobre adonde hay que ir ahora (la guía).
  const arrow = useMemo(() => {
    const mesh = new Mesh(new ConeGeometry(0.16, 0.34, 4), new MeshBasicMaterial({ color: PALETTE.candle }));
    mesh.rotation.x = Math.PI;
    mesh.visible = false;
    return mesh;
  }, []);
  // El recuadro sobre lo que tiene enfrente el propio (lo que va a usar el botón).
  const highlight = useMemo(() => new LineSegments(new EdgesGeometry(new BoxGeometry(0.7, 0.06, 0.7)), mats.highlight), [mats]);

  const lastData = useRef<(number[] | null)[]>([null, null]);
  const seenOther = useRef<Seen | null>(null);
  const shown = useRef<[Body | null, Body | null]>([null, null]);
  const walk = useRef([0, 0]);
  const eventCursor = useRef(0);
  const finished = useRef<[boolean, boolean]>([false, false]);
  const lastReport = useRef(0);
  const frames = useRef(0);
  const cue = useRef({ orders: 0, expired: 0, served: 0, ready: new Set<number>(), burnt: new Set<number>() });
  const bodyTemp = new Vector3();

  // Muestra algo encima de un lugar (reusando los modelos): varios apilados si hace falta.
  const show = (anchor: Group, items: Item[], key: string) => {
    if (anchor.userData.key === key) return;
    anchor.userData.key = key;
    for (const child of [...anchor.children]) pool.give(child as Group);
    items.forEach((item, i) => {
      const model = pool.take(item);
      model.position.set(0, i * 0.05, 0);
      model.rotation.set(0, i * 0.8, 0);
      anchor.add(model);
    });
  };

  useFrame((_, rawDt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const dt = Math.min(rawDt, 0.05);
    const now = ctx.now();
    const playing = now >= 0 && now < COOK.length;
    const wall = performance.now();
    const main = kitchens[ctx.local[0]]!;

    // Los eventos del otro (y, si se volvió a una partida empezada, también los propios de antes).
    const events = ctx.remote.events;
    while (eventCursor.current < events.length) {
      const event = events[eventCursor.current++];
      if (ctx.local.length === 1) main.receive(event.data);
    }

    // Lo propio: caminar y mandar cómo está todo.
    for (const seat of ctx.local) {
      const kitchen = kitchens[seat]!;
      const input = inputs.current[seat];
      if (playing) kitchen.move(input.x, input.z, dt);
      else kitchen.move(0, 0, dt);
    }
    if (wall - lastReport.current > REPORT_EVERY_MS && now >= 0) {
      lastReport.current = wall;
      for (const seat of ctx.local) ctx.report(seat, kitchens[seat]!.snapshot(now));
    }

    // El otro: su última muestra, estirada un poco con su velocidad y suavizada.
    const remote = ctx.local.length === 1 ? other(ctx.local[0]) : null;
    if (remote !== null) {
      const data = ctx.remote.data[remote];
      if (data && data !== lastData.current[remote]) {
        lastData.current[remote] = data;
        seenOther.current = readSnapshot(roles[remote], data);
      }
    }

    // Terminar: al llegar al tope (quien no sirve, un poco después, por si llega tarde el último plato).
    for (const seat of ctx.local) {
      const kitchen = kitchens[seat]!;
      const extra = kitchen.role === 'prep' ? 0 : LATE_SERVE;
      if (!finished.current[seat] && now >= COOK.length + extra) {
        finished.current[seat] = true;
        ctx.finish(seat, cookFinish(kitchen.score(COOK.length)));
      }
    }

    // Sonidos del restaurante: llega un pedido, se sirve, se vence.
    const c = cue.current;
    const arrived = main.orders.filter((o) => o.at <= now).length;
    if (arrived > c.orders) {
      if (now >= 0) ctx.sfx.ding();
      c.orders = arrived;
    }
    // Lo servido aquí ya sonó al tocar; lo que sirvió el otro, suena al enterarse.
    for (const r of results.current) if (r.result === 'serve') c.served++;
    results.current.length = 0;
    if (main.served.size > c.served) {
      ctx.sfx.sparkle();
      c.served = main.served.size;
    }
    const expired = main.orders.filter((o) => now >= o.deadline && !main.served.has(o.id)).length;
    if (expired > c.expired) {
      ctx.sfx.fizzle();
      c.expired = expired;
    }

    // Los chibis.
    const outcome = ctx.outcome();
    const stars = outcome?.complete ? starsFor(Math.max(outcome.finishes[0]?.score ?? 0, outcome.finishes[1]?.score ?? 0)) : null;
    for (const seat of [0, 1] as const) {
      const chibi = chibis[seat];
      const kitchen = kitchens[seat];
      let body: Body | null = null;
      if (kitchen) {
        const me = kitchen.me;
        body = { x: me.x, z: me.z, yaw: me.yaw, speed: Math.hypot(me.vx, me.vz), holding: me.holding, chopAt: me.chopAt };
      } else if (seenOther.current) {
        const seen = seenOther.current;
        const ahead = Math.min(0.25, Math.max(0, now - seen.t));
        const target = { x: seen.x + seen.vx * ahead, z: seen.z + seen.vz * ahead };
        const previous = shown.current[seat];
        const k = previous ? 1 - Math.exp(-14 * dt) : 1;
        body = {
          x: previous ? previous.x + (target.x - previous.x) * k : target.x,
          z: previous ? previous.z + (target.z - previous.z) * k : target.z,
          yaw: seen.yaw,
          speed: Math.hypot(seen.vx, seen.vz),
          holding: seen.holding,
          chopAt: seen.chopAt,
        };
        chibi.setGhost(ctx.remote.stale(seat) && !outcome ? 1 : 0);
      } else {
        const start = roles[seat] === 'prep' ? { x: 0, z: 1.4, yaw: Math.PI } : { x: 0, z: -1.5, yaw: 0 };
        body = { ...start, speed: 0, holding: null, chopAt: -1e9 };
      }
      shown.current[seat] = body;
      walk.current[seat] += body.speed * dt * 5;
      chibi.reset();
      const scale = chibi.root.userData.scale as number;
      chibi.root.scale.setScalar(scale);
      let hop = 0;
      if (stars !== null) {
        if (stars > 0) hop = chibi.celebrate(wall);
        else chibi.sulk(wall);
      } else {
        const chopping = now - body.chopAt < 0.18;
        poseWalking(chibi, walk.current[seat], Math.min(1, body.speed / COOK.speed), wall, body.holding !== null, chopping ? (now - body.chopAt) / 0.18 : -1);
      }
      chibi.root.position.set(body.x, hop, body.z);
      chibi.root.rotation.y = stars !== null ? (roles[seat] === 'prep' ? 0 : 0) : body.yaw;

      // Lo que lleva, delante de las manos.
      const hands = carried[seat];
      const key = body.holding ?? '';
      if (hands.userData.key !== key) {
        hands.userData.key = key;
        for (const child of [...hands.children]) pool.give(child as Group);
        if (body.holding) hands.add(pool.take(body.holding));
      }
      bodyTemp.set(Math.sin(body.yaw) * 0.26, HEIGHT * 0.45 + hop, Math.cos(body.yaw) * 0.26);
      hands.position.set(body.x + bodyTemp.x, bodyTemp.y, body.z + bodyTemp.z);
      hands.visible = stars === null;
    }

    // Los puestos: lo que tienen encima, la barrita y el fuego. Cada mitad se ve con lo de su dueño.
    for (const view of stations) {
      const { station } = view;
      const owner = kitchens.find((k) => k?.role === station.side) ?? null;
      const state: StationState | undefined = owner ? owner.states.get(station.id) : seenOther.current?.states.get(station.id);
      view.bar.visible = false;
      if (view.flame) view.flame.visible = false;
      if (!state) continue;
      view.bar.quaternion.copy(camera.quaternion);
      if (station.kind === 'board') {
        show(view.anchor, state.item ? [state.item] : [], `${state.item}`);
        if (state.item && state.progress > 0 && state.progress < COOK.chops) {
          view.bar.visible = true;
          view.fill.scale.x = state.progress / COOK.chops;
          view.fill.material = mats.barFill;
        }
        continue;
      }
      if (station.kind === 'counter') {
        show(view.anchor, state.item ? [state.item] : [], `${state.item}`);
        continue;
      }
      if (station.kind === 'trash' || station.kind === 'window' || station.kind === 'crate') continue;
      const cooker = station.kind as Cooker;
      const content = cookerContent(cooker, state, now);
      const items: Item[] = content.ready ? [content.item!] : state.parts;
      show(view.anchor, items, items.join('+'));
      if (state.startedAt !== null) {
        view.bar.visible = true;
        if (!content.ready) {
          view.fill.scale.x = Math.max(0.02, content.progress);
          view.fill.material = mats.barFill;
        } else if (!content.burnt && cooker === 'fryer') {
          // Listo: la barra se llena de rojo hasta que se quema (y parpadea al final).
          const burn = clamp01((now - state.startedAt - COOK.cookTime[cooker]) / COOK.burnAfter);
          view.fill.scale.x = Math.max(0.02, burn);
          view.fill.material = mats.barBurn;
          view.bar.visible = burn < 0.6 || Math.floor(wall / 120) % 2 === 0;
        } else view.bar.visible = false;
        if (view.flame) {
          view.flame.visible = !content.burnt;
          view.flame.scale.set(1 + Math.sin(wall / 50) * 0.1, 1 + Math.sin(wall / 37) * 0.25, 1);
        }
        // Sonido al estar listo y al quemarse (solo en el teléfono de quien cocina).
        if (owner && content.ready && !c.ready.has(state.startedAt)) {
          c.ready.add(state.startedAt);
          ctx.sfx.ding();
        }
        if (owner && content.burnt && !c.burnt.has(state.startedAt)) {
          c.burnt.add(state.startedAt);
          ctx.sfx.fizzle();
        }
      }
    }

    // El mostrador.
    main.slots.forEach((slot, i) => show(slotAnchors[i], slot.item ? [slot.item] : [], `${slot.item}:${slot.id}`));

    // Adónde ir ahora, según la guía.
    theirs.current = itemsOf(seenOther.current, now);
    const next = ctx.local.length === 1 && playing ? guide(main, now, theirs.current) : null;
    const spot = next?.station !== undefined ? STATIONS[next.station] : next?.slot !== undefined ? { x: SLOTS[next.slot].x, z: 0 } : null;
    arrow.visible = !!spot;
    if (spot) {
      arrow.position.set(spot.x, COUNTER + 0.75 + Math.abs(Math.sin(wall / 220)) * 0.16, spot.z);
      arrow.rotation.y = wall / 400;
    }

    // Lo que tiene enfrente el propio.
    const target = ctx.local.length === 1 && playing ? main.target() : null;
    const usable = target && main.action(now);
    highlight.visible = !!usable;
    if (target && usable) {
      if (target.station) highlight.position.set(target.station.x, COUNTER + 0.06, target.station.z);
      else highlight.position.set(target.slot!.x, COUNTER + 0.08, 0);
    }

    // La cámara, fija: toda la cocina a la vista.
    const aspect = size.width / Math.max(1, size.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(7, VISIBLE_WIDTH / 2 / (halfHeight * aspect));
    camera.position.copy(LOOK_AT).addScaledVector(VIEW_DIR, distance);
    camera.lookAt(LOOK_AT);
  });

  return (
    <>
      <DaySky clouds={CLOUDS} />
      <ambientLight intensity={1.6} color="#fff2f2" />
      <directionalLight position={[3, 8, 5]} intensity={2.4} color="#fff1d6" />
      <primitive object={room} />
      {stations.map((view) => (
        <group key={view.station.id}>
          <primitive object={view.group} />
          <primitive object={view.bar} />
        </group>
      ))}
      {slotAnchors.map((anchor, i) => (
        <primitive key={`slot${i}`} object={anchor} />
      ))}
      {carried.map((group, i) => (
        <primitive key={`carry${i}`} object={group} />
      ))}
      <primitive object={highlight} />
      <primitive object={arrow} />
      {([0, 1] as const).map((seat) => (
        <primitive key={seat} object={chibis[seat].root}>
          <Html center position={[0, (HEIGHT / (chibis[seat].root.userData.scale as number)) * 1.2, 0]} style={nameTag} zIndexRange={[2, 0]}>
            {name(seat)}
          </Html>
        </primitive>
      ))}
    </>
  );
}

// Caminar (brazos adelante si lleva algo) y picar (el brazo derecho sube y baja con cada golpe).
function poseWalking(chibi: Chibi, phase: number, amount: number, now: number, carrying: boolean, chop: number) {
  const swing = Math.sin(phase) * 35 * amount;
  const breathe = Math.sin(now / 500) * 1.5 * (1 - amount);
  if (carrying) {
    chibi.arm('Left', 30, -70, 20);
    chibi.arm('Right', 30, -70, 20);
  } else if (chop >= 0) {
    chibi.arm('Left', 50, -45, 30);
    chibi.arm('Right', 10 + 60 * Math.sin(chop * Math.PI), -60, 40);
  } else {
    chibi.arm('Left', 72, swing, 12);
    chibi.arm('Right', 72, -swing, 12);
  }
  chibi.turn('LeftUpperLeg', -swing);
  chibi.turn('RightUpperLeg', swing);
  chibi.turn('LeftLowerLeg', Math.max(0, -Math.sin(phase + 0.9)) * 40 * amount);
  chibi.turn('RightLowerLeg', Math.max(0, Math.sin(phase + 0.9)) * 40 * amount);
  chibi.turn('Spine', 5 * amount + breathe);
}

// Arriba: el reloj y los puntos; debajo, los pedidos, cada uno con sus pasos. Abajo, qué hacer ahora. Durante
// la cuenta, qué papel le toca a cada uno y las dos recetas (que se pueden volver a abrir con «Recetas»).
type HudProps = { ctx: MinigameContext; kitchens: [Kitchen | null, Kitchen | null]; roles: [Role, Role]; previews: Previews; theirs: React.RefObject<Item[]> };

function Hud({ ctx, kitchens, roles, previews, theirs }: HudProps) {
  const [, setTick] = useState(0);
  const [book, setBook] = useState(false);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 200);
    return () => window.clearInterval(timer);
  }, []);
  const kitchen = kitchens[ctx.local[0]]!;
  const now = ctx.now();
  if (ctx.outcome()) return null;
  const open = kitchen.openOrders(Math.max(0, now)).slice(0, 4);
  const score = kitchen.score(Math.min(now, COOK.length));
  const mine = roles[ctx.local[0]];
  const step = now >= 0 && now < COOK.length ? guide(kitchen, now, theirs.current) : null;
  return (
    <>
      <div style={hudBand} />
      <div style={topBar}>
        <div style={chip}>{formatTime(Math.max(0, COOK.length - Math.max(0, now)))}</div>
        <button style={bookButton} onClick={() => setBook(!book)}>
          📖 Recetas
        </button>
        <div style={chip}>{`${score} · ${'★'.repeat(starsFor(score))}${'☆'.repeat(3 - starsFor(score))}`}</div>
      </div>
      <div style={orderRow}>
        {open.length === 0 && now >= 0 && <div style={noOrders}>Sin pedidos por ahora</div>}
        {open.map((order) => {
          const left = clamp01((order.deadline - now) / COOK.patience);
          const color = left > 0.5 ? '#7ee07e' : left > 0.25 ? '#ffd166' : '#ff5a4a';
          const info = DISH_INFO[order.dish];
          return (
            <div key={order.id} style={ticket}>
              <div style={ticketHead}>
                {previews[order.dish] && <img src={previews[order.dish]} alt="" style={ticketImage} />}
                <div style={ticketName}>{info.name}</div>
              </div>
              <Steps dish={order.dish} previews={previews} size={15} />
              <div style={ticketTrack}>
                <div style={{ ...ticketFill, width: `${left * 100}%`, background: color }} />
              </div>
            </div>
          );
        })}
      </div>
      {step && <div style={hint}>{`👉 ${step.text}`}</div>}
      {(now < 0 || book) && ctx.local.length === 1 && (
        <div style={roleCard} onClick={() => setBook(false)}>
          <div style={roleTitle}>{ROLE_INFO[mine].title}</div>
          <div style={roleHint}>{ROLE_INFO[mine].hint}</div>
          {DISHES.map((dish) => (
            <div key={dish} style={recipeRow}>
              <div style={recipeName}>{DISH_INFO[dish].name}</div>
              <Steps dish={dish} previews={previews} size={26} labels />
            </div>
          ))}
          <div style={roleHint}>{`${name(other(ctx.local[0]))} ${mine === 'prep' ? 'cocina' : 'prepara'}. En la próxima partida se cambian.`}</div>
          {book && <div style={closeHint}>Toca para cerrar</div>}
        </div>
      )}
    </>
  );
}

// Los pasos de una receta: ingrediente → picar → cocinar → plato. Quien hace cada uno, por su color.
function Steps({ dish, previews, size, labels = false }: { dish: Dish; previews: Previews; size: number; labels?: boolean }) {
  const info = DISH_INFO[dish];
  const steps: { image?: string; icon?: string; label: string; role: Role }[] = [
    { image: previews[info.raw], label: 'Sacar', role: 'prep' },
    { icon: '🔪', label: 'Picar', role: 'prep' },
    { icon: info.cookIcon, label: info.cook, role: 'cook' },
    { image: previews[dish], label: 'Servir', role: 'prep' },
  ];
  return (
    <div style={stepsRow}>
      {steps.map((step, i) => (
        <div key={i} style={stepItem}>
          {i > 0 && <span style={{ ...stepArrow, fontSize: size * 0.55 }}>›</span>}
          <div style={stepBox(step.role, size)}>
            {step.image ? <img src={step.image} alt="" style={{ width: size, height: size }} /> : <span style={{ fontSize: size * 0.72 }}>{step.icon}</span>}
            {labels && <span style={stepLabel}>{step.label}</span>}
          </div>
        </div>
      ))}
    </div>
  );
}

const JOYSTICK_RADIUS = 40;

function Controls({ ctx, kitchens, inputs, onAct }: { ctx: MinigameContext; kitchens: [Kitchen | null, Kitchen | null]; inputs: React.RefObject<Inputs>; onAct: (seat: Seat) => void }) {
  const seat = ctx.local[0];
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLDivElement>(null);
  const pointer = useRef<number | null>(null);
  const [pressed, setPressed] = useState(false);
  // La etiqueta del botón cambia con lo que hay enfrente (cada cuadro, sin volver a dibujar React).
  useEffect(() => {
    let frame = 0;
    const loop = () => {
      const action = ctx.now() >= 0 ? kitchens[seat]!.action(ctx.now()) : null;
      if (button.current) {
        button.current.textContent = action?.label ?? '·';
        button.current.style.opacity = action ? '1' : '0.5';
      }
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [ctx, kitchens, seat]);
  const track = (x: number, y: number) => {
    const rect = base.current!.getBoundingClientRect();
    const dx = x - (rect.left + rect.width / 2);
    const dy = y - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    const clamp = length > JOYSTICK_RADIUS ? JOYSTICK_RADIUS / length : 1;
    knob.current!.style.transform = `translate(${dx * clamp}px, ${dy * clamp}px)`;
    inputs.current[seat] = { x: (dx * clamp) / JOYSTICK_RADIUS, z: (dy * clamp) / JOYSTICK_RADIUS };
  };
  const release = (id: number) => {
    if (id !== pointer.current) return;
    pointer.current = null;
    knob.current!.style.transform = '';
    inputs.current[seat] = { x: 0, z: 0 };
  };
  if (ctx.outcome()) return null;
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
        ref={button}
        style={actButton(pressed)}
        onPointerDown={(e) => {
          e.preventDefault();
          e.currentTarget.setPointerCapture(e.pointerId);
          setPressed(true);
          onAct(seat);
        }}
        onPointerUp={() => setPressed(false)}
        onPointerCancel={() => setPressed(false)}
      />
    </>
  );
}

const nameTag: CSSProperties = {
  font: `600 11px ${SANS}`,
  color: COLORS.overlayText,
  background: COLORS.overlay,
  padding: '2px 7px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

const hudBand: CSSProperties = {
  position: 'fixed',
  top: 0,
  left: 0,
  right: 0,
  height: 'max(150px, calc(env(safe-area-inset-top) + 138px))',
  zIndex: 2,
  background: `linear-gradient(${alpha(PALETTE.dusk, 0.55)}, ${alpha(PALETTE.dusk, 0.35)} 80%, ${alpha(PALETTE.dusk, 0)})`,
  pointerEvents: 'none',
};
const topBar: CSSProperties = {
  position: 'fixed',
  top: 'max(52px, calc(env(safe-area-inset-top) + 40px))',
  left: 10,
  right: 10,
  zIndex: 3,
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
};
const chip: CSSProperties = { padding: '3px 10px', borderRadius: 12, background: alpha(PALETTE.dusk, 0.8), font: `700 14px ${SANS}`, color: '#fff3c4', pointerEvents: 'none' };
const bookButton: CSSProperties = { padding: '3px 10px', borderRadius: 12, border: `1px solid ${alpha('#fff', 0.35)}`, background: alpha(PALETTE.dusk, 0.8), font: `600 12px ${SANS}`, color: COLORS.text };
const orderRow: CSSProperties = {
  position: 'fixed',
  top: 'max(82px, calc(env(safe-area-inset-top) + 70px))',
  left: 6,
  right: 6,
  zIndex: 3,
  display: 'flex',
  justifyContent: 'center',
  gap: 5,
  pointerEvents: 'none',
};
const noOrders: CSSProperties = { marginTop: 18, font: `italic 13px ${SANS}`, color: COLORS.text };
const ticket: CSSProperties = { width: 86, padding: '4px 4px 5px', borderRadius: 10, background: '#fffaf0', boxShadow: `0 2px 6px ${alpha('#000', 0.25)}` };
const ticketHead: CSSProperties = { display: 'flex', alignItems: 'center', gap: 2 };
const ticketImage: CSSProperties = { width: 26, height: 26 };
const ticketName: CSSProperties = { font: `800 11px ${SANS}`, color: PALETTE.dusk, whiteSpace: 'nowrap' };
const ticketTrack: CSSProperties = { marginTop: 3, height: 5, borderRadius: 3, background: '#e6dccb', overflow: 'hidden' };
const ticketFill: CSSProperties = { height: '100%' };
const stepsRow: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center' };
const stepItem: CSSProperties = { display: 'flex', alignItems: 'center' };
const stepArrow: CSSProperties = { color: '#b9a88f', margin: '0 1px', fontWeight: 700 };
const STEP_COLOR: Record<Role, string> = { prep: '#ffe8a3', cook: '#bfe6ff' };
const stepBox = (role: Role, size: number): CSSProperties => ({
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  minWidth: size + 2,
  padding: size > 20 ? '2px 4px' : 0,
  borderRadius: 6,
  background: STEP_COLOR[role],
});
const stepLabel: CSSProperties = { font: `700 10px ${SANS}`, color: PALETTE.dusk };
const recipeRow: CSSProperties = { marginTop: 10, display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 6 };
const recipeName: CSSProperties = { font: `800 13px ${SANS}`, color: '#fff3c4', minWidth: 64, textAlign: 'left' };
const closeHint: CSSProperties = { marginTop: 8, font: `11px ${SANS}`, color: COLORS.muted };
const hint: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: 'max(154px, calc(env(safe-area-inset-top) + 142px))',
  transform: 'translateX(-50%)',
  zIndex: 3,
  maxWidth: '92vw',
  padding: '6px 14px',
  borderRadius: 16,
  background: alpha(PALETTE.dusk, 0.85),
  font: `700 14px ${SANS}`,
  color: '#fff3c4',
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};
const roleCard: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: '52%',
  transform: 'translate(-50%, -50%)',
  zIndex: 4,
  width: 'min(90vw, 330px)',
  padding: '12px 14px',
  borderRadius: 16,
  background: alpha(PALETTE.dusk, 0.92),
  textAlign: 'center',
};
const roleTitle: CSSProperties = { font: `italic 800 28px ${SERIF}`, color: '#fff3c4' };
const roleHint: CSSProperties = { marginTop: 6, font: `13px ${SANS}`, color: COLORS.text };

const noTouch: CSSProperties = {
  position: 'fixed',
  bottom: 'max(12px, env(safe-area-inset-bottom))',
  zIndex: 2,
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};
const joystickBase: CSSProperties = {
  ...noTouch,
  left: 12,
  width: JOYSTICK_RADIUS * 2 + 26,
  height: JOYSTICK_RADIUS * 2 + 26,
  borderRadius: '50%',
  background: COLORS.overlay,
  border: `1px solid ${COLORS.overlayLine}`,
  display: 'grid',
  placeItems: 'center',
};
const joystickKnob: CSSProperties = { width: 50, height: 50, borderRadius: '50%', background: alpha(PALETTE.pink, 0.85), pointerEvents: 'none' };
const actButton = (pressed: boolean): CSSProperties => ({
  ...noTouch,
  right: 12,
  width: 100,
  height: 100,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  background: pressed ? alpha(PALETTE.candle, 0.95) : alpha(PALETTE.candle, 0.75),
  border: `2px solid ${alpha('#fff', 0.5)}`,
  color: PALETTE.dusk,
  font: `800 17px ${SANS}`,
  transform: pressed ? 'scale(0.94)' : undefined,
});
