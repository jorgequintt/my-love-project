import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { BoxGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, type PerspectiveCamera } from 'three';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { RUN, Runner, hurdlesFor, runFinish, runProgress } from '@shared/minigames/run.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import type { MinigameContext } from '../types';

// MVP: la escena es sencilla a propósito, para calibrar primero el ritmo de la carrera (ver RUN en shared).
// Corren solos, cada vez más rápido: lo único que se hace es saltar.
// La pista va hacia -Z (la distancia recorrida es -z); cada uno en su carril.
const LANE_X: readonly [number, number] = [-0.7, 0.7];
const CHIBI_SCALE = 0.72;
const HURDLE_HEIGHT = 0.42;
const JUMP_HEIGHT = 0.55;
// Cuánto gira la zancada por metro recorrido.
const STRIDE = 2.4;
const REPORT_EVERY_MS = 100;
const CLOUDS = { x: [-20, 20], y: [6, 12], z: [-120, -30], count: 12 } as const;

const KEYS: Record<Seat, string[]> = {
  0: ['Space', 'KeyW'],
  1: ['ArrowUp', 'Enter'],
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];

// Lo que se sabe de cada uno: lo propio al instante; lo del otro, por red (suavizado).
type View = { x: number; v: number; jumpAt: number; tripAt: number; perfectAt: number; finishedAt: number | null; cleared: number };

export function RunGame({ ctx }: { ctx: MinigameContext }) {
  const hurdles = useMemo(() => hurdlesFor(ctx.seed), [ctx.seed]);
  const runners = useMemo(() => {
    const pair = [new Runner(hurdles), new Runner(hurdles)] as const;
    // Si se entra a una partida ya empezada (recargó), se sigue desde lo último que se había mandado.
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!, ctx.now());
    return pair;
  }, [hurdles, ctx]);
  const views = useRef<[View, View]>([
    { x: 0, v: 0, jumpAt: -1, tripAt: -1, perfectAt: -1, finishedAt: null, cleared: 0 },
    { x: 0, v: 0, jumpAt: -1, tripAt: -1, perfectAt: -1, finishedAt: null, cleared: 0 },
  ]);
  const reported = useRef<[boolean, boolean]>([false, false]);
  // Solo en desarrollo: las vallas a mano, para probar el juego con un script desde la consola.
  if (import.meta.env.DEV) (window as unknown as { __run: unknown }).__run = { hurdles, runners, now: ctx.now };

  const finish = (seat: Seat) => {
    if (reported.current[seat]) return;
    reported.current[seat] = true;
    ctx.finish(seat, runFinish(runners[seat]));
  };
  const jump = (seat: Seat) => {
    if (!ctx.local.includes(seat)) return;
    if (runners[seat].jump(ctx.now())) ctx.sfx.toss();
  };
  const handlers = useRef({ jump, finish });
  handlers.current = { jump, finish };

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      for (const seat of ctx.local) {
        const keys = ctx.local.length === 1 ? [...KEYS[0], ...KEYS[1]] : KEYS[seat];
        if (!keys.includes(event.code)) continue;
        event.preventDefault();
        handlers.current.jump(seat);
        return;
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [ctx]);

  // Tope de tiempo o el otro llegó: se termina con lo que haya.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = ctx.now();
      for (const seat of ctx.local) {
        const runner = runners[seat];
        runner.advance(t);
        if (runner.done) handlers.current.finish(seat);
        else if (t >= ctx.limitSeconds || ctx.stopped()) {
          runner.end(t);
          handlers.current.finish(seat);
        }
      }
    }, 50);
    return () => window.clearInterval(timer);
  }, [ctx, runners]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 50, near: 0.1, far: 200, position: [2, 3, 5] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <RunScene ctx={ctx} hurdles={hurdles} runners={runners} views={views} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} hurdles={hurdles} views={views} onJump={(seat) => handlers.current.jump(seat)} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  hurdles: number[];
  runners: readonly [Runner, Runner];
  views: React.RefObject<[View, View]>;
};

