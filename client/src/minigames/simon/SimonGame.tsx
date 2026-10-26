import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  CylinderGeometry,
  Float32BufferAttribute,
  Group,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  PlaneGeometry,
  TorusGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
  type PerspectiveCamera,
} from 'three';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import {
  Dancer,
  SIMON,
  SimonTimeline,
  hitsBy,
  phaseAt,
  readSimonProgress,
  simonFinish,
  simonProgress,
  stumblesAt,
  stumblesSoFar,
  type Move,
  type Phase,
  type Round,
  type RoundResult,
} from '@shared/minigames/simon.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import type { MinigameContext } from '../types';

// Una pista de baile al aire libre: los dos adelante, el profe atrás en el medio, parlantes a los costados.
const PLAYER_X: readonly [number, number] = [-0.95, 0.95];
const PLAYER_Z = 0.5;
const STAGE_TOP = 0.2;
const CHIBI_SCALE = 0.8;
const COACH_SCALE = 1.0;
const COACH_Z = -0.75;
const VISIBLE_WIDTH = 3.4;
const REPORT_EVERY_MS = 100;
const CLOUDS = { x: [-16, 16], y: [5, 11], z: [-30, -18], count: 9 } as const;
// La pista: baldosas que se encienden con cada paso.
const TILE_COLS = 7;
const TILE_ROWS = 4;
const TILE = 0.6;

// Cada paso con su flecha, su color y su nota (pentatónica: cualquier secuencia suena a melodía).
// Al mostrar y bailar, la pista se enciende de un solo color cálido hacia el lado del paso.
const STEP_GLOW = new Color('#ffd9a0');

// Las flechas son todas del mismo color (lo que las distingue es hacia dónde apuntan); cada una con su nota.
export const MOVE_STYLE: Record<Move, { angle: number; label: string; note: number }> = {
  up: { angle: 0, label: 'arriba', note: 784 },
  right: { angle: 90, label: 'derecha', note: 659 },
  down: { angle: 180, label: 'abajo', note: 523 },
  left: { angle: 270, label: 'izquierda', note: 440 },
};

const KEYS: Record<Seat, Record<string, Move>> = {
  0: { KeyW: 'up', KeyS: 'down', KeyA: 'left', KeyD: 'right' },
  1: { ArrowUp: 'up', ArrowDown: 'down', ArrowLeft: 'left', ArrowRight: 'right' },
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];

// Lo que se sabe de cada uno: lo propio al instante; lo del otro, por red.
type View = { lives: number; outAt: number | null; results: RoundResult[] };

export function SimonGame({ ctx }: { ctx: MinigameContext }) {
  // El horario de la partida: se mueve con los martillazos (los tropiezos de los dos).
  const timeline = useMemo(() => new SimonTimeline(ctx.seed), [ctx.seed]);
  const dancers = useMemo(() => {
    const pair = [new Dancer(timeline, 0), new Dancer(timeline, 1)] as const;
    // Si se entra a una partida ya empezada (recargó), se sigue desde lo último que se había mandado.
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!, ctx.now());
    return pair;
  }, [timeline, ctx]);
  const views = useRef<[View, View]>([
    { lives: SIMON.lives, outAt: null, results: [] },
    { lives: SIMON.lives, outAt: null, results: [] },
  ]);
  const reported = useRef<[boolean, boolean]>([false, false]);
  // Solo en desarrollo: las rondas a mano, para probar el juego con un script desde la consola.
  if (import.meta.env.DEV) (window as unknown as { __simon: unknown }).__simon = { timeline, now: ctx.now };

  const finish = (seat: Seat) => {
    if (reported.current[seat]) return;
    reported.current[seat] = true;
    ctx.finish(seat, simonFinish(dancers[seat]));
  };
  // Al marcar no se baila ni se sabe si se acertó: suena la nota de la flecha y se llena un puntito.
  const press = (seat: Seat, move: Move) => {
    if (!ctx.local.includes(seat)) return;
    const result = dancers[seat].press(move, ctx.now());
    if (!result) return;
    ctx.sfx.note(MOVE_STYLE[move].note, 0.16);
    if (result === 'complete') window.setTimeout(() => ctx.sfx.ding(), 120);
  };
  const handlers = useRef({ press, finish });
  handlers.current = { press, finish };

  useEffect(() => {
    const down = (event: KeyboardEvent) => {
      if (event.repeat) return;
      for (const seat of ctx.local) {
        const move = ctx.local.length === 1 ? (KEYS[0][event.code] ?? KEYS[1][event.code]) : KEYS[seat][event.code];
        if (!move) continue;
        event.preventDefault();
        handlers.current.press(seat, move);
        return;
      }
    };
    window.addEventListener('keydown', down);
    return () => window.removeEventListener('keydown', down);
  }, [ctx]);

  // Sin vidas, tope de tiempo o el otro perdió: se termina con lo que haya.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const t = ctx.now();
      for (const seat of ctx.local) {
        dancers[seat].update(t);
        if (dancers[seat].outAt !== null || dancers[seat].done || t >= ctx.limitSeconds || ctx.stopped()) {
          dancers[seat].end();
          handlers.current.finish(seat);
        }
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [ctx, dancers]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 40, near: 0.1, far: 100, position: [0, 1.3, 6] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <SimonScene ctx={ctx} timeline={timeline} dancers={dancers} views={views} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} timeline={timeline} views={views} onPress={(seat, move) => handlers.current.press(seat, move)} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  timeline: SimonTimeline;
  dancers: readonly [Dancer, Dancer];
  views: React.RefObject<[View, View]>;
};

type Particle = { mesh: Mesh; v: Vector3; life: number; max: number; spin: number };
// Lo último que prendió la pista (un paso mostrado o bailado).
type Pulse = { move: Move; at: number };

