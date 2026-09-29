import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import {
  BoxGeometry,
  CircleGeometry,
  ConeGeometry,
  CylinderGeometry,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  OctahedronGeometry,
  RingGeometry,
  TorusGeometry,
  Vector3,
  type Material,
  type PerspectiveCamera,
} from 'three';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import {
  HIT_COST,
  MANA_MAX,
  Mage,
  impactOf,
  remoteOutcome,
  rockFinish,
  rockProgress,
  rockSchedule,
  type Outcome,
  type Throw,
} from '@shared/minigames/rock.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import type { MinigameContext } from '../types';

// Los dos sobre sus pedestales, de espaldas a la cámara en tres cuartos, mirando al volcán.
const PLAYER_X: readonly [number, number] = [-0.9, 0.9];
const PEDESTAL_TOP = 0.3;
const FACING: readonly [number, number] = [2.55, -2.55];
const CHIBI_SCALE = 0.72;
const CRATER = new Vector3(0, 4.6, -8);
const ARC = 3.2;
const VISIBLE_WIDTH = 3.3;
const REPORT_EVERY_MS = 100;
// Después del impacto, cuánto se ve lo que pasa con la roca (rebota o se rompe).
const AFTERMATH = 0.7;
// Cuánto antes del lanzamiento el volcán se prepara (entrecierra los ojos y se encoge).
const WINDUP = 0.45;

// Nubes detrás del volcán.
const CLOUDS = { x: [-18, 18], y: [6, 13], z: [-28, -16], count: 10 } as const;

const PALETTE_3D = {
  ground: '#6d5868',
  pedestal: '#5a4a6e',
  volcano: '#5b3f4f',
  volcanoDark: '#46303f',
  lava: '#ff8a3d',
  rock: '#8a7f92',
  boulder: '#6e6477',
  mana: '#a58bff',
  wand: '#6b4a3a',
  gold: '#e8b53a',
  spark: '#ffd66b',
  star: '#ffe27a',
  smoke: '#b8a9c4',
  hats: ['#4f3d68', '#b5596a'] as const,
  runes: ['#9d84ff', '#ff8fb6'] as const,
};

const KEYS: Record<Seat, string[]> = { 0: ['Space', 'KeyW', 'KeyS'], 1: ['ArrowUp', 'Enter', 'ArrowDown'] };

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];

// Lo que la pantalla necesita saber de cada uno, local o remoto: lo lee el HUD diez veces por segundo.
type View = { mana: number; gold: boolean; dead: boolean };
// Por debajo de esto la barra de maná avisa.
const LOW_MANA = 25;

export function RockGame({ ctx }: { ctx: MinigameContext }) {
  const schedule = useMemo(() => rockSchedule(ctx.seed), [ctx.seed]);
  // Solo en desarrollo: los lanzamientos a mano, para probar el juego con un script desde la consola.
  if (import.meta.env.DEV) (window as unknown as { __rock: unknown }).__rock = { schedule, now: ctx.now };
  const mages = useMemo(() => {
    const pair = [new Mage(schedule), new Mage(schedule)] as const;
    // Si se entra a una partida ya empezada (recargó), se sigue desde lo último que se había mandado.
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!, ctx.now());
    return pair;
  }, [schedule, ctx]);
  const views = useRef<[View, View]>([
    { mana: MANA_MAX, gold: false, dead: false },
    { mana: MANA_MAX, gold: false, dead: false },
  ]);
  // Cuándo se pulsó (para el destello dorado) o se quiso sin maná.
  const presses = useRef<[number, number]>([-1e9, -1e9]);
  const fizzles = useRef<[number, number]>([-1e9, -1e9]);
  const reported = useRef<[boolean, boolean]>([false, false]);

  const finish = (seat: Seat) => {
    if (reported.current[seat]) return;
    reported.current[seat] = true;
    ctx.finish(seat, rockFinish(mages[seat]));
  };
  // Mantener = oro; soltar = normal al instante.
  const press = (seat: Seat) => {
    if (!ctx.local.includes(seat)) return;
    const mage = mages[seat];
    const t = ctx.now();
    if (mage.done || t < 0) return;
    const was = mage.isGold(t);
    if (mage.hold(t)) {
      if (!was) {
        presses.current[seat] = performance.now();
        ctx.sfx.ding();
      }
    } else {
      fizzles.current[seat] = performance.now();
      ctx.sfx.fizzle();
    }
  };
  const release = (seat: Seat) => {
    if (!ctx.local.includes(seat)) return;
    mages[seat].release(Math.max(0, ctx.now()));
  };
  const handlers = useRef({ press, release });
  handlers.current = { press, release };
  const finishRef = useRef(finish);
  finishRef.current = finish;

  useEffect(() => {
    const seatFor = (code: string) => ctx.local.find((seat) => (ctx.local.length === 1 ? [...KEYS[0], ...KEYS[1]] : KEYS[seat]).includes(code));
    const down = (event: KeyboardEvent) => {
      const seat = seatFor(event.code);
      if (seat === undefined) return;
      event.preventDefault();
      if (!event.repeat) handlers.current.press(seat);
    };
    const up = (event: KeyboardEvent) => {
      const seat = seatFor(event.code);
      if (seat !== undefined) handlers.current.release(seat);
    };
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
    };
  }, [ctx]);

  // Tope de tiempo, o el otro ya cayó: se termina con lo que haya.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (ctx.now() < ctx.limitSeconds && !ctx.stopped()) return;
      for (const seat of ctx.local) {
        mages[seat].end(ctx.now());
        finishRef.current(seat);
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [ctx, mages]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 45, near: 0.1, far: 80, position: [0, 1.8, 5] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <RockScene ctx={ctx} mages={mages} schedule={schedule} views={views} presses={presses} onDead={(seat) => finishRef.current(seat)} />
        </Suspense>
      </Canvas>
      <Hud ctx={ctx} views={views} fizzles={fizzles} onPress={(seat) => handlers.current.press(seat)} onRelease={(seat) => handlers.current.release(seat)} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  mages: readonly [Mage, Mage];
  schedule: Throw[];
  views: React.RefObject<[View, View]>;
  presses: React.RefObject<[number, number]>;
  onDead: (seat: Seat) => void;
};