function RunScene({ ctx, hurdles, runners, views }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;

  const mats = useMemo(
    () => ({
      grass: new MeshLambertMaterial({ color: '#7fa86a', flatShading: true }),
      track: new MeshLambertMaterial({ color: '#c96f4f', flatShading: true }),
      line: new MeshBasicMaterial({ color: '#f6efe6' }),
      post: new MeshLambertMaterial({ color: '#e9e3dc', flatShading: true }),
      bar: new MeshLambertMaterial({ color: '#ffffff', flatShading: true }),
      stripe: new MeshLambertMaterial({ color: '#e0455d', flatShading: true }),
      dark: new MeshBasicMaterial({ color: '#2a2233' }),
      banner: new MeshLambertMaterial({ color: '#ff8fb6', flatShading: true }),
      star: new MeshBasicMaterial({ color: '#ffe27a' }),
    }),
    [],
  );

  // Una valla por carril y por posición; se caen si alguien las toca.
  const hurdleMeshes = useMemo(
    () =>
      ([0, 1] as const).map((seat) =>
        hurdles.map((at) => {
          const group = new Group();
          const pivot = new Group();
          for (const side of [-1, 1]) {
            const post = new Mesh(new BoxGeometry(0.05, HURDLE_HEIGHT, 0.05), mats.post);
            post.position.set(side * 0.38, HURDLE_HEIGHT / 2, 0);
            pivot.add(post);
          }
          const bar = new Mesh(new BoxGeometry(0.82, 0.09, 0.04), mats.bar);
          bar.position.y = HURDLE_HEIGHT - 0.03;
          pivot.add(bar);
          for (const x of [-0.24, 0, 0.24]) {
            const stripe = new Mesh(new BoxGeometry(0.1, 0.092, 0.042), mats.stripe);
            stripe.position.set(x, HURDLE_HEIGHT - 0.03, 0);
            pivot.add(stripe);
          }
          group.add(pivot);
          group.position.set(LANE_X[seat], 0, -at);
          return { group, pivot, knockedAt: -1 };
        }),
      ),
    [hurdles, mats],
  );

  const dizzy = useMemo(
    () =>
      chibis.map(() => {
        const group = new Group();
        const geo = new OctahedronGeometry(0.05, 0);
        for (let i = 0; i < 3; i++) group.add(new Mesh(geo, mats.star));
        group.visible = false;
        return group;
      }),
    [chibis, mats],
  );
  const popups = useRef<(HTMLDivElement | null)[]>([null, null]);
  const frames = useRef(0);
  const lastReport = useRef(0);
  const shown = useRef<[number, number]>([0, 0]);
  const cameraZ = useRef(4);
  const lastTrip = useRef<[number, number]>([-1, -1]);
  const lastPerfect = useRef<[number, number]>([-1, -1]);
  const lastStep = useRef<[number, number]>([0, 0]);

  useEffect(() => {
    chibis.forEach((chibi, seat) => {
      chibi.root.position.set(LANE_X[seat], 0, 0);
      chibi.root.rotation.y = Math.PI;
      dizzy[seat].position.set(0, 1.05 * (chibi.height / CHIBI_SCALE), 0);
      chibi.root.add(dizzy[seat]);
    });
  }, [chibis, dizzy]);

  const popup = (seat: Seat, text: string, color: string) => {
    const node = popups.current[seat];
    if (!node) return;
    node.textContent = text;
    node.style.color = color;
    node.animate(
      [
        { opacity: 0, transform: 'translateY(8px) scale(0.6)' },
        { opacity: 1, transform: 'translateY(-4px) scale(1.15)', offset: 0.2 },
        { opacity: 0, transform: 'translateY(-18px) scale(1)' },
      ],
      { duration: 800, easing: 'ease-out' },
    );
  };

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const t = ctx.now();
    const over = ctx.outcome() !== null || ctx.stopped();

    for (const seat of [0, 1] as const) {
      if (ctx.local.includes(seat)) {
        const runner = runners[seat];
        if (!over) runner.advance(t);
        views.current[seat] = {
          x: runner.x,
          v: runner.v,
          jumpAt: runner.jumpAt,
          tripAt: runner.tripAt,
          perfectAt: runner.perfectAt,
          finishedAt: runner.finishedAt,
          cleared: runner.outcomes.length,
        };
      } else {
        const data = ctx.remote.data[seat];
        if (data) {
          const [x, v, jumpAt, tripAt, finishedAt, cleared, perfectAt] = data;
          // Entre mensajes (10 por segundo) se lo adelanta con su velocidad, para que corra sin saltos.
          const ahead = finishedAt >= 0 || over ? 0 : v * Math.min(0.3, (now - ctx.remote.receivedAt[seat]) / 1000);
          views.current[seat] = { x: Math.min(RUN.length, x + ahead), v, jumpAt, tripAt, perfectAt: perfectAt ?? -1, finishedAt: finishedAt >= 0 ? finishedAt : null, cleared };
        }
        chibis[seat].setGhost(ctx.remote.stale(seat) && views.current[seat].finishedAt === null && !over ? 1 : 0);
      }
      const view = views.current[seat];
      // Suavizado: la posición que se dibuja alcanza a la real sin teletransportarse.
      shown.current[seat] += (view.x - shown.current[seat]) * Math.min(1, dt * 12);
      if (Math.abs(view.x - shown.current[seat]) > 3) shown.current[seat] = view.x;

      // Un tropiezo nuevo: la valla que tocó se cae.
      if (view.tripAt >= 0 && view.tripAt !== lastTrip.current[seat]) {
        lastTrip.current[seat] = view.tripAt;
        const index = Math.max(0, view.cleared - 1);
        const hurdle = hurdleMeshes[seat][index];
        if (hurdle && hurdle.knockedAt < 0) hurdle.knockedAt = now;
        popup(seat, '¡Ay!', '#ff7a8a');
        if (ctx.local.includes(seat)) ctx.sfx.bonk();
      }
      // Salto perfecto: la valla pasó justo por debajo; un empujón.
      if (view.perfectAt >= 0 && view.perfectAt !== lastPerfect.current[seat]) {
        lastPerfect.current[seat] = view.perfectAt;
        popup(seat, '¡Perfecto!', '#ffd166');
        if (ctx.local.includes(seat)) ctx.sfx.ding();
      }
    }

    for (const seat of [0, 1] as const) {
      for (const hurdle of hurdleMeshes[seat]) {
        if (hurdle.knockedAt < 0) continue;
        const k = Math.min(1, (now - hurdle.knockedAt) / 280);
        hurdle.pivot.rotation.x = -(Math.PI / 2) * k * k;
      }
      pose(seat, now, t);
    }

    if (now - lastReport.current > REPORT_EVERY_MS) {
      lastReport.current = now;
      for (const seat of ctx.local) ctx.report(seat, runProgress(runners[seat]));
    }

    // Cámara: detrás y arriba, siguiendo al propio (sin servidor, al que va adelante).
    const follow = ctx.local.length === 1 ? shown.current[ctx.local[0]] : Math.max(shown.current[0], shown.current[1]);
    cameraZ.current += (-follow - cameraZ.current) * Math.min(1, dt * 6);
    camera.position.set(0.5, 3.1, cameraZ.current + 5.6);
    camera.lookAt(0, 0.1, cameraZ.current - 4.5);
  });

  function pose(seat: Seat, now: number, t: number) {
    const chibi = chibis[seat];
    const view = views.current[seat];
    const x = shown.current[seat];
    const h = chibi.height / CHIBI_SCALE;
    chibi.reset();
    chibi.root.position.set(LANE_X[seat], 0, -x);
    chibi.root.rotation.set(0, Math.PI, 0);
    const outcome = ctx.outcome();
    const stunned = view.tripAt >= 0 && t - view.tripAt < RUN.tripStun;
    dizzy[seat].visible = stunned;
    if (stunned) spinStars(dizzy[seat], now);

    if (outcome?.complete) {
      if (outcome.winner === seat || outcome.winner === null) chibi.root.position.y += chibi.celebrate(now);
      else chibi.sulk(now);
      return;
    }
    if (t < 0) {
      // En sus marcas: agachado, listo para salir.
      chibi.dropHips(0.08 * h);
      chibi.turn('Spine', 25);
      chibi.turn('LeftUpperLeg', -40);
      chibi.turn('LeftLowerLeg', 60);
      chibi.turn('RightUpperLeg', 20);
      chibi.turn('RightLowerLeg', 40);
      chibi.arm('Left', 75, -20, 20);
      chibi.arm('Right', 75, 20, 20);
      return;
    }
    if (view.finishedAt !== null && t >= view.finishedAt) {
      // Llegó: brazos arriba mientras espera.
      chibi.arm('Left', -60, 0, 20);
      chibi.arm('Right', -60, 0, 20);
      chibi.root.position.y += 0.03 * Math.abs(Math.sin(now / 150));
      return;
    }
    if (stunned) {
      // Tropezó: se va de frente, agita los brazos y se recompone.
      const k = (t - view.tripAt) / RUN.tripStun;
      const s = Math.sin(Math.min(1, k * 1.4) * Math.PI);
      chibi.root.rotation.x = -0.6 * s;
      const flail = Math.sin(now / 45) * 35 * s;
      chibi.arm('Left', 10, flail - 30, 20);
      chibi.arm('Right', 10, -flail - 30, 20);
      return;
    }
    const air = view.jumpAt >= 0 && t >= view.jumpAt && t < view.jumpAt + RUN.airTime ? (t - view.jumpAt) / RUN.airTime : -1;
    if (air >= 0) {
      // En el aire: piernas recogidas y brazos arriba, en arco.
      chibi.root.position.y = 4 * JUMP_HEIGHT * air * (1 - air);
      chibi.turn('LeftUpperLeg', -70);
      chibi.turn('LeftLowerLeg', 95);
      chibi.turn('RightUpperLeg', -20);
      chibi.turn('RightLowerLeg', 60);
      chibi.arm('Left', -40, -30, 30);
      chibi.arm('Right', -40, 30, 30);
      chibi.turn('Spine', 15);
      return;
    }
    // Corriendo: la zancada avanza con la distancia y se abre con la velocidad.
    const amount = Math.min(1, view.v / 4);
    const phase = x * STRIDE;
    const swing = Math.sin(phase);
    chibi.turn('LeftUpperLeg', -45 * amount * swing);
    chibi.turn('RightUpperLeg', 45 * amount * swing);
    chibi.turn('LeftLowerLeg', 50 * amount * Math.max(0, -swing) + 10);
    chibi.turn('RightLowerLeg', 50 * amount * Math.max(0, swing) + 10);
    chibi.arm('Left', 72, 40 * amount * swing, 60);
    chibi.arm('Right', 72, -40 * amount * swing, 60);
    chibi.turn('Spine', 12 * amount);
    chibi.root.position.y = 0.035 * amount * Math.abs(Math.cos(phase));
    // Un pasito suena en cada pisada (solo el propio).
    const footfall = Math.floor(phase / Math.PI);
    if (footfall !== lastStep.current[seat]) {
      lastStep.current[seat] = footfall;
      if (ctx.local.includes(seat) && view.v > 1) ctx.sfx.thunk();
    }
  }

  return (
    <>
      <fog attach="fog" args={[DAY.horizon, 25, 90]} />
      <ambientLight intensity={1.6} color="#fff2f2" />
      <directionalLight position={[4, 8, 3]} intensity={2.4} color="#fff1d6" />
      <DaySky clouds={CLOUDS} />
      <mesh material={mats.grass} position={[0, -0.02, -RUN.length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[60, RUN.length + 80]} />
      </mesh>
      <mesh material={mats.track} position={[0, 0, -RUN.length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.9, RUN.length + 40]} />
      </mesh>
      {[-1.4, 0, 1.4].map((x) => (
        <mesh key={x} material={mats.line} position={[x, 0.004, -RUN.length / 2]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.05, RUN.length + 40]} />
        </mesh>
      ))}
      <mesh material={mats.line} position={[0, 0.005, 0.2]} rotation={[-Math.PI / 2, 0, 0]}>
        <planeGeometry args={[2.8, 0.12]} />
      </mesh>
      {/* Meta: franja a cuadros y un arco con cartel. */}
      {Array.from({ length: 14 }, (_, i) => (
        <mesh key={i} material={i % 2 ? mats.dark : mats.line} position={[-1.3 + i * 0.2, 0.006, -RUN.length + (i % 2 ? 0.1 : -0.1)]} rotation={[-Math.PI / 2, 0, 0]}>
          <planeGeometry args={[0.2, 0.2]} />
        </mesh>
      ))}
      {[-1.6, 1.6].map((x) => (
        <mesh key={x} material={mats.post} position={[x, 1.1, -RUN.length]}>
          <boxGeometry args={[0.12, 2.2, 0.12]} />
        </mesh>
      ))}
      <mesh material={mats.banner} position={[0, 2.1, -RUN.length]}>
        <boxGeometry args={[3.4, 0.4, 0.06]} />
      </mesh>
      {hurdleMeshes.map((list, seat) => list.map((hurdle, i) => <primitive key={`${seat}-${i}`} object={hurdle.group} />))}
      {([0, 1] as const).map((seat) => (
        <primitive key={seat} object={chibis[seat].root}>
          <Html center position={[0, (chibis[seat].height / CHIBI_SCALE) * 1.35, 0]} zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
            <div ref={(node) => void (popups.current[seat] = node)} style={popupStyle} />
          </Html>
        </primitive>
      ))}
    </>
  );
}