function SimonScene({ ctx, timeline, dancers, views }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const coach = useMemo(() => makeCoach(el), [el]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);

  const mats = useMemo(
    () => ({
      base: new MeshLambertMaterial({ color: '#5b4a73', flatShading: true }),
      trim: new MeshLambertMaterial({ color: '#f2c9dc', flatShading: true }),
      ground: new MeshLambertMaterial({ color: '#7fa86a', flatShading: true }),
      speaker: new MeshLambertMaterial({ color: '#2e2640', flatShading: true }),
      cone: new MeshLambertMaterial({ color: '#8f84a8', flatShading: true }),
      star: new MeshBasicMaterial({ color: '#ffe27a' }),
      dust: new MeshBasicMaterial({ color: '#e9dff2', transparent: true, opacity: 0.8 }),
      confetti: ['#ffd166', '#ff8fb6', '#8fe3a1', '#7fb8ff', '#c9a8ff'].map((c) => new MeshBasicMaterial({ color: c })),
    }),
    [],
  );

  // Baldosas de la pista, cada una con su material (se encienden por separado).
  const floor = useMemo(() => {
    const group = new Group();
    const geo = new PlaneGeometry(TILE * 0.92, TILE * 0.92).rotateX(-Math.PI / 2);
    const tiles: { material: MeshLambertMaterial; x: number; z: number; phase: number; base: Color }[] = [];
    for (let row = 0; row < TILE_ROWS; row++) {
      for (let col = 0; col < TILE_COLS; col++) {
        const base = new Color((row + col) % 2 ? '#7d6aa0' : '#6b5a8e');
        const material = new MeshLambertMaterial({ color: base.clone(), emissive: '#000000' });
        const mesh = new Mesh(geo, material);
        const x = col - (TILE_COLS - 1) / 2;
        const z = row - (TILE_ROWS - 1) / 2;
        mesh.position.set(x * TILE, STAGE_TOP + 0.006, z * TILE);
        group.add(mesh);
        tiles.push({ material, x, z, phase: col * 1.9 + row * 2.7, base });
      }
    }
    return { group, tiles };
  }, []);

  // Parlantes a los costados de atrás: los conos laten con cada paso.
  const speakers = useMemo(
    () =>
      ([-1, 1] as const).map((side) => {
        const group = new Group();
        const box = new Mesh(new BoxGeometry(0.5, 0.95, 0.42), mats.speaker);
        box.position.y = 0.475;
        group.add(box);
        const cones = [0.66, 0.26].map((y, i) => {
          const cone = new Mesh(new CircleGeometry(i === 0 ? 0.12 : 0.17, 12), mats.cone);
          cone.position.set(0, y, 0.215);
          group.add(cone);
          return cone;
        });
        group.position.set(side * 1.78, STAGE_TOP, -1.2);
        group.rotation.y = -side * 0.4;
        return { group, cones };
      }),
    [mats],
  );

  // El martillo de juguete del profe: lo saca para los martillazos.
  const mallet = useMemo(() => makeMallet(), []);

  // Estrellitas de mareo sobre cada uno.
  const dizzy = useMemo(
    () =>
      chibis.map(() => {
        const group = new Group();
        const geo = new OctahedronGeometry(0.055, 0);
        for (let i = 0; i < 3; i++) group.add(new Mesh(geo, mats.star));
        group.visible = false;
        return group;
      }),
    [chibis, mats],
  );

  const particles = useMemo(() => {
    const group = new Group();
    const confettiGeo = new BoxGeometry(0.07, 0.012, 0.045);
    const dustGeo = new OctahedronGeometry(0.07, 0);
    const pool = (count: number, geo: BufferGeometry, material: (i: number) => Material) =>
      Array.from({ length: count }, (_, i): Particle => {
        const mesh = new Mesh(geo, material(i));
        mesh.visible = false;
        group.add(mesh);
        return { mesh, v: new Vector3(), life: 0, max: 1, spin: 0 };
      });
    return { group, confetti: pool(60, confettiGeo, (i) => mats.confetti[i % mats.confetti.length]), dust: pool(16, dustGeo, () => mats.dust) };
  }, [mats]);

  // Sobre cada cabeza: las ✗ de esta ronda y los carteles («¡Perfecto!», «−1 ♥»). Fuera del personaje, para que
  // no se aplasten con él.
  const labels = useMemo(() => chibis.map(() => new Group()), [chibis]);
  const marksNodes = useRef<(HTMLDivElement | null)[]>([null, null]);
  const popups = useRef<(HTMLDivElement | null)[]>([null, null]);
  const shownMarks = useRef<[number, number]>([-1, -1]);

  const frames = useRef(0);
  const lastReport = useRef(0);
  const shake = useRef(0);
  const pulse = useRef<Pulse | null>(null);
  // Qué ya se anunció (sonidos y carteles), para hacerlo una sola vez.
  const seen = useRef({ show: '', dance: '', perfect: -1, out: [false, false] as [boolean, boolean] });
  const hitsSeen = useRef([
    { round: -1, landed: 0 },
    { round: -1, landed: 0 },
  ]);
  // Hasta qué medio pulso ya se agendó la música.
  const musicNext = useRef(0);

  useEffect(() => {
    chibis.forEach((chibi, seat) => {
      chibi.root.position.set(PLAYER_X[seat], STAGE_TOP, PLAYER_Z);
      const h = chibi.height / CHIBI_SCALE;
      dizzy[seat].position.set(0, 1.08 * h, 0);
      chibi.root.add(dizzy[seat]);
      labels[seat].position.set(PLAYER_X[seat], STAGE_TOP + chibi.height * 1.22, PLAYER_Z);
    });
  }, [chibis, dizzy, labels]);

  const popup = (seat: Seat, text: string, color: string, big = false) => {
    const node = popups.current[seat];
    if (!node) return;
    node.textContent = text;
    node.style.color = color;
    node.style.fontSize = big ? '19px' : '15px';
    node.animate(
      [
        { opacity: 0, transform: 'translateY(8px) scale(0.6)' },
        { opacity: 1, transform: 'translateY(-4px) scale(1.15)', offset: 0.2 },
        { opacity: 1, transform: 'translateY(-10px) scale(1)', offset: 0.75 },
        { opacity: 0, transform: 'translateY(-20px) scale(0.95)' },
      ],
      { duration: 1000, easing: 'ease-out' },
    );
  };

  const burst = (pool: Particle[], at: Vector3, count: number, speed: number, life: number, up: number) => {
    let n = 0;
    for (const p of pool) {
      if (p.life > 0) continue;
      p.mesh.position.copy(at);
      p.v.set((Math.random() - 0.5) * speed, up + Math.random() * speed * 0.5, (Math.random() - 0.5) * speed * 0.5);
      p.life = p.max = life * (0.7 + Math.random() * 0.6);
      p.spin = (Math.random() - 0.5) * 14;
      p.mesh.visible = true;
      if (++n >= count) break;
    }
  };

  const isOut = (seat: Seat, t: number) => {
    const out = views.current[seat].outAt;
    return out !== null && t >= out;
  };

  // Cuántos martillazos le tocan a cada uno en esta ronda, cuántos cayeron hasta `t` y cuándo el último.
  const hitsOf = (seat: Seat, round: Round, t: number) => {
    const times = round.hitTimes[seat];
    let landed = 0;
    while (landed < times.length && times[landed] <= t) landed++;
    return { due: times.length, landed, lastAt: landed > 0 ? times[landed - 1] : null };
  };

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const t = ctx.now();
    const outcome = ctx.outcome();
    // Alguien perdió (o se cortó): todo se detiene y solo queda el festejo.
    const over = outcome !== null || ctx.stopped();

    // Lo del otro llega por red: su ronda en curso y sus tropiezos por ronda (que mueven el horario).
    for (const seat of [0, 1] as const) {
      if (ctx.local.includes(seat)) continue;
      const data = ctx.remote.data[seat];
      if (data) {
        const remote = readSimonProgress(data);
        const results = views.current[seat].results.slice();
        results[remote.index] = remote.result;
        remote.stumbles.forEach((count, i) => count !== null && timeline.setStumbles(seat, i, count));
        views.current[seat] = { ...views.current[seat], results };
      }
      chibis[seat].setGhost(ctx.remote.stale(seat) && views.current[seat].outAt === null && !outcome ? 1 : 0);
    }
    if (!over) for (const seat of ctx.local) dancers[seat].update(t);
    const rounds = timeline.rounds;
    const { round, phase } = phaseAt(rounds, t);
    // Las vidas salen del horario (los martillazos que ya cayeron): iguales en los dos teléfonos.
    // Se pierde con el martillazo que quita la última vida (lo sabe el teléfono de cada uno y lo manda).
    for (const seat of [0, 1] as const) {
      const local = ctx.local.includes(seat);
      const results = local ? dancers[seat].results : views.current[seat].results;
      const { count, last } = hitsBy(rounds, seat, t);
      const data = local ? null : ctx.remote.data[seat];
      const reportedOut = local ? dancers[seat].outAt : data ? readSimonProgress(data).outAt : null;
      const outAt = views.current[seat].outAt ?? reportedOut ?? (count >= SIMON.lives ? last : null);
      views.current[seat] = { lives: outAt !== null && t >= outAt ? 0 : Math.max(0, SIMON.lives - count), outAt, results };
    }
    if (!over && t >= 0) scheduleMusic(rounds, t);

    // Mostrar: cada paso resaltado suena con su nota y enciende la pista.
    if (phase === 'show' && !over) {
      const i = Math.floor((t - round.showAt) / round.showStep);
      const key = `${round.index}:${i}`;
      if (i < round.moves.length && seen.current.show !== key) {
        seen.current.show = key;
        ctx.sfx.note(MOVE_STYLE[round.moves[i]].note);
        pulse.current = { move: round.moves[i], at: now };
      }
    }

    // Bailar: la nota del paso correcto; quien tropieza suma una ✗ y levanta polvo.
    const step = phase === 'dance' ? Math.floor((t - round.danceAt) / SIMON.beat) : -1;
    if (phase === 'dance' && step < round.moves.length && !over) {
      const key = `${round.index}:${step}`;
      if (seen.current.dance !== key) {
        seen.current.dance = key;
        pulse.current = { move: round.moves[step], at: now };
        let localStumble = false;
        for (const seat of [0, 1] as const) {
          const r = views.current[seat].results[round.index];
          if (!r?.closed || !stumblesAt(r, step) || isOut(seat, t)) continue;
          burst(particles.dust, chibis[seat].root.position.clone().add(new Vector3(0, 0.1, 0.15)), 5, 1.2, 0.5, 0.5);
          if (ctx.local.includes(seat)) localStumble = true;
        }
        if (localStumble) ctx.sfx.stumble();
        else ctx.sfx.note(MOVE_STYLE[round.moves[step]].note);
      }
    }

    // Terminado el baile: a quien no tropezó, «¡Perfecto!» con papelitos.
    if (phase === 'hammer' && seen.current.perfect !== round.index && !over) {
      seen.current.perfect = round.index;
      let sparkle = false;
      for (const seat of [0, 1] as const) {
        const r = views.current[seat].results[round.index];
        if (!r?.closed || isOut(seat, t) || stumblesSoFar(round, r, round.hammerAt) > 0) continue;
        popup(seat, '¡Perfecto!', '#ffd166', true);
        burst(particles.confetti, labels[seat].position.clone().add(new Vector3(0, -0.2, 0)), 22, 2.4, 1.2, 1.6);
        sparkle = true;
      }
      if (sparkle) ctx.sfx.sparkle();
    }

    // Martillazos: chillido, «−1 ♥» y un temblor de cámara para el propio.
    let squeak = false;
    for (const seat of [0, 1] as const) {
      const { landed } = hitsOf(seat, round, t);
      const seenHits = hitsSeen.current[seat];
      if (seenHits.round !== round.index) {
        seenHits.round = round.index;
        seenHits.landed = landed;
      } else if (landed > seenHits.landed && !over) {
        seenHits.landed = landed;
        popup(seat, '−1 ♥', '#ff7a8a', true);
        squeak = true;
        if (ctx.local.includes(seat)) shake.current = 0.9;
      }
      if (isOut(seat, t) && !seen.current.out[seat]) {
        seen.current.out[seat] = true;
        if (ctx.local.includes(seat)) window.setTimeout(() => ctx.sfx.wahwah(), 250);
      }
    }
    if (squeak) ctx.sfx.squeak();

    // Las ✗ de esta ronda sobre la cabeza: aparecen al tropezar y cada martillazo se lleva una.
    for (const seat of [0, 1] as const) {
      const r = views.current[seat].results[round.index];
      const stumbles = !over && (phase === 'dance' || phase === 'hammer') ? stumblesSoFar(round, r, t) : 0;
      const shown = Math.max(0, stumbles - (phase === 'hammer' ? hitsOf(seat, round, t).landed : 0));
      if (shownMarks.current[seat] !== shown) {
        const grew = shown > shownMarks.current[seat];
        shownMarks.current[seat] = shown;
        const node = marksNodes.current[seat];
        if (node) {
          node.textContent = '✗'.repeat(shown);
          if (grew && shown > 0) node.animate([{ transform: 'scale(1.6)' }, { transform: 'scale(1)' }], { duration: 220, easing: 'ease-out' });
        }
      }
    }

    chibis.forEach((chibi, seat) => pose(chibi, seat as Seat, now, t, round, over ? 'over' : phase, step));
    poseCoach(now, t, round, over ? 'over' : phase, step);
    if (over) pulse.current = null;
    animateStage(now);

    for (const pool of [particles.confetti, particles.dust]) {
      const dust = pool === particles.dust;
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        p.v.y -= (dust ? 1 : 3.2) * dt;
        if (!dust) p.v.multiplyScalar(1 - 1.5 * dt);
        p.mesh.position.addScaledVector(p.v, dt);
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.z += p.spin * 0.7 * dt;
        p.mesh.scale.setScalar(dust ? 0.6 + (1 - p.life / p.max) : 1);
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    if (now - lastReport.current > REPORT_EVERY_MS) {
      lastReport.current = now;
      for (const seat of ctx.local) ctx.report(seat, simonProgress(dancers[seat], t));
    }

    const aspect = size.width / Math.max(1, size.height);
    const distance = Math.max(4.4, VISIBLE_WIDTH / 2 / (Math.tan((camera.fov * Math.PI) / 360) * aspect));
    shake.current = Math.max(0, shake.current - dt * 3.5);
    const s = shake.current * shake.current * 0.08;
    camera.position.set((Math.random() - 0.5) * s, 1.7 + (Math.random() - 0.5) * s, distance);
    camera.lookAt(0, 0.62, -0.2);
  });

  function pose(chibi: Chibi, seat: Seat, now: number, t: number, round: Round, phase: Phase, step: number) {
    const h = chibi.height / CHIBI_SCALE;
    chibi.reset();
    chibi.root.position.y = STAGE_TOP;
    chibi.root.rotation.set(0, 0, 0);
    chibi.root.scale.setScalar(CHIBI_SCALE);
    const bob = Math.sin(now / 260 + seat * 1.3);
    const outcome = ctx.outcome();
    const out = isOut(seat, t);
    const { due, lastAt } = hitsOf(seat, round, t);
    const sinceHit = lastAt === null || phase !== 'hammer' ? Infinity : t - lastAt;
    dizzy[seat].visible = out || sinceHit < 0.9;
    if (dizzy[seat].visible) spinStars(dizzy[seat], now);

    if (outcome?.complete && (outcome.winner === seat || outcome.winner === null)) {
      chibi.root.position.y += chibi.celebrate(now);
      return;
    }
    // Sin vidas (se pierde con el tropiezo, sin esperar al martillo): cabizbajo, con estrellitas.
    if (out || outcome?.complete) {
      chibi.sulk(now);
      return;
    }

    if (phase === 'dance' && step >= 0 && step < round.moves.length) {
      const r = views.current[seat].results[round.index];
      const k = ((t - round.danceAt) % SIMON.beat) / SIMON.beat;
      // Sin noticias del otro todavía: se queda mirando. Paso mal o sin marcar: tropieza.
      if (!r?.closed) return confused(chibi, now);
      if (stumblesAt(r, step)) return stumble(chibi, now, k);
      return strike(chibi, round.moves[step], k);
    }

    // Esperando: se balancean al ritmo; mientras el profe muestra, lo miran.
    chibi.arm('Left', 70, -10 + bob * 5, 25);
    chibi.arm('Right', 70, -10 - bob * 5, 25);
    chibi.turn('Spine', 3, 0, bob * 3);
    const lookAtCoach = phase === 'show' || phase === 'intro' ? (seat === 0 ? 22 : -22) : 0;
    chibi.turn('Head', phase === 'show' ? -8 : phase === 'input' ? 10 : -4, lookAtCoach, bob * 4);
    chibi.dropHips(0.015 * h * (1 + bob));
    if (phase === 'hammer' && due > 0) {
      if (sinceHit === Infinity && coachBeside(round, t) === seat) {
        // El profe llegó con el martillo: mira arriba y se cubre.
        chibi.turn('Head', -25, 0, Math.sin(now / 60) * 5);
        chibi.arm('Left', -20, -20, 120);
        chibi.arm('Right', -20, -20, 120);
      } else if (sinceHit < 0.6) {
        // Martillazo: se aplasta y rebota como un resorte.
        const amp = 0.42 * Math.exp(-sinceHit * 7) * Math.cos(sinceHit * 24);
        chibi.root.scale.set(CHIBI_SCALE * (1 + amp * 0.7), CHIBI_SCALE * (1 - amp), CHIBI_SCALE * (1 + amp * 0.7));
      }
    }
  }

  // Dónde está el profe en los martillazos: junto a quién (o en el medio) y hacia dónde camina.
  function coachSpot(beside: Seat | null) {
    return beside === null ? { x: 0, z: COACH_Z } : { x: PLAYER_X[beside] * 0.42, z: PLAYER_Z - 0.3 };
  }
  function coachBeside(round: Round, t: number): Seat | null {
    let beside: Seat | null = null;
    for (const key of round.coach) if (key.at <= t) beside = key.beside;
    return beside;
  }

  // El profe: saluda, muestra cada paso, espera cruzado de brazos, baila con ellos y, con el martillo,
  // camina hasta cada uno que tropezó y le da sus martillazos.
  function poseCoach(now: number, t: number, round: Round, phase: Phase, step: number) {
    const chibi = coach;
    const h = chibi.height / COACH_SCALE;
    chibi.reset();
    chibi.root.position.set(0, STAGE_TOP, COACH_Z);
    chibi.root.rotation.set(0, 0, 0);
    mallet.group.visible = false;
    const bob = Math.sin(now / 260);
    if (ctx.outcome()?.complete) {
      chibi.root.position.y += chibi.celebrate(now + 400);
      return;
    }
    if (phase === 'show') {
      const i = Math.floor((t - round.showAt) / round.showStep);
      if (i < round.moves.length) return strike(chibi, round.moves[i], (t - round.showAt - i * round.showStep) / round.showStep);
    }
    if (phase === 'dance' && step >= 0 && step < round.moves.length) {
      return strike(chibi, round.moves[step], ((t - round.danceAt) % SIMON.beat) / SIMON.beat);
    }
    if (phase === 'intro') {
      // Saluda con la mano y marca el ritmo con la cabeza.
      chibi.arm('Right', -60, -10, 30 + 25 * Math.sin(now / 110));
      chibi.arm('Left', 55, 20, 90);
      chibi.turn('Head', -6, 0, bob * 6);
      return;
    }
    if (phase === 'turn' || phase === 'input') {
      // Brazos cruzados, zapateando: «a ver, a ver».
      chibi.arm('Left', 50, -70, 115);
      chibi.arm('Right', 50, -70, 115);
      chibi.turn('Head', 6, Math.sin(now / 700) * 25, 0);
      chibi.turn('RightUpperLeg', -12 * Math.max(0, Math.sin(now / 160)));
      chibi.dropHips(0.01 * h * (1 + bob));
      return;
    }
    if (phase === 'hammer' && round.coach.length > 1) return hammerTime(t, round);
    chibi.arm('Left', 55, 20, 90);
    chibi.arm('Right', 55, 20, 90);
    chibi.turn('Head', -4, 0, bob * 4);
    chibi.dropHips(0.012 * h * (1 + bob));
  }

  // Martillazos: camina (a saltitos) hasta cada uno, levanta el martillo con las dos manos y lo baja en
  // cada golpe; al final vuelve a su lugar.
  function hammerTime(t: number, round: Round) {
    const chibi = coach;
    const keys = round.coach;
    let i = 0;
    while (i < keys.length - 1 && keys[i + 1].at <= t) i++;
    const from = keys[i];
    const to = keys[Math.min(i + 1, keys.length - 1)];
    const walking = from.beside !== to.beside && t < to.at;
    const k = walking ? Math.min(1, Math.max(0, (t - from.at) / (to.at - from.at))) : 1;
    const a = coachSpot(from.beside);
    const b = coachSpot(walking ? to.beside : from.beside);
    const ease = k * k * (3 - 2 * k);
    const x = a.x + (b.x - a.x) * ease;
    const z = a.z + (b.z - a.z) * ease;
    chibi.root.position.set(x, STAGE_TOP + (walking ? 0.07 * Math.abs(Math.sin(k * Math.PI * 3)) : 0), z);
    const target = walking ? to.beside : from.beside;
    // Mira hacia el que va a martillar (o al frente si vuelve al medio).
    let facing = 0;
    if (target !== null) facing = Math.atan2(PLAYER_X[target] - x, PLAYER_Z - z);
    else if (walking) facing = Math.atan2(b.x - a.x, b.z - a.z) * (1 - ease);
    chibi.root.rotation.y = facing;
    if (walking) {
      const swing = Math.sin(k * Math.PI * 6) * 28;
      chibi.turn('LeftUpperLeg', swing);
      chibi.turn('RightUpperLeg', -swing);
    }

    // El martillo: al hombro mientras camina; junto a alguien, arriba y abajo en cada golpe.
    let raise = 1;
    if (!walking && from.beside !== null) {
      for (const at of round.hitTimes[from.beside]) {
        const d = t - at;
        if (d >= -0.14 && d < 0) raise = Math.min(raise, -d / 0.14);
        else if (d >= 0 && d < 0.12) raise = 0;
        else if (d >= 0.12 && d < 0.36) raise = Math.min(raise, (d - 0.12) / 0.24);
      }
    }
    // Lo balancea desde el hombro que da a la cámara, por el costado (así no le pasa por la cabeza, tan grande): en un
    // solo plano vertical, desde arriba y un poco atrás hasta la cabeza del otro, con la cara del martillo siempre por
    // delante en el movimiento (antes la cabeza del martillo quedaba girada de cualquier modo alrededor del mango).
    const side = new Vector3(Math.cos(facing), 0, -Math.sin(facing));
    const shoulder = side.z >= 0 ? 1 : -1;
    const pivot = chibi.root.position
      .clone()
      .add(new Vector3(Math.sin(facing) * 0.06, chibi.height * 0.55, Math.cos(facing) * 0.06))
      .addScaledVector(side, shoulder * chibi.height * 0.3);
    const aimAt = target === null ? pivot.clone().add(new Vector3(Math.sin(facing) * 0.4, -0.3, Math.cos(facing) * 0.4)) : new Vector3(PLAYER_X[target], STAGE_TOP + chibis[target].height * 0.95, PLAYER_Z);
    const toward = aimAt.clone().sub(pivot);
    // La cabeza del martillo (más grande) apoya sobre la cabeza del otro, no adentro.
    const length = Math.max(0.35, toward.length() - 0.14);
    // El plano del golpe: la vertical y la dirección (horizontal) hacia el otro.
    const ahead = new Vector3(toward.x, 0, toward.z);
    if (ahead.lengthSq() < 1e-6) ahead.set(Math.sin(facing), 0, Math.cos(facing));
    ahead.normalize();
    // Ángulo desde la vertical hacia adelante: arriba un poco atrás (−0,35) y abajo, justo sobre la cabeza del otro.
    const hitAngle = Math.atan2(toward.dot(ahead), toward.y);
    const angle = hitAngle + (-0.35 - hitAngle) * (raise * raise * (3 - 2 * raise));
    const dir = new Vector3(0, Math.cos(angle), 0).addScaledVector(ahead, Math.sin(angle));
    // Hacia dónde se mueve al bajar: la cara del martillo apunta para ahí.
    const swing = new Vector3(0, -Math.sin(angle), 0).addScaledVector(ahead, Math.cos(angle));
    mallet.group.visible = true;
    mallet.group.position.copy(pivot);
    mallet.group.quaternion.setFromRotationMatrix(new Matrix4().makeBasis(dir, new Vector3().crossVectors(swing, dir), swing));
    mallet.setLength(length);
    // Las dos manos en el mango, con los codos hacia afuera y abajo.
    const low = new Vector3(0, -0.45, 0);
    chibi.reach('Right', pivot.clone().addScaledVector(dir, 0.06), pivot.clone().addScaledVector(side, -0.45).add(low));
    chibi.reach('Left', pivot.clone().addScaledVector(dir, 0.16), pivot.clone().addScaledVector(side, 0.45).add(low));
    chibi.turn('Head', raise < 0.5 ? 12 : -6, 0, 0);
  }

  // Música de fondo: batería y bajo a SIMON.beat, agendados un poco antes para que caigan justo en el pulso.
  // Suave mientras el profe muestra, en tensión mientras marcan, completa en el baile.
  function scheduleMusic(rounds: Round[], t: number) {
    const half = SIMON.beat / 2;
    let next = Math.max(musicNext.current, Math.ceil(t / half - 1e-6));
    for (; next * half <= t + 0.15; next++) {
      const at = next * half;
      const delay = at - t;
      if (delay < -0.03) continue;
      const beat = Math.floor(next / 2);
      const offbeat = next % 2 === 1;
      const pos = beat % 4;
      const root = BASS_ROOTS[Math.floor(beat / 4) % BASS_ROOTS.length];
      const { phase } = phaseAt(rounds, at);
      const d = Math.max(0, delay);
      if (phase === 'dance') {
        if (offbeat) ctx.sfx.hat(d, 0.045);
        else {
          ctx.sfx.kick(d, 0.32);
          if (pos % 2 === 1) ctx.sfx.clap(d, 0.13);
          ctx.sfx.bass(pos % 2 === 0 ? root : root * 1.5, d, 0.1, 0.22);
        }
      } else if (phase === 'input' || phase === 'turn') {
        if (!offbeat) {
          ctx.sfx.hat(d, 0.03);
          if (pos === 0) {
            ctx.sfx.kick(d, 0.16);
            ctx.sfx.bass(root, d, 0.06, 0.3);
          }
        }
      } else if (phase === 'hammer') {
        if (!offbeat && pos === 0) ctx.sfx.kick(d, 0.18);
      } else if (!offbeat) {
        if (pos % 2 === 0) ctx.sfx.kick(d, 0.2);
        ctx.sfx.hat(d, 0.022);
        if (pos === 0) ctx.sfx.bass(root, d, 0.075, 0.5);
      }
    }
    musicNext.current = next;
  }

  // La pista y los parlantes laten con cada paso; entre pasos, las baldosas titilan despacio.
  function animateStage(now: number) {
    const p = pulse.current;
    const glow = p ? Math.exp(-(now - p.at) / 260) : 0;
    const color = p ? STEP_GLOW : null;
    for (const tile of floor.tiles) {
      const lit = p && (p.move === 'up' ? tile.z < 0 : p.move === 'down' ? tile.z > 0 : p.move === 'left' ? tile.x < 0 : tile.x > 0);
      const twinkle = 0.08 * (0.5 + 0.5 * Math.sin(now / 520 + tile.phase));
      if (lit && color) tile.material.emissive.copy(color).multiplyScalar(0.55 * glow + twinkle);
      else tile.material.emissive.copy(tile.base).multiplyScalar(twinkle);
    }
    for (const speaker of speakers) speaker.cones.forEach((cone, i) => cone.scale.setScalar(1 + (i === 1 ? 0.22 : 0.12) * glow + 0.02 * Math.sin(now / 90)));
  }

  return (
    <>
      <fog attach="fog" args={[DAY.horizon, 16, 45]} />
      <ambientLight intensity={1.6} color="#fff2f2" />
      <directionalLight position={[3, 7, 6]} intensity={2.4} color="#fff1d6" />
      <DaySky clouds={CLOUDS} />
      <mesh material={mats.ground} position={[0, -0.02, -4]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[20, 14]} />
      </mesh>
      <mesh material={mats.base} position={[0, STAGE_TOP / 2, 0]}>
        <boxGeometry args={[TILE * TILE_COLS + 0.2, STAGE_TOP, TILE * TILE_ROWS + 0.2]} />
      </mesh>
      <mesh material={mats.trim} position={[0, STAGE_TOP * 0.55, (TILE * TILE_ROWS) / 2 + 0.105]}>
        <boxGeometry args={[TILE * TILE_COLS + 0.22, 0.05, 0.02]} />
      </mesh>
      <primitive object={floor.group} />
      {speakers.map((speaker, i) => (
        <primitive key={i} object={speaker.group} />
      ))}
      <primitive object={coach.root} />
      <primitive object={mallet.group} />
      <primitive object={particles.group} />
      {([0, 1] as const).map((seat) => (
        <group key={seat}>
          <primitive object={chibis[seat].root} />
          <primitive object={labels[seat]}>
            <Html center zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
              <div style={labelStack}>
                <div ref={(node) => void (popups.current[seat] = node)} style={popupStyle} />
                <div ref={(node) => void (marksNodes.current[seat] = node)} style={marksStyle} />
              </div>
            </Html>
          </primitive>
        </group>
      ))}
    </>
  );
}