type Resolved = { outcome: Outcome; at: number };
type Particle = { mesh: Mesh; v: Vector3; life: number; max: number; spin: number; grow: number };

function RockScene({ ctx, mages, schedule, views, presses, onDead }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);

  const mats = useMemo(
    () => ({
      ground: new MeshLambertMaterial({ color: PALETTE_3D.ground, flatShading: true }),
      pedestal: new MeshLambertMaterial({ color: PALETTE_3D.pedestal, flatShading: true }),
      volcano: new MeshLambertMaterial({ color: PALETTE_3D.volcano, flatShading: true }),
      volcanoDark: new MeshLambertMaterial({ color: PALETTE_3D.volcanoDark, flatShading: true }),
      lava: new MeshBasicMaterial({ color: PALETTE_3D.lava }),
      white: new MeshBasicMaterial({ color: '#f6eef8' }),
      black: new MeshBasicMaterial({ color: '#1a1424' }),
      rock: new MeshLambertMaterial({ color: PALETTE_3D.rock, flatShading: true }),
      boulder: new MeshLambertMaterial({ color: PALETTE_3D.boulder, flatShading: true }),
      mana: new MeshBasicMaterial({ color: PALETTE_3D.mana }),
      wand: new MeshLambertMaterial({ color: PALETTE_3D.wand, flatShading: true }),
      tips: PALETTE_3D.runes.map((c) => new MeshBasicMaterial({ color: c })),
      gold: new MeshPhongMaterial({ color: PALETTE_3D.gold, specular: '#fff3b0', shininess: 70, emissive: '#5a3a00', flatShading: true }),
      spark: new MeshBasicMaterial({ color: PALETTE_3D.spark }),
      star: new MeshBasicMaterial({ color: PALETTE_3D.star }),
      smoke: new MeshLambertMaterial({ color: PALETTE_3D.smoke, transparent: true, opacity: 0.7, flatShading: true }),
      runes: PALETTE_3D.runes.map((c) => new MeshBasicMaterial({ color: c, transparent: true, opacity: 0.8 })),
      hats: PALETTE_3D.hats.map((c) => new MeshLambertMaterial({ color: c, flatShading: true })),
      band: new MeshLambertMaterial({ color: PALETTE_3D.gold, flatShading: true }),
      marker: new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.5, depthWrite: false }),
    }),
    [],
  );

  // Proyectiles: uno por lanzamiento y por jugador (son pocos, low-poly).
  const projectiles = useMemo(() => {
    const rockGeo = new IcosahedronGeometry(0.16, 0);
    const boulderGeo = new IcosahedronGeometry(0.28, 0);
    return ([0, 1] as const).map(() =>
      schedule.map((t) => {
        const mesh = new Mesh(t.kind === 'boulder' ? boulderGeo : rockGeo, t.kind === 'boulder' ? mats.boulder : mats.rock);
        mesh.visible = false;
        return mesh;
      }),
    );
  }, [schedule, mats]);

  // Aviso en el suelo: un anillo que se cierra y se pone rojo justo cuando hay que convertirse.
  const markers = useMemo(() => {
    const geo = new RingGeometry(0.28, 0.36, 24).rotateX(-Math.PI / 2);
    return ([0, 1] as const).map((seat) => {
      const mesh = new Mesh(geo, mats.marker.clone());
      mesh.position.set(PLAYER_X[seat], PEDESTAL_TOP + 0.01, 0);
      return mesh;
    });
  }, [mats]);

  const particles = useMemo(() => {
    const group = new Group();
    const sparkGeo = new OctahedronGeometry(0.05, 0);
    const smokeGeo = new IcosahedronGeometry(0.3, 0);
    const pool = (count: number, geo: typeof sparkGeo, material: Material) =>
      Array.from({ length: count }, (): Particle => {
        const mesh = new Mesh(geo, material);
        mesh.visible = false;
        group.add(mesh);
        return { mesh, v: new Vector3(), life: 0, max: 1, spin: 0, grow: 0 };
      });
    // Esquirlas de roca: la que choca contra el oro se rompe en pedacitos.
    const shardGeo = new IcosahedronGeometry(0.075, 0);
    return {
      group,
      sparks: pool(40, sparkGeo, mats.spark),
      mana: pool(40, sparkGeo, mats.mana),
      shards: pool(40, shardGeo, mats.rock),
      smoke: pool(12, smokeGeo, mats.smoke),
    };
  }, [mats]);

  const volcano = useMemo(() => makeVolcano(mats), [mats]);
  const hats = useMemo(() => chibis.map((_, seat) => makeHat(mats.hats[seat], mats.band)), [chibis, mats]);
  const wands = useMemo(() => chibis.map((_, seat) => makeWand(mats.wand, mats.tips[seat])), [chibis, mats]);
  const dizzy = useMemo(
    () =>
      chibis.map(() => {
        const group = new Group();
        const geo = new OctahedronGeometry(0.06, 0);
        for (let i = 0; i < 3; i++) group.add(new Mesh(geo, mats.star));
        group.visible = false;
        return group;
      }),
    [chibis, mats],
  );
  const popups = useRef<(HTMLDivElement | null)[]>([null, null]);
  // La estrellita del sombrero de cada uno: ahí apunta el volcán (la cabeza es lo que hay que proteger)
  // y ahí se rompen las rocas contra el oro.
  const tips = useMemo(() => [new Vector3(), new Vector3()] as const, []);
  const tipOf = (seat: Seat) => {
    chibis[seat].root.updateMatrixWorld(true);
    return hats[seat].children[3].getWorldPosition(tips[seat]);
  };

  const resolved = useRef<Map<number, Resolved>[]>([new Map(), new Map()]);
  const hitAt = useRef<[number, number]>([-1e9, -1e9]);
  const twinkles = useRef<[number, number]>([0, 0]);
  const deadSince = useRef<[number | null, number | null]>([null, null]);
  const rumbled = useRef(-1);
  const shake = useRef(0);
  const lastReport = useRef(0);
  const frames = useRef(0);

  useEffect(() => {
    chibis.forEach((chibi, seat) => {
      chibi.root.position.set(PLAYER_X[seat], PEDESTAL_TOP, 0);
      chibi.root.rotation.y = FACING[seat];
      const head = chibi.headLocal(new Vector3());
      const h = chibi.height / CHIBI_SCALE;
      hats[seat].scale.setScalar(h);
      hats[seat].position.set(0, 0.86 * h - head.y, -0.02 * h);
      hats[seat].rotation.z = seat === 0 ? 0.12 : -0.12;
      chibi.bones.Head.add(hats[seat]);
      dizzy[seat].position.set(0, 1.05 * h, 0);
      chibi.root.add(dizzy[seat]);
      wands[seat].group.scale.setScalar(h);
      chibi.root.add(wands[seat].group);
      chibi.root.updateMatrixWorld(true);
      hats[seat].children[3].getWorldPosition(tips[seat]);
    });
  }, [chibis, hats, dizzy, wands, tips]);

  const popup = (seat: Seat, text: string, color: string, big = false) => {
    const node = popups.current[seat];
    if (!node) return;
    node.textContent = text;
    node.style.color = color;
    node.style.fontSize = big ? '24px' : '18px';
    node.animate(
      [
        { opacity: 0, transform: 'translateY(10px) scale(0.6)' },
        { opacity: 1, transform: 'translateY(-6px) scale(1.15)', offset: 0.2 },
        { opacity: 1, transform: 'translateY(-14px) scale(1)', offset: 0.7 },
        { opacity: 0, transform: 'translateY(-30px) scale(0.95)' },
      ],
      { duration: 900, easing: 'ease-out' },
    );
  };

  const burst = (pool: Particle[], at: Vector3, count: number, speed: number, life: number, up = 1.5) => {
    let n = 0;
    for (const p of pool) {
      if (p.life > 0) continue;
      p.mesh.position.copy(at);
      p.v.set((Math.random() - 0.5) * speed, up + Math.random() * speed * 0.6, (Math.random() - 0.5) * speed * 0.6);
      p.life = p.max = life;
      p.spin = (Math.random() - 0.5) * 12;
      p.grow = 0;
      p.mesh.scale.setScalar(1);
      p.mesh.visible = true;
      if (++n >= count) break;
    }
  };

  const puff = (at: Vector3) => {
    for (const p of particles.smoke) {
      if (p.life > 0) continue;
      p.mesh.position.copy(at).add(new Vector3((Math.random() - 0.5) * 0.6, 0, (Math.random() - 0.5) * 0.6));
      p.v.set((Math.random() - 0.5) * 0.4, 1 + Math.random() * 0.6, 0);
      p.life = p.max = 1.6;
      p.spin = (Math.random() - 0.5) * 2;
      p.grow = 1.2;
      p.mesh.scale.setScalar(0.5);
      p.mesh.visible = true;
      return;
    }
  };

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const t = ctx.now();
    // Alguien perdió: el volcán deja de tirar y ya no se resuelve nada más; solo queda el festejo.
    const over = ctx.outcome() !== null || ctx.stopped();

    // Los propios: se resuelven los impactos que ya llegaron.
    for (const seat of ctx.local) {
      const mage = mages[seat];
      for (const impact of over ? [] : mage.update(t)) {
        resolved.current[seat].set(impact.index, { outcome: impact.outcome, at: now });
        react(seat, impact.outcome, impact.throw, true);
      }
      views.current[seat] = { mana: mage.mana, gold: mage.isGold(t), dead: mage.deadAt !== null };
      if (mage.deadAt !== null) onDead(seat);
    }
    // Los del otro: su resultado llega por red, con retraso.
    for (const seat of [0, 1] as const) {
      if (ctx.local.includes(seat)) continue;
      const data = ctx.remote.data[seat];
      if (!data) continue;
      const [mana, gold, deadAt, count, bits] = data;
      views.current[seat] = { mana, gold: gold === 1, dead: deadAt >= 0 };
      for (let index = Math.max(0, count - 20); index < count; index++) {
        if (resolved.current[seat].has(index)) continue;
        const outcome = remoteOutcome(index, count, bits);
        if (!outcome) continue;
        resolved.current[seat].set(index, { outcome, at: now });
        react(seat, outcome, schedule[index], false);
      }
      chibis[seat].setGhost(ctx.remote.stale(seat) && !views.current[seat].dead ? 1 : 0);
    }

    // El volcán: se prepara antes de cada lanzamiento y escupe.
    const upcoming = schedule.find((s) => s.at > t - 0.05 && s.at - t < WINDUP);
    const windup = upcoming ? 1 - Math.max(0, upcoming.at - t) / WINDUP : 0;
    const justThrown = over ? -1 : schedule.findIndex((s) => s.at <= t && s.at > t - 0.25);
    if (justThrown >= 0 && justThrown !== rumbled.current && t > 0) {
      rumbled.current = justThrown;
      ctx.sfx.rumble();
      for (let i = 0; i < 3; i++) puff(CRATER);
    }
    const spit = justThrown >= 0 ? 1 - (t - schedule[justThrown].at) / 0.25 : 0;
    animateVolcano(volcano, windup, spit, now, projectiles, t, schedule);

    for (const seat of [0, 1] as const) {
      // Van a la cabeza: a la estrellita del sombrero (del cuadro anterior; se mueve poco).
      const target = tips[seat];
      let next: { index: number; u: number } | null = null;
      schedule.forEach((thrown, index) => {
        const mesh = projectiles[seat][index];
        const impact = impactOf(thrown);
        const info = resolved.current[seat].get(index);
        const u = (t - thrown.at) / thrown.flight;
        if (t < thrown.at || over) {
          mesh.visible = false;
          return;
        }
        if (!info) {
          // En camino (o esperando a saber cómo le fue al otro).
          const k = Math.min(u, 1);
          mesh.visible = true;
          mesh.position.lerpVectors(CRATER, target, k);
          mesh.position.y += ARC * 4 * k * (1 - k);
          mesh.rotation.x += dt * 6;
          mesh.rotation.z += dt * 4;
          if (u >= 1) mesh.position.x += Math.sin(now / 40) * 0.02;
          if (u < 1 && (!next || impact < impactOf(schedule[next.index]))) next = { index, u };
          return;
        }
        const p = (now - info.at) / 1000;
        if (p > AFTERMATH) {
          mesh.visible = false;
          return;
        }
        mesh.visible = true;
        const away = seat === 0 ? -1 : 1;
        if (info.outcome === 'blocked') {
          // Se rompió contra el oro: solo quedan las esquirlas.
          mesh.visible = false;
        } else {
          // Le rebota en la cabeza y se cae.
          mesh.position.set(target.x + away * 0.45 * p, Math.max(PEDESTAL_TOP + 0.1, target.y + 1.4 * p - 6 * p * p), target.z + 0.3);
          mesh.scale.setScalar(Math.max(0.01, 1 - p / AFTERMATH));
        }
      });

      // El anillo del suelo marca la próxima llegada: se cierra y se enciende en rojo al final.
      const marker = markers[seat];
      const nextThrow = next as { index: number; u: number } | null;
      if (nextThrow && !views.current[seat].dead && !over) {
        const { u } = nextThrow;
        marker.visible = true;
        marker.scale.setScalar(2.2 - 1.4 * u);
        const material = marker.material as MeshBasicMaterial;
        material.color.set(u > 0.72 ? '#ff5a5a' : '#ffffff');
        material.opacity = 0.25 + 0.6 * u;
      } else {
        marker.visible = false;
      }

      poseMage(seat, now, t);
      holdWand(seat, now, dt);
      tipOf(seat);
    }

    for (const pool of [particles.sparks, particles.mana, particles.shards, particles.smoke]) {
      for (const p of pool) {
        if (p.life <= 0) continue;
        p.life -= dt;
        if (p.grow === 0) p.v.y -= 7 * dt;
        p.mesh.position.addScaledVector(p.v, dt);
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.y += p.spin * dt;
        if (p.grow > 0) p.mesh.scale.setScalar(0.5 + p.grow * (1 - p.life / p.max));
        else p.mesh.scale.setScalar(Math.max(0.05, p.life / p.max));
        if (p.life <= 0) p.mesh.visible = false;
      }
    }

    if (now - lastReport.current > REPORT_EVERY_MS) {
      lastReport.current = now;
      for (const seat of ctx.local) {
        ctx.report(seat, rockProgress(mages[seat], t));
      }
    }

    // Cámara: detrás de los dos, mirando al volcán; tiembla cuando a uno le pegan.
    const aspect = size.width / Math.max(1, size.height);
    const distance = Math.max(4.6, VISIBLE_WIDTH / 2 / (Math.tan((camera.fov * Math.PI) / 360) * aspect));
    shake.current = Math.max(0, shake.current - dt * 3);
    const s = shake.current * shake.current * 0.12;
    camera.position.set((Math.random() - 0.5) * s, 1.6 + (Math.random() - 0.5) * s, distance);
    camera.lookAt(0, 1.9, -4);
  });

  function react(seat: Seat, outcome: Outcome, thrown: Throw, local: boolean) {
    const at = tipOf(seat).clone();
    const now = performance.now();
    if (outcome === 'blocked') {
      // La roca se hace pedazos contra la estrellita dorada.
      const boulder = thrown.kind === 'boulder';
      burst(particles.shards, at, boulder ? 18 : 12, boulder ? 3.8 : 3.2, 0.9, 1.6);
      burst(particles.sparks, at, 10, 3, 0.5);
      popup(seat, '¡CLANG!', PALETTE_3D.spark, thrown.kind === 'boulder');
      if (local) ctx.sfx.clang();
    } else {
      // El golpe le arranca maná: se le escapan cristalitos violetas.
      hitAt.current[seat] = now;
      const boulder = thrown.kind === 'boulder';
      burst(particles.mana, at, boulder ? 18 : 10, boulder ? 3.4 : 2.6, 0.8, 1.8);
      popup(seat, `${boulder ? '¡¡AUCH!!' : '¡Auch!'} −${HIT_COST[thrown.kind]} ✦`, '#ff8a9a', boulder);
      if (local) {
        ctx.sfx.bonk();
        ctx.sfx.drain();
        shake.current = boulder ? 1.3 : 1;
      }
    }
  }

  // La varita va en la mano de adentro (Él la derecha, Ella la izquierda), para que se vea. Se acomoda a mano cada cuadro (no cuelga del hueso) para que apunte
  // hacia donde tiene sentido en cada pose, sin depender de cómo están orientados los huesos del modelo.
  function holdWand(seat: Seat, now: number, dt: number) {
    const chibi = chibis[seat];
    const view = views.current[seat];
    const wand = wands[seat];
    chibi.root.updateMatrixWorld(true);
    chibi.root.worldToLocal(chibi.bones[`${WAND_HAND[seat]}Hand`].getWorldPosition(wand.group.position));
    const bob = Math.sin(now / 280 + seat);
    const sinceHit = (now - hitAt.current[seat]) / 1000;
    // Adelante es +Z del modelo; la mano derecha queda hacia -X (en Ella, espejado).
    const outcome = ctx.outcome();
    const won = outcome?.complete && (outcome.winner === seat || outcome.winner === null);
    if (won) aim.set(-0.3 + Math.sin(now / 150) * 0.4, 1, 0.2);
    else if (view.dead) aim.set(-1, -0.2, 0.3);
    else if (view.gold) aim.set(0.15, 1, 0.1);
    else if (sinceHit < 0.7) aim.set(-0.6 + Math.sin(now / 45) * 0.5, 0.5, 0.3);
    else aim.set(-0.15, 0.75 + bob * 0.05, 0.7);
    if (seat === 1) aim.x = -aim.x;
    wand.group.quaternion.setFromUnitVectors(UP, aim.normalize());
    // La punta brilla: late despacio, gira rápido en oro y se apaga sin maná.
    const glow = view.dead ? 0.5 : view.gold ? 1.5 + 0.2 * Math.sin(now / 50) : 1 + 0.12 * Math.sin(now / 200);
    wand.tip.scale.setScalar(glow);
    wand.tip.rotation.y += dt * (view.gold ? 12 : 2);
    (wand.tip.material as MeshBasicMaterial).color.set(view.dead ? '#6c6478' : PALETTE_3D.runes[seat]);
    // Unas chispitas caen de la punta de vez en cuando; al transformarse, un chorro.
    wand.tip.getWorldPosition(tipWorld);
    const sincePress = (now - presses.current[seat]) / 1000;
    if (sincePress < 0.05 && twinkles.current[seat] < presses.current[seat]) {
      twinkles.current[seat] = now;
      burst(particles.sparks, tipWorld, 8, 2.2, 0.5, 1.2);
    } else if (!view.dead && !view.gold && now - twinkles.current[seat] > 450) {
      twinkles.current[seat] = now;
      burst(particles.mana, tipWorld, 1, 0.3, 0.6, 0.2);
    }
  }

  function poseMage(seat: Seat, now: number, t: number) {
    const chibi = chibis[seat];
    const view = views.current[seat];
    const sinceHit = (now - hitAt.current[seat]) / 1000;
    const sincePress = (now - presses.current[seat]) / 1000;
    chibi.reset();
    chibi.root.position.y = PEDESTAL_TOP;
    chibi.root.rotation.x = 0;
    chibi.root.scale.setScalar(CHIBI_SCALE);

    // Con el resultado: el que ganó baila con la varita en alto (aunque haya caído, se levanta a festejar).
    const outcome = ctx.outcome();
    if (outcome?.complete && (outcome.winner === seat || outcome.winner === null)) {
      chibi.setSkin(null);
      chibi.root.position.y = PEDESTAL_TOP + chibi.celebrate(now);
      spinDizzy(seat, now, false);
      return;
    }
    if (outcome?.complete && !view.dead) {
      chibi.setSkin(null);
      chibi.sulk(now);
      spinDizzy(seat, now, false);
      return;
    }

    if (view.dead) {
      if (deadSince.current[seat] === null) {
        deadSince.current[seat] = now;
        popup(seat, '¡Sin maná!', PALETTE_3D.mana, true);
        if (ctx.local.includes(seat)) ctx.sfx.fizzle();
      }
      const k = Math.min(1, (now - deadSince.current[seat]!) / 400);
      chibi.setSkin(null);
      chibi.root.rotation.x = -k * 1.35;
      chibi.root.position.y = PEDESTAL_TOP + 0.08 * k;
      chibi.arm('Left', 20, 0, 10);
      chibi.arm('Right', 20, 0, 10);
      spinDizzy(seat, now, true);
      return;
    }

    if (view.gold) {
      // Estatua: brazos cruzados sobre la cabeza, agachado, con un «pop» al transformarse.
      chibi.setSkin(mats.gold);
      const pop = sincePress < 0.15 ? 1 + 0.18 * Math.sin((sincePress / 0.15) * Math.PI) : 1;
      chibi.root.scale.set(CHIBI_SCALE * pop, (CHIBI_SCALE / pop) * 0.98, CHIBI_SCALE * pop);
      chibi.arm('Left', -35, -35, 100);
      chibi.arm('Right', -35, -35, 100);
      chibi.turn('Spine', 14);
      chibi.turn('Head', 12);
      chibi.turn('LeftUpperLeg', -25);
      chibi.turn('RightUpperLeg', -25);
      chibi.turn('LeftLowerLeg', 45);
      chibi.turn('RightLowerLeg', 45);
      chibi.dropHips(0.05 * (chibi.height / CHIBI_SCALE));
      spinDizzy(seat, now, false);
      return;
    }

    chibi.setSkin(null);
    if (sinceHit < 0.7) {
      // Le pegaron: se echa atrás, agita los brazos y ve estrellitas.
      const k = 1 - sinceHit / 0.7;
      const flail = Math.sin(now / 45) * 25 * k;
      chibi.turn('Spine', -22 * k);
      chibi.turn('Head', -15 * k, Math.sin(now / 60) * 15 * k, 0);
      chibi.arm('Left', 10, flail, 30);
      chibi.arm('Right', 10, -flail, 30);
      chibi.root.position.y = PEDESTAL_TOP + 0.12 * Math.sin(Math.min(1, sinceHit / 0.25) * Math.PI);
      spinDizzy(seat, now, sinceHit < 1.2);
      return;
    }
    spinDizzy(seat, now, false);
    // Esperando: postura de mago, la varita en alto hacia el volcán, balanceándose al ritmo.
    const bob = Math.sin(now / 280 + seat);
    const [wandHand, freeHand] = seat === 0 ? (['Right', 'Left'] as const) : (['Left', 'Right'] as const);
    chibi.arm(freeHand, 55, -30 + bob * 4, 40);
    chibi.arm(wandHand, 35, -55 - bob * 4, 35);
    chibi.turn('Spine', 4 + bob * 2);
    chibi.turn('Head', -6, 0, bob * 3);
    chibi.dropHips(0.01 * (chibi.height / CHIBI_SCALE) * (1 + bob));
    if (t < 0) chibi.turn('Head', -10, Math.sin(now / 400) * 10, 0);
  }

  function spinDizzy(seat: Seat, now: number, on: boolean) {
    const group = dizzy[seat];
    group.visible = on;
    if (!on) return;
    group.children.forEach((star, i) => {
      const a = now / 250 + (i * Math.PI * 2) / 3;
      star.position.set(Math.cos(a) * 0.35, Math.sin(now / 150 + i) * 0.05, Math.sin(a) * 0.35);
      star.rotation.y = a * 2;
    });
  }

  return (
    <>
      <fog attach="fog" args={[DAY.horizon, 14, 40]} />
      <ambientLight intensity={1.6} color="#fff2f2" />
      <directionalLight position={[4, 8, 6]} intensity={2.6} color="#fff1d6" />
      <pointLight position={[CRATER.x, CRATER.y + 0.5, CRATER.z + 1]} intensity={30} distance={10} color={PALETTE_3D.lava} />

      <DaySky clouds={CLOUDS} />
      <mesh material={mats.ground} position={[0, -0.05, -6]} rotation={[-Math.PI / 2, 0, 0]}>
        <circleGeometry args={[18, 12]} />
      </mesh>
      {([0, 1] as const).map((seat) => (
        <group key={seat} position={[PLAYER_X[seat], 0, 0]}>
          <mesh material={mats.pedestal} position={[0, PEDESTAL_TOP / 2, 0]}>
            <cylinderGeometry args={[0.55, 0.65, PEDESTAL_TOP, 6]} />
          </mesh>
          <mesh material={mats.runes[seat]} position={[0, PEDESTAL_TOP + 0.005, 0]} rotation={[-Math.PI / 2, 0, 0]}>
            <ringGeometry args={[0.44, 0.5, 6]} />
          </mesh>
        </group>
      ))}
      <primitive object={volcano.group} />
      <primitive object={particles.group} />
      {markers.map((marker, seat) => (
        <primitive key={seat} object={marker} />
      ))}
      {projectiles.map((list, seat) => list.map((mesh, index) => <primitive key={`${seat}-${index}`} object={mesh} />))}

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

const UP = new Vector3(0, 1, 0);
const WAND_HAND = ['Right', 'Left'] as const;
const aim = new Vector3();
const tipWorld = new Vector3();

// Varita: palito de madera con un anillo dorado y una estrella del color de cada uno. Unidades: altura del chibi.
// Sale de la mano hacia +Y; el mango asoma un poco por detrás del puño.
function makeWand(wood: Material, tipMaterial: Material) {
  const group = new Group();
  const stick = new Mesh(new CylinderGeometry(0.014, 0.022, 0.42, 6), wood);
  stick.position.y = 0.13;
  const band = new Mesh(new CylinderGeometry(0.026, 0.026, 0.03, 6), new MeshBasicMaterial({ color: PALETTE_3D.gold }));
  band.position.y = 0.3;
  const tip = new Mesh(new OctahedronGeometry(0.055, 0), tipMaterial);
  tip.position.y = 0.36;
  tip.userData.keepMaterial = true;
  const halo = new Mesh(new OctahedronGeometry(0.09, 0), new MeshBasicMaterial({ color: '#ffffff', transparent: true, opacity: 0.25, depthWrite: false }));
  halo.userData.keepMaterial = true;
  tip.add(halo);
  group.add(stick, band, tip);
  return { group, tip };
}

// Sombrero de mago: cono con una banda dorada y una estrellita en la punta. Unidades: altura del chibi.
function makeHat(color: Material, band: Material) {
  const hat = new Group();
  const brim = new Mesh(new CylinderGeometry(0.27, 0.27, 0.03, 10), color);
  const cone = new Mesh(new ConeGeometry(0.2, 0.42, 8), color);
  cone.position.y = 0.22;
  cone.rotation.z = -0.15;
  const ring = new Mesh(new TorusGeometry(0.195, 0.025, 4, 12), band);
  ring.rotation.x = Math.PI / 2;
  ring.position.y = 0.05;
  const tip = new Mesh(new OctahedronGeometry(0.05, 0), new MeshBasicMaterial({ color: PALETTE_3D.star }));
  tip.position.set(0.06, 0.43, 0);
  tip.userData.keepMaterial = true;
  hat.add(brim, cone, ring, tip);
  return hat;
}

type Volcano = { group: Group; body: Group; eyes: Mesh[]; pupils: Mesh[]; brows: Mesh[] };

// Un volcán gruñón: cejas fruncidas, ojos que se entrecierran antes de escupir y un cráter de lava.
function makeVolcano(mats: { volcano: Material; volcanoDark: Material; lava: Material; white: Material; black: Material }): Volcano {
  const group = new Group();
  group.position.set(0, 0, -9);
  const body = new Group();
  group.add(body);
  const cone = new Mesh(new CylinderGeometry(1.3, 4.2, 4.6, 9, 3), mats.volcano);
  cone.position.y = 2.3;
  const skirt = new Mesh(new CylinderGeometry(4.2, 5, 0.6, 9), mats.volcanoDark);
  skirt.position.y = 0.3;
  const rim = new Mesh(new TorusGeometry(1.2, 0.18, 5, 12), mats.lava);
  rim.rotation.x = Math.PI / 2;
  rim.position.y = 4.6;
  const pool = new Mesh(new CircleGeometry(1.15, 12), mats.lava);
  pool.rotation.x = -Math.PI / 2;
  pool.position.y = 4.55;
  body.add(cone, skirt, rim, pool);
  // Sobre la ladera: el radio del cono a cada altura, para que la cara y la lava queden en la superficie.
  const surface = (y: number) => 4.2 - (2.9 * y) / 4.6;
  const SLOPE = -Math.atan(2.9 / 4.6);
  // Chorros de lava a los costados de la cara.
  for (const [x, len] of [
    [-1.35, 1.2],
    [1.4, 1.7],
  ]) {
    const y = 4.55 - (len / 2) * Math.cos(SLOPE);
    const drip = new Mesh(new BoxGeometry(0.26, len, 0.08), mats.lava);
    drip.position.set(x, y, Math.sqrt(Math.max(0, surface(y) ** 2 - x * x)) + 0.02);
    drip.rotation.x = SLOPE;
    body.add(drip);
  }
  const eyes: Mesh[] = [];
  const pupils: Mesh[] = [];
  const brows: Mesh[] = [];
  for (const side of [-1, 1]) {
    const eye = new Mesh(new BoxGeometry(0.8, 0.62, 0.1), mats.white);
    eye.position.set(side * 0.62, 3.05, surface(3.05) - 0.02);
    eye.rotation.x = SLOPE;
    const pupil = new Mesh(new BoxGeometry(0.3, 0.32, 0.05), mats.black);
    pupil.position.set(0, -0.04, 0.07);
    eye.add(pupil);
    const brow = new Mesh(new BoxGeometry(0.95, 0.16, 0.12), mats.black);
    brow.position.set(side * 0.62, 3.5, surface(3.5) + 0.02);
    brow.rotation.set(SLOPE, 0, side * 0.35);
    body.add(eye, brow);
    eyes.push(eye);
    pupils.push(pupil);
    brows.push(brow);
  }
  return { group, body, eyes, pupils, brows };
}

function animateVolcano(v: Volcano, windup: number, spit: number, now: number, projectiles: Mesh[][], t: number, schedule: Throw[]) {
  // Respira; se encoge antes de escupir y se estira al hacerlo.
  const breathe = Math.sin(now / 600) * 0.015;
  v.body.scale.set(1 + 0.05 * windup - 0.03 * spit, 1 - 0.07 * windup + 0.09 * spit + breathe, 1 + 0.05 * windup);
  v.eyes.forEach((eye) => (eye.scale.y = Math.max(0.25, 1 - 0.7 * windup + 0.2 * spit)));
  v.brows.forEach((brow) => (brow.position.y = 3.5 - 0.12 * windup + 0.1 * spit));
  // Las pupilas siguen a lo que va en el aire.
  let sum = 0;
  let n = 0;
  schedule.forEach((thrown, index) => {
    if (t < thrown.at || t > impactOf(thrown)) return;
    for (const list of projectiles) {
      sum += list[index].position.x;
      n++;
    }
  });
  const look = n ? Math.max(-1, Math.min(1, sum / n)) : Math.sin(now / 1500) * 0.5;
  v.pupils.forEach((pupil) => (pupil.position.x = look * 0.2));
}

type HudProps = {
  ctx: MinigameContext;
  views: React.RefObject<[View, View]>;
  fizzles: React.RefObject<[number, number]>;
  onPress: (seat: Seat) => void;
  onRelease: (seat: Seat) => void;
};

function Hud({ ctx, views, fizzles, onPress, onRelease }: HudProps) {
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 100);
    return () => window.clearInterval(timer);
  }, []);
  const pair = ctx.local.length === 1;
  const now = performance.now();
  return (
    <>
      {([0, 1] as const).map((seat) => {
        const view = views.current[seat];
        const low = view.mana < LOW_MANA;
        return (
          <div key={seat} style={panel(seat)}>
            <div style={panelName}>{name(seat)}</div>
            <div style={manaNumber(view.mana, low && !view.dead)}>{view.dead ? 'sin maná' : `✦ ${Math.ceil(view.mana)}`}</div>
            <div style={manaTrack}>
              <div style={{ ...manaFill, width: `${(view.mana / MANA_MAX) * 100}%`, background: low ? lowManaColor : manaColor }} />
            </div>
          </div>
        );
      })}
      <div style={buttonsRow}>
        {ctx.local.map((seat) => {
          const view = views.current[seat];
          const empty = view.dead;
          const shaking = now - fizzles.current[seat] < 300;
          return (
            <button
              key={seat}
              style={goldButton(pair, empty, view.gold, view.mana / MANA_MAX, shaking)}
              onPointerDown={(event) => {
                event.preventDefault();
                try {
                  event.currentTarget.setPointerCapture(event.pointerId);
                } catch {
                  // Sin captura (eventos sintéticos), soltar fuera del botón igual llega por pointerleave.
                }
                onPress(seat);
              }}
              onPointerUp={() => onRelease(seat)}
              onPointerCancel={() => onRelease(seat)}
              onPointerLeave={() => onRelease(seat)}
              onContextMenu={(event) => event.preventDefault()}
              aria-label={`Oro ${name(seat)}`}
            >
              <span style={goldLabel}>¡Oro!</span>
              <span style={goldName}>{pair ? 'mantén' : name(seat)}</span>
            </button>
          );
        })}
      </div>
    </>
  );
}