function spinStars(group: Group, now: number) {
  group.children.forEach((star, i) => {
    const a = now / 220 + (i * Math.PI * 2) / 3;
    star.position.set(Math.cos(a) * 0.3, Math.sin(now / 140 + i) * 0.04, Math.sin(a) * 0.3);
    star.rotation.y = a * 2;
  });
}

type HudProps = {
  ctx: MinigameContext;
  hurdles: number[];
  views: React.RefObject<[View, View]>;
  onJump: (seat: Seat) => void;
};

function Hud({ ctx, hurdles, views, onJump }: HudProps) {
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
  const pair = ctx.local.length === 2;
  const ended = ctx.outcome() !== null || ctx.stopped();
  return (
    <>
      <style>{BUTTON_CSS}</style>
      {/* La pista en miniatura: vallas, meta y dónde va cada uno. */}
      <div style={progressBox}>
        <div style={progressTrack}>
          {hurdles.map((at) => (
            <span key={at} style={{ ...hurdleTick, left: `${(at / RUN.length) * 100}%` }} />
          ))}
          <span style={finishFlag}>🏁</span>
          {([0, 1] as const).map((seat) => (
            <span key={seat} style={{ ...runnerDot(seat), left: `${(views.current[seat].x / RUN.length) * 100}%` }}>
              {name(seat)}
            </span>
          ))}
        </div>
      </div>
      <div style={buttonsRow(ended)}>
        {ctx.local.map((seat) => (
          <button
            key={seat}
            className="run-button"
            style={jumpButton(pair)}
            onPointerDown={(event) => {
              event.preventDefault();
              onJump(seat);
            }}
            onContextMenu={(event) => event.preventDefault()}
          >
            <span style={buttonLabel(pair)}>¡Salta!</span>
            {pair && <span style={buttonName}>{name(seat)}</span>}
          </button>
        ))}
      </div>
    </>
  );
}