// El profe de baile: el maniquí chibi de él, vestido de otra forma (buzo turquesa, copete rosa, camiseta
// amarilla, pantalón blanco), con lentes de sol, vincha y silbato. Provisional hasta que haya un modelo propio.
// Colores de vértice en espacio lineal: [del maniquí, del profe] (null: se deja, es la piel).
const COACH_COLORS: [number[], number[] | null][] = [
  [[0.08, 0.05, 0.14], [0.016, 0.48, 0.39]],
  [[0.01, 0.01, 0.02], [1.0, 0.11, 0.36]],
  [[0.02, 0.01, 0.04], [0.9, 0.86, 0.79]],
  [[0.13, 0.08, 0.22], [1.0, 0.64, 0.13]],
  [[0.87, 0.67, 0.58], null],
];

function makeCoach(source: { scene: Object3D }) {
  const chibi = new Chibi(source, COACH_SCALE);
  chibi.root.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh || !mesh.geometry.getAttribute('color')) return;
    mesh.geometry = mesh.geometry.clone();
    const colors = mesh.geometry.getAttribute('color');
    const next: number[] = [];
    for (let i = 0; i < colors.count; i++) {
      const c = [colors.getX(i), colors.getY(i), colors.getZ(i)];
      let best = COACH_COLORS[0];
      let bestDistance = Infinity;
      for (const entry of COACH_COLORS) {
        const d = (entry[0][0] - c[0]) ** 2 + (entry[0][1] - c[1]) ** 2 + (entry[0][2] - c[2]) ** 2;
        if (d < bestDistance) {
          bestDistance = d;
          best = entry;
        }
      }
      next.push(...(best[1] ?? c));
    }
    mesh.geometry.setAttribute('color', new Float32BufferAttribute(next, 3));
  });
  chibi.root.position.set(0, STAGE_TOP, COACH_Z);

  // Accesorios en la cabeza, en unidades del modelo (el maniquí mide `h`), como el sombrero de los magos.
  const h = chibi.height / COACH_SCALE;
  const head = chibi.headLocal(new Vector3());
  const black = new MeshBasicMaterial({ color: '#15111c' });
  const white = new MeshLambertMaterial({ color: '#fbf6ef', flatShading: true });
  const red = new MeshLambertMaterial({ color: '#ff4f6d', flatShading: true });
  const gear = new Group();
  const glassY = 0.79 * h - head.y;
  for (const side of [-1, 1]) {
    const lens = new Mesh(new BoxGeometry(0.1 * h, 0.055 * h, 0.02 * h), black);
    lens.position.set(side * 0.062 * h, glassY, 0.17 * h);
    gear.add(lens);
  }
  const bridge = new Mesh(new BoxGeometry(0.05 * h, 0.012 * h, 0.012 * h), black);
  bridge.position.set(0, glassY + 0.012 * h, 0.172 * h);
  const band = new Mesh(new TorusGeometry(0.19 * h, 0.022 * h, 5, 16), white);
  band.rotation.x = Math.PI / 2;
  band.position.set(0, 0.9 * h - head.y, -0.005 * h);
  const stripe = new Mesh(new TorusGeometry(0.192 * h, 0.009 * h, 4, 16), red);
  stripe.rotation.x = Math.PI / 2;
  stripe.position.copy(band.position);
  gear.add(bridge, band, stripe);
  chibi.bones.Head.add(gear);
  // Silbato al cuello.
  const spine = chibi.root.worldToLocal(chibi.bones.Spine.getWorldPosition(new Vector3()));
  const whistle = new Mesh(new CylinderGeometry(0.018 * h, 0.018 * h, 0.05 * h, 8).rotateZ(Math.PI / 2), new MeshLambertMaterial({ color: '#ffd166' }));
  whistle.position.set(0.02 * h, 0.55 * h - spine.y, 0.13 * h);
  chibi.bones.Spine.add(whistle);
  return chibi;
}