const manaColor = 'linear-gradient(90deg, #7f8cff, #b89cff)';
const lowManaColor = 'linear-gradient(90deg, #ff6f8e, #ffa3b5)';

const popupStyle: CSSProperties = {
  font: `italic 800 18px ${SERIF}`,
  whiteSpace: 'nowrap',
  opacity: 0,
  textShadow: `0 2px 0 ${alpha(PALETTE.dusk, 0.9)}, 0 0 12px ${alpha(PALETTE.dusk, 0.6)}`,
  pointerEvents: 'none',
};

const panel = (seat: Seat): CSSProperties => ({
  position: 'fixed',
  top: 'max(48px, calc(env(safe-area-inset-top) + 40px))',
  [seat === 0 ? 'left' : 'right']: 10,
  zIndex: 2,
  width: 96,
  padding: '5px 9px',
  borderRadius: 12,
  background: alpha(PALETTE.dusk, 0.6),
  border: `1px solid ${COLORS.line}`,
  textAlign: seat === 0 ? 'left' : 'right',
  pointerEvents: 'none',
});
const panelName: CSSProperties = { font: `600 11px ${SANS}`, color: COLORS.muted };
// El número de maná; cuando queda poco, se pone rosa y late.
const manaNumber = (mana: number, low: boolean): CSSProperties => ({
  font: `italic 800 17px ${SERIF}`,
  lineHeight: 1.15,
  color: low ? '#ff9aae' : '#cdbdff',
  transform: `scale(${low ? 1 + 0.08 * Math.max(0, Math.sin(performance.now() / 90)) : 1})`,
  transformOrigin: 'left center',
  opacity: mana > 0 ? 1 : 0.6,
});
const manaTrack: CSSProperties = { height: 7, borderRadius: 4, background: alpha(PALETTE.pink, 0.12), overflow: 'hidden', marginTop: 4 };
const manaFill: CSSProperties = { height: '100%', borderRadius: 4, transition: 'width 120ms linear' };