const BUTTON_CSS = `.run-button { transition: transform 60ms ease-out, filter 60ms; } .run-button:active { transform: scale(0.9); filter: brightness(1.12); }`;

const popupStyle: CSSProperties = {
  font: `italic 800 18px ${SERIF}`,
  whiteSpace: 'nowrap',
  opacity: 0,
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 10px ${alpha(PALETTE.dusk, 0.6)}`,
  pointerEvents: 'none',
};

const progressBox: CSSProperties = {
  position: 'fixed',
  top: 'max(50px, calc(env(safe-area-inset-top) + 42px))',
  left: 16,
  right: 16,
  zIndex: 2,
  padding: '14px 18px 18px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.55),
  border: `1px solid ${COLORS.line}`,
  pointerEvents: 'none',
};
const progressTrack: CSSProperties = { position: 'relative', height: 4, borderRadius: 2, background: alpha('#c96f4f', 0.9) };
const hurdleTick: CSSProperties = { position: 'absolute', top: -3, width: 2, height: 10, marginLeft: -1, background: '#ffffff' };
const finishFlag: CSSProperties = { position: 'absolute', right: -10, top: -12, fontSize: 14 };
const runnerDot = (seat: Seat): CSSProperties => ({
  position: 'absolute',
  top: seat === 0 ? -16 : 6,
  transform: 'translateX(-50%)',
  padding: '0 5px',
  borderRadius: 6,
  background: seat === 0 ? '#7f8cff' : '#ff8fb6',
  color: '#1c1526',
  font: `700 10px ${SANS}`,
  whiteSpace: 'nowrap',
});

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
const roundButton = (size: number, color: string): CSSProperties => ({
  width: size,
  height: size,
  borderRadius: '50%',
  border: 'none',
  padding: 0,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  background: `radial-gradient(circle at 35% 30%, #ffffff66, transparent 60%), ${color}`,
  boxShadow: `0 4px 0 ${alpha(PALETTE.dusk, 0.35)}, 0 6px 16px ${alpha(PALETTE.dusk, 0.35)}`,
  color: '#2a1d2f',
  touchAction: 'none',
});
const jumpButton = (pair: boolean) => roundButton(pair ? 80 : 104, '#ffd166');
const buttonLabel = (pair: boolean): CSSProperties => ({ font: `italic 800 ${pair ? 14 : 18}px ${SERIF}` });
const buttonName: CSSProperties = { font: `600 10px ${SANS}`, marginTop: 1 };