// Martillo de juguete del profe: el mango sale del origen hacia +X; `setLength` lo estira hasta la cabeza
// de quien va a recibir el golpe. Unidades del mundo.
function makeMallet() {
  const group = new Group();
  const handle = new Mesh(new CylinderGeometry(0.028, 0.034, 1, 6).rotateZ(Math.PI / 2), new MeshLambertMaterial({ color: '#c9975f', flatShading: true }));
  const head = new Group();
  head.add(new Mesh(new CylinderGeometry(0.16, 0.16, 0.38, 12).rotateX(Math.PI / 2), new MeshLambertMaterial({ color: '#ff6f91', flatShading: true })));
  for (const z of [-0.14, 0.14]) {
    const ring = new Mesh(new CylinderGeometry(0.166, 0.166, 0.045, 12).rotateX(Math.PI / 2), new MeshLambertMaterial({ color: '#fff3c4' }));
    ring.position.z = z;
    head.add(ring);
  }
  group.add(handle, head);
  group.visible = false;
  const setLength = (length: number) => {
    handle.scale.x = length;
    handle.position.x = length / 2;
    head.position.x = length;
  };
  setLength(0.5);
  return { group, setLength };
}

// Raíces del bajo, un compás cada una (Do, La, Fa, Sol: alegre y sin sorpresas).
const BASS_ROOTS = [130.81, 110, 87.31, 98];