const buttonsRow: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(18px, env(safe-area-inset-bottom))',
  zIndex: 2,
  display: 'flex',
  justifyContent: 'center',
  gap: 24,
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};

// Un botón redondo dorado; el anillo de alrededor es el maná. Sin maná se apaga y tiembla si lo tocas.
const goldButton = (big: boolean, empty: boolean, gold: boolean, mana: number, shaking: boolean): CSSProperties => {
  const size = big ? 100 : 84;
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
    background: `radial-gradient(circle at 35% 30%, ${empty ? '#8d8196' : '#ffe9a6'}, ${empty ? '#4d4458' : '#d99a1e'} 70%), conic-gradient(#b89cff ${mana * 360}deg, transparent 0)`,
    boxShadow: `0 0 0 5px ${alpha(PALETTE.dusk, 0.55)}, 0 0 0 8px ${empty ? alpha(PALETTE.mauve, 0.3) : alpha('#b89cff', 0.35 + 0.65 * mana)}, 0 8px 24px ${gold ? 'rgba(255, 214, 107, 0.7)' : alpha(PALETTE.dusk, 0.6)}`,
    transform: `scale(${gold ? 0.92 : 1}) translateX(${shaking ? Math.sin(performance.now() / 20) * 4 : 0}px)`,
    transition: 'transform 80ms ease-out',
    color: empty ? '#d9d0e0' : '#5a3a00',
    touchAction: 'none',
  };
};
const goldLabel: CSSProperties = { font: `italic 800 20px ${SERIF}` };
const goldName: CSSProperties = { font: `600 11px ${SANS}`, marginTop: 2 };