function spinStars(group: Group, now: number) {
  group.children.forEach((star, i) => {
    const a = now / 240 + (i * Math.PI * 2) / 3;
    star.position.set(Math.cos(a) * 0.32, Math.sin(now / 140 + i) * 0.04, Math.sin(a) * 0.32);
    star.rotation.y = a * 2;
  });
}

// Un paso: sube a la pose con un rebote y la sostiene. `k` va de 0 a 1 durante el paso.
function strike(chibi: Chibi, move: Move, k: number) {
  const h = chibi.height / chibi.root.scale.y;
  const hit = Math.min(1, k / 0.25);
  chibi.root.position.y += Math.sin(hit * Math.PI) * 0.05 * chibi.height;
  if (move === 'up') {
    chibi.arm('Left', -70 * hit, -10, 10);
    chibi.arm('Right', -70 * hit, -10, 10);
    chibi.turn('Head', -15 * hit);
    chibi.root.position.y += 0.06 * hit * chibi.height * (1 - k);
  } else if (move === 'down') {
    chibi.dropHips(0.14 * h * hit);
    chibi.turn('LeftUpperLeg', -35 * hit);
    chibi.turn('RightUpperLeg', -35 * hit);
    chibi.turn('LeftLowerLeg', 60 * hit);
    chibi.turn('RightLowerLeg', 60 * hit);
    chibi.arm('Left', 60, -40 * hit, 30);
    chibi.arm('Right', 60, -40 * hit, 30);
    chibi.turn('Spine', 20 * hit);
    chibi.turn('Head', 15 * hit);
  } else {
    // De frente a la cámara: la izquierda de la pantalla es su brazo derecho.
    const [out, hip] = move === 'left' ? (['Right', 'Left'] as const) : (['Left', 'Right'] as const);
    chibi.arm(out, 70 - 70 * hit, 0, 5);
    chibi.arm(hip, 55, 20, 90);
    chibi.root.rotation.z = (move === 'left' ? 0.16 : -0.16) * hit;
    chibi.turn('Head', 0, (move === 'left' ? -25 : 25) * hit, 0);
  }
}

// Tropiezo: se va hacia adelante, agita los brazos y se recompone.
function stumble(chibi: Chibi, now: number, k: number) {
  const s = Math.sin(Math.min(1, k) * Math.PI);
  const flail = Math.sin(now / 40) * 30 * s;
  chibi.root.rotation.x = 0.35 * s;
  chibi.root.rotation.z = Math.sin(now / 70) * 0.1 * s;
  chibi.arm('Left', 10, flail - 30, 20);
  chibi.arm('Right', 10, -flail - 30, 20);
  chibi.turn('Head', 15 * s, 0, 0);
}

// Todavía no llegó cómo le fue al otro (por red): se queda mirando, sin saber qué sigue.
function confused(chibi: Chibi, now: number) {
  chibi.arm('Left', 40, -20, 70);
  chibi.arm('Right', 40, -20, 70);
  chibi.turn('Head', 0, Math.sin(now / 250) * 25, 12);
}

type HudProps = {
  ctx: MinigameContext;
  timeline: SimonTimeline;
  views: React.RefObject<[View, View]>;
  onPress: (seat: Seat, move: Move) => void;
};

function Hud({ ctx, timeline, views, onPress }: HudProps) {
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
  const rounds = timeline.rounds;
  const { round, phase } = phaseAt(rounds, t);
  const pair = ctx.local.length === 2;
  const out = ([0, 1] as const).map((seat) => views.current[seat].outAt !== null && t >= views.current[seat].outAt!);
  const length = round.moves.length;
  const ended = ctx.outcome() !== null || ctx.stopped();

  // La pizarra: muestra la secuencia completa y resalta el paso que va; mientras se marca, se tapa.
  const isNew = (i: number) => round.index > 0 && i === length - 1;
  let board: React.ReactNode = null;
  if (t < 0) board = <div style={boardHint}>Mira la pizarra y al profe, y repite los pasos</div>;
  else if (phase === 'intro')
    board = (
      <>
        <div style={boardTitle}>
          Ronda {round.index + 1} de {rounds.length}
        </div>
        <div style={boardHint}>{round.index === 0 ? `${length} pasos · ¡mira bien!` : `${length} pasos · uno nuevo al final ✦`}</div>
      </>
    );
  else if (phase === 'show' || phase === 'turn') {
    const i = phase === 'show' ? Math.floor((t - round.showAt) / round.showStep) : -1;
    board = (
      <>
        <div style={boardLabel}>
          Ronda {round.index + 1} · {phase === 'show' ? 'memoriza' : '¡listos!'}
        </div>
        <Sequence moves={round.moves} highlight={i} hidden={false} isNew={isNew} />
      </>
    );
  } else if (phase === 'input') {
    const left = round.inputEnd - t;
    board = (
      <>
        <div style={boardLabel}>¡Tu turno! De memoria</div>
        <Sequence moves={round.moves} highlight={-1} hidden isNew={() => false} />
        <div style={timerTrack}>
          <div style={{ ...timerFill, width: `${(left / (round.inputEnd - round.inputAt)) * 100}%`, background: left < 2 ? '#ff8a9a' : PALETTE.candle }} />
        </div>
      </>
    );
  } else if (phase === 'dance') {
    const step = Math.floor((t - round.danceAt) / SIMON.beat);
    board = (
      <>
        <div style={boardLabel}>¡A bailar con el profe!</div>
        <Sequence moves={round.moves} highlight={step} hidden={false} isNew={() => false} />
      </>
    );
  } else if (phase === 'hammer') board = <div style={boardTitle}>{round.hits[0] + round.hits[1] > 0 ? '¡Martillazos!' : '¡Muy bien!'}</div>;
  else board = <div style={boardTitle}>¡Fin!</div>;

  return (
    <>
      <style>{PAD_CSS}</style>
      {!ended && <div style={boardStyle}>{board}</div>}
      {([0, 1] as const).map((seat) => {
        const view = views.current[seat];
        const local = ctx.local.includes(seat);
        const r = view.results[round.index];
        return (
          <div key={seat} style={panel(seat)}>
            <div style={panelName}>{name(seat)}</div>
            <div style={heartsRow}>
              {Array.from({ length: SIMON.lives }, (_, i) => (
                <span key={i} style={{ opacity: i < view.lives ? 1 : 0.18, display: 'inline-block', transform: i < view.lives ? 'none' : 'scale(0.8)' }}>
                  ♥
                </span>
              ))}
            </div>
            {!local && phase === 'input' && r && !out[seat] && <div style={panelNote}>{r.entered >= length ? '¡listo!' : `marcando ${r.entered}/${length}`}</div>}
          </div>
        );
      })}
      <div style={padsRow(ended)}>
        {ctx.local.map((seat) => {
          const r = views.current[seat].results[round.index];
          const active = phase === 'input' && !out[seat] && !!r && r.entered < length;
          return (
            <div key={seat} style={padColumn}>
              <Dots total={length} filled={phase === 'input' && r ? r.entered : 0} visible={phase === 'input'} />
              <Pad small={pair} active={active} label={pair ? name(seat) : null} onPress={(move) => onPress(seat, move)} />
            </div>
          );
        })}
      </div>
    </>
  );
}

// Cuántos pasos lleva marcados (sin decir si están bien).
function Dots({ total, filled, visible }: { total: number; filled: number; visible: boolean }) {
  return (
    <div style={{ ...dotsRow, visibility: visible ? 'visible' : 'hidden' }}>
      {Array.from({ length: total }, (_, i) => (
        <span key={i} style={{ ...dot, background: i < filled ? '#8fe3a1' : alpha(PALETTE.pink, 0.25), transform: i < filled ? 'scale(1.15)' : 'none' }} />
      ))}
    </div>
  );
}

// La secuencia completa en fichas. `highlight`: el paso que va (se agranda y se enciende; los demás, más tenues).
function Sequence({ moves, highlight, hidden, isNew }: { moves: Move[]; highlight: number; hidden: boolean; isNew: (i: number) => boolean }) {
  return (
    <div style={tilesRow}>
      {moves.map((move, i) => {
        const on = i === highlight;
        const dim = highlight >= 0 && !on;
        return (
          <span
            key={i}
            style={{
              ...tile,
              background: hidden ? alpha('#ffffff', 0.1) : on ? '#fff8ec' : alpha('#ffffff', dim ? 0.12 : 0.22),
              color: hidden ? alpha('#ffffff', 0.5) : on ? PALETTE.dusk : '#f4f1e8',
              transform: `scale(${on ? 1.2 : 1})`,
              outline: isNew(i) && !hidden ? `2px dashed ${PALETTE.candle}` : 'none',
              outlineOffset: 1,
            }}
          >
            {hidden ? '?' : <Arrow move={move} size={16} />}
          </span>
        );
      })}
    </div>
  );
}

// Una flecha de verdad (asta y punta), del color del texto, girada hacia su dirección.
function Arrow({ move, size }: { move: Move; size: number }) {
  return (
    <svg width={size} height={size} viewBox="0 0 24 24" style={{ display: 'block', transform: `rotate(${MOVE_STYLE[move].angle}deg)` }} aria-hidden>
      <path d="M12 3 L20 12 L15 12 L15 21 L9 21 L9 12 L4 12 Z" fill="currentColor" stroke="currentColor" strokeWidth="1.5" strokeLinejoin="round" />
    </svg>
  );
}

// Cruceta: cuatro botones en cruz; se hunden al tocarlos.
function Pad({ small, active, label, onPress }: { small: boolean; active: boolean; label: string | null; onPress: (move: Move) => void }) {
  const size = small ? 42 : 54;
  const place: Record<Move, CSSProperties> = {
    up: { gridColumn: 2, gridRow: 1 },
    left: { gridColumn: 1, gridRow: 2 },
    right: { gridColumn: 3, gridRow: 2 },
    down: { gridColumn: 2, gridRow: 3 },
  };
  return (
    <div style={{ display: 'grid', gridTemplateColumns: `repeat(3, ${size}px)`, gridTemplateRows: `repeat(3, ${size}px)`, gap: 3 }}>
      {(['up', 'left', 'right', 'down'] as const).map((move) => (
        <button
          key={move}
          className="simon-pad"
          aria-label={MOVE_STYLE[move].label}
          style={{ ...padButton(active, size), ...place[move] }}
          onPointerDown={(event) => {
            event.preventDefault();
            onPress(move);
          }}
          onContextMenu={(event) => event.preventDefault()}
        >
          <Arrow move={move} size={size * 0.5} />
        </button>
      ))}
      {label && <div style={{ gridColumn: 2, gridRow: 2, alignSelf: 'center', textAlign: 'center', font: `600 10px ${SANS}`, color: COLORS.muted }}>{label}</div>}
    </div>
  );
}

const PAD_CSS = `.simon-pad { transition: transform 70ms ease-out, filter 70ms; } .simon-pad:active { transform: scale(0.88) translateY(2px); filter: brightness(1.15); box-shadow: none !important; }`;

const labelStack: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', pointerEvents: 'none' };
const popupStyle: CSSProperties = {
  font: `italic 800 15px ${SERIF}`,
  whiteSpace: 'nowrap',
  opacity: 0,
  height: 20,
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 10px ${alpha(PALETTE.dusk, 0.6)}`,
  pointerEvents: 'none',
};
const marksStyle: CSSProperties = {
  font: `900 17px ${SANS}`,
  color: '#ff5a6e',
  letterSpacing: 1,
  whiteSpace: 'nowrap',
  minHeight: 20,
  textShadow: `0 1px 0 #ffffff, 0 2px 6px ${alpha(PALETTE.dusk, 0.5)}`,
  pointerEvents: 'none',
};

const boardStyle: CSSProperties = {
  position: 'fixed',
  left: '50%',
  top: 'max(92px, calc(env(safe-area-inset-top) + 84px))',
  transform: 'translateX(-50%)',
  zIndex: 2,
  width: 244,
  minHeight: 66,
  padding: '7px 10px',
  borderRadius: 14,
  background: alpha('#2f4a3a', 0.92),
  border: `3px solid #a9825f`,
  boxShadow: `0 6px 18px ${alpha(PALETTE.dusk, 0.35)}`,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 5,
  color: '#f4f1e8',
  pointerEvents: 'none',
};
const boardTitle: CSSProperties = { font: `italic 800 19px ${SERIF}`, textAlign: 'center' };
const boardHint: CSSProperties = { font: `600 11px ${SANS}`, textAlign: 'center', opacity: 0.85 };
const boardLabel: CSSProperties = { font: `italic 700 13px ${SERIF}`, textAlign: 'center', opacity: 0.9 };
const tilesRow: CSSProperties = { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 4, maxWidth: 224 };
const tile: CSSProperties = {
  width: 24,
  height: 24,
  borderRadius: 7,
  display: 'flex',
  alignItems: 'center',
  justifyContent: 'center',
  font: `13px ${SANS}`,
  transition: 'transform 90ms ease-out, background 90ms',
};
const timerTrack: CSSProperties = { width: '100%', height: 6, borderRadius: 3, background: alpha('#ffffff', 0.15), overflow: 'hidden' };
const timerFill: CSSProperties = { height: '100%', borderRadius: 3 };
const dotsRow: CSSProperties = { display: 'flex', gap: 4, justifyContent: 'center', flexWrap: 'wrap', maxWidth: 170 };
const dot: CSSProperties = { width: 8, height: 8, borderRadius: '50%', transition: 'transform 90ms' };

const panel = (seat: Seat): CSSProperties => ({
  position: 'fixed',
  top: 'max(48px, calc(env(safe-area-inset-top) + 40px))',
  [seat === 0 ? 'left' : 'right']: 10,
  zIndex: 2,
  minWidth: 84,
  padding: '5px 9px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.6),
  border: `1px solid ${COLORS.line}`,
  textAlign: seat === 0 ? 'left' : 'right',
  pointerEvents: 'none',
});
const panelName: CSSProperties = { font: `600 11px ${SANS}`, color: COLORS.muted };
const heartsRow: CSSProperties = { font: `13px ${SANS}`, color: '#ff6f8e', letterSpacing: 1, lineHeight: 1.2 };
const panelNote: CSSProperties = { font: `600 10px ${SANS}`, color: PALETTE.pink, marginTop: 1 };

const padsRow = (ended: boolean): CSSProperties => ({
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(14px, env(safe-area-inset-bottom))',
  zIndex: 2,
  display: 'flex',
  justifyContent: 'center',
  alignItems: 'flex-end',
  gap: 18,
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
  opacity: ended ? 0 : 1,
  transition: 'opacity 300ms',
});
const padColumn: CSSProperties = { display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6 };

const padButton = (active: boolean, size: number): CSSProperties => ({
  width: size,
  height: size,
  borderRadius: size * 0.3,
  border: 'none',
  padding: 0,
  display: 'grid',
  placeItems: 'center',
  color: active ? PALETTE.dusk : alpha(PALETTE.pink, 0.5),
  background: active ? '#fff8ec' : alpha(PALETTE.dusk, 0.5),
  boxShadow: active ? `0 3px 0 ${alpha(PALETTE.dusk, 0.35)}` : 'none',
  touchAction: 'none',
});
