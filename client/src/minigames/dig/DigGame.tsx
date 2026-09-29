import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { BoxGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, Vector3, type PerspectiveCamera } from 'three';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { COLORS, PALETTE, SANS, alpha } from '../../ui/theme';
import { Chibi } from '../Chibi';
import { DAY, DaySky } from '../DaySky';
import type { MinigameContext } from '../types';
import { DEPTH, Digger, digFinish, rockBands, type Band, type Side } from '@shared/minigames/dig.ts';

// Corte transversal de la tierra: cada uno en su pozo, lado a lado. Él a la izquierda, ella a la derecha.
const SHAFT_X: readonly [number, number] = [-0.8, 0.8];
const SHAFT_WIDTH = 1.0;
const WORLD_HALF_WIDTH = 2.6;
// Ancho que siempre tiene que caber en pantalla, aunque el teléfono esté en vertical.
const VISIBLE_WIDTH = 3.5;
const CHIBI_SCALE = 0.8;
// En tres cuartos, cada uno hacia su lado de afuera: la palada se lee, las palas no se cruzan en el medio
// y la tierra sale volando hacia afuera del pozo.
const FACING: readonly [number, number] = [-Math.PI / 2.8, Math.PI / 2.8];
const REPORT_EVERY_MS = 100;
const GEYSER_SECONDS = 1.6;
// Qué tan rápido la animación alcanza a las paladas; nunca queda más de una palada atrás.
const PHASE_RATE = 14;
const DIRT_PER_PLAYER = 14;
const GRAVITY = 9;

// Nubes sobre el terreno, detrás del corte de tierra.
const CLOUDS = { x: [-14, 14], y: [4, 9], z: [-30, -18], count: 8 } as const;

const COLORS_3D = {
  soil: '#6b4a3c',
  soilDeep: '#523729',
  dug: '#241816',
  rock: '#7c7382',
  water: '#5a9ccc',
  grass: '#65804d',
  shovel: '#8a6a4a',
  blade: '#b9b3bd',
  clod: '#7a543f',
  pebble: '#948b99',
};

const KEYS: Record<Seat, Record<string, Side>> = {
  0: { KeyA: 'L', KeyD: 'R' },
  1: { ArrowLeft: 'L', ArrowRight: 'R' },
};

// Paladas buenas (cada una es media palada: ◀ clava, ▶ levanta y lanza) y el último tropiezo.
type Tally = { count: number; fumbleAt: number };

export function DigGame({ ctx }: { ctx: MinigameContext }) {
  const bands = useMemo(() => rockBands(ctx.seed), [ctx.seed]);
  const diggers = useMemo(() => {
    const pair = [new Digger(bands), new Digger(bands)] as const;
    // Si se entra a una partida ya empezada (recargó), se sigue desde la profundidad que se había mandado.
    for (const seat of ctx.local) if (ctx.resume[seat]) pair[seat].resume(ctx.resume[seat]!);
    return pair;
  }, [bands, ctx]);
  const tallies = useRef<[Tally, Tally]>([
    { count: 0, fumbleAt: -1e9 },
    { count: 0, fumbleAt: -1e9 },
  ]);
  const [fumble, setFumble] = useState(0);

  const press = (seat: Seat, side: Side) => {
    if (!ctx.local.includes(seat)) return;
    const digger = diggers[seat];
    if (digger.done || ctx.now() < 0) return;
    if (digger.press(side, ctx.now())) {
      tallies.current[seat].count++;
    } else {
      tallies.current[seat].fumbleAt = performance.now();
      setFumble((n) => n + 1);
    }
    if (digger.finishedAt !== null) ctx.finish(seat, digFinish(digger));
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

  // Se termina con lo cavado al llegar al tope, o en cuanto el otro llega al agua.
  useEffect(() => {
    const timer = window.setInterval(() => {
      if (ctx.now() < ctx.limitSeconds && !ctx.stopped()) return;
      for (const seat of ctx.local) {
        const digger = diggers[seat];
        if (digger.done) continue;
        digger.end();
        ctx.finish(seat, digFinish(digger));
      }
    }, 100);
    return () => window.clearInterval(timer);
  }, [ctx, diggers]);

  return (
    <>
      <Canvas dpr={[1, 2]} flat camera={{ fov: 40, near: 0.1, far: 100, position: [0, 0.5, 8] }} style={{ position: 'fixed', inset: 0, background: DAY.horizon }}>
        <Suspense fallback={null}>
          <DigScene ctx={ctx} diggers={diggers} tallies={tallies} bands={bands} />
        </Suspense>
      </Canvas>
      <Controls ctx={ctx} onPress={(seat, side) => pressRef.current(seat, side)} />
      <FumbleHint key={fumble} show={fumble > 0} />
    </>
  );
}

type SceneProps = {
  ctx: MinigameContext;
  diggers: readonly [Digger, Digger];
  tallies: React.RefObject<[Tally, Tally]>;
  bands: Band[];
};

type Clod = { mesh: Mesh; vx: number; vy: number; life: number };

function DigScene({ ctx, diggers, tallies, bands }: SceneProps) {
  const el = useGLTF(ctx.models[0]);
  const ella = useGLTF(ctx.models[1]);
  const chibis = useMemo(() => [new Chibi(el, CHIBI_SCALE), new Chibi(ella, CHIBI_SCALE)] as const, [el, ella]);
  const shovels = useMemo(() => chibis.map((chibi) => new Shovel(chibi.height / CHIBI_SCALE)), [chibis]);
  const shafts = useRef<(Mesh | null)[]>([null, null]);
  const geysers = useRef<(Mesh | null)[]>([null, null]);
  const materials = useMemo(
    () => ({
      soil: new MeshLambertMaterial({ color: COLORS_3D.soil, flatShading: true }),
      soilDeep: new MeshLambertMaterial({ color: COLORS_3D.soilDeep, flatShading: true }),
      dug: new MeshLambertMaterial({ color: COLORS_3D.dug }),
      rock: new MeshLambertMaterial({ color: COLORS_3D.rock, flatShading: true }),
      water: new MeshLambertMaterial({ color: COLORS_3D.water, emissive: COLORS_3D.water, emissiveIntensity: 0.25, transparent: true, opacity: 0.85 }),
      grass: new MeshLambertMaterial({ color: COLORS_3D.grass, flatShading: true }),
      clod: new MeshLambertMaterial({ color: COLORS_3D.clod, flatShading: true }),
      pebble: new MeshLambertMaterial({ color: COLORS_3D.pebble, flatShading: true }),
    }),
    [],
  );
  const unitBox = useMemo(() => new BoxGeometry(1, 1, 1), []);
  const column = useMemo(() => new CylinderGeometry(0.28, 0.4, 1, 10, 1, true).translate(0, 0.5, 0), []);
  // Terrones que salen volando con cada palada, en un grupo del mundo (no del personaje).
  const dirt = useMemo(() => {
    const group = new Group();
    const clods: Clod[][] = [0, 1].map(() =>
      Array.from({ length: DIRT_PER_PLAYER }, () => {
        const mesh = new Mesh(unitBox, materials.clod);
        mesh.visible = false;
        group.add(mesh);
        return { mesh, vx: 0, vy: 0, life: 0 };
      }),
    );
    return { group, clods };
  }, [unitBox, materials]);
  const shown = useRef([0, 0]);
  const phase = useRef([0, 0]);
  const finishedAt = useRef<[number | null, number | null]>([null, null]);
  const lastReport = useRef(0);
  const frames = useRef(0);
  const focus = useRef(0.8);
  const camera = useThree((s) => s.camera) as PerspectiveCamera;
  const size = useThree((s) => s.size);

  useEffect(() => {
    chibis.forEach((chibi, i) => {
      chibi.root.add(shovels[i].group);
      chibi.root.position.set(SHAFT_X[i], 0, 0.35);
      chibi.root.rotation.y = FACING[i];
    });
  }, [chibis, shovels]);

  const throwDirt = (seat: Seat, from: Vector3, count: number, strength: number, rock: boolean) => {
    const facing = Math.sin(FACING[seat]);
    let thrown = 0;
    for (const clod of dirt.clods[seat]) {
      if (clod.life > 0) continue;
      clod.mesh.position.copy(from);
      clod.mesh.position.z = 0.45;
      clod.mesh.scale.setScalar((0.05 + Math.random() * 0.05) * (rock ? 0.7 : 1));
      clod.mesh.material = rock ? materials.pebble : materials.clod;
      clod.mesh.visible = true;
      clod.vx = facing * (0.3 + Math.random() * 0.8) * strength + (Math.random() - 0.5) * 0.6;
      clod.vy = (2.6 + Math.random() * 1.4) * strength;
      clod.life = 0.55;
      if (++thrown >= count) break;
    }
  };

  useFrame((_, dt) => {
    if (++frames.current === 3) ctx.sceneReady();
    const now = performance.now();
    const time = ctx.now();

    for (const seat of [0, 1] as const) {
      const local = ctx.local.includes(seat);
      let depth: number;
      let count: number;
      if (local) {
        depth = diggers[seat].depth;
        count = tallies.current[seat].count;
        if (diggers[seat].finishedAt !== null && finishedAt.current[seat] === null) {
          finishedAt.current[seat] = now;
          ctx.sfx.splash();
        }
      } else {
        // Lo del otro llega por red: profundidad, si llegó y cuántas medias paladas lleva.
        const data = ctx.remote.data[seat];
        depth = data?.[0] ?? 0;
        count = data?.[2] ?? 0;
        if (data && data[1] >= 0) finishedAt.current[seat] ??= now;
        chibis[seat].setGhost(ctx.remote.stale(seat) && finishedAt.current[seat] === null ? 1 : 0);
      }
      // Lo remoto llega a saltos (y con retraso): se acerca suave.
      shown.current[seat] += (depth - shown.current[seat]) * (local ? 1 : 1 - Math.exp(-10 * dt));
      const y = -shown.current[seat];

      // Cada media palada avanza media vuelta de la animación: ◀ clava, ▶ levanta y lanza.
      const previous = phase.current[seat];
      const target = count / 2;
      let next = previous + (target - previous) * (1 - Math.exp(-PHASE_RATE * dt));
      next = Math.max(next, target - 1);
      phase.current[seat] = next;
      const rock = bands.some((b) => shown.current[seat] >= b.from && shown.current[seat] < b.to);
      const crossed = (at: number) => Math.floor(previous - at) < Math.floor(next - at);
      const shovel = shovels[seat];
      if (crossed(0.5)) {
        throwDirt(seat, shovel.tipWorld(), 2, 0.4, rock);
        if (local) (rock ? ctx.sfx.clink() : ctx.sfx.thunk());
      }
      if (crossed(0.86)) {
        throwDirt(seat, shovel.tipWorld(), rock ? 3 : 5, 1, rock);
        if (local) ctx.sfx.toss();
      }

      const shaft = shafts.current[seat];
      if (shaft) {
        shaft.scale.y = Math.max(0.001, shown.current[seat]);
        shaft.position.y = y / 2;
      }

      let chibiY = y;
      const geyser = geysers.current[seat];
      const since = finishedAt.current[seat] === null ? null : (now - finishedAt.current[seat]!) / 1000;
      if (geyser) {
        geyser.visible = since !== null;
        if (since !== null) {
          const rise = Math.min(1, since / GEYSER_SECONDS);
          const top = -DEPTH + (DEPTH + 1.2) * easeOut(rise);
          geyser.position.y = -DEPTH - 0.3;
          geyser.scale.y = top + DEPTH + 0.3;
          chibiY = top + 0.05 * Math.sin(now / 150);
        }
      }
      chibis[seat].root.position.y = chibiY;

      const tally = local ? tallies.current[seat] : null;
      const fumbling = tally ? (now - tally.fumbleAt) / 1000 : 1;
      // Con el resultado: el que ganó festeja bailando (sobre su géiser si llegó); el otro se lamenta.
      const outcome = ctx.outcome();
      const won = outcome?.complete && (outcome.winner === seat || outcome.winner === null);
      if (won) {
        poseCelebrating(chibis[seat], shovel, now);
        chibis[seat].root.position.y = chibiY + chibis[seat].celebrate(now);
      } else if (outcome?.complete) {
        chibis[seat].reset();
        shovel.group.visible = false;
        chibis[seat].sulk(now);
      } else if (since !== null) poseCelebrating(chibis[seat], shovel, now);
      else poseDigging(chibis[seat], shovel, time < 0 ? 0 : next, fumbling, now);
    }

    for (const clods of dirt.clods) {
      for (const clod of clods) {
        if (clod.life <= 0) continue;
        clod.life -= dt;
        clod.vy -= GRAVITY * dt;
        clod.mesh.position.x += clod.vx * dt;
        clod.mesh.position.y += clod.vy * dt;
        clod.mesh.rotation.x += 8 * dt;
        clod.mesh.rotation.z += 5 * dt;
        if (clod.life <= 0) clod.mesh.visible = false;
      }
    }

    // Progreso propio para el otro teléfono: profundidad, si llegó, y cuántas medias paladas lleva.
    if (now - lastReport.current > REPORT_EVERY_MS) {
      lastReport.current = now;
      for (const seat of ctx.local) {
        const digger = diggers[seat];
        ctx.report(seat, [digger.depth, digger.finishedAt ?? -1, tallies.current[seat].count]);
      }
    }

    // La cámara sigue al propio pozo; sin servidor, a la mitad entre los dos.
    const followed = ctx.local.reduce<number>((sum, seat) => sum + shown.current[seat], 0) / ctx.local.length;
    const aim = Math.min(0.8, -followed + 0.9);
    focus.current += (aim - focus.current) * (1 - Math.exp(-4 * dt));
    const aspect = size.width / Math.max(1, size.height);
    const halfHeight = Math.tan((camera.fov * Math.PI) / 360);
    const distance = Math.max(6, VISIBLE_WIDTH / 2 / (halfHeight * aspect));
    camera.position.set(0, focus.current + 0.4, distance);
    camera.lookAt(0, focus.current, 0);
  });

  const soilHeight = DEPTH + 1.5;
  return (
    <>
      <DaySky clouds={CLOUDS} />
      <ambientLight intensity={1.6} color="#fff2f2" />
      <directionalLight position={[3, 6, 8]} intensity={2.4} color="#fff1d6" />

      <mesh geometry={unitBox} material={materials.grass} position={[0, 0.1, -0.45]} scale={[WORLD_HALF_WIDTH * 2, 0.2, 1]} />
      <mesh geometry={unitBox} material={materials.soil} position={[0, -soilHeight / 4, -0.5]} scale={[WORLD_HALF_WIDTH * 2, soilHeight / 2, 1]} />
      <mesh geometry={unitBox} material={materials.soilDeep} position={[0, (-soilHeight * 3) / 4, -0.5]} scale={[WORLD_HALF_WIDTH * 2, soilHeight / 2, 1]} />
      {bands.map((band, i) => (
        <mesh key={i} geometry={unitBox} material={materials.rock} position={[0, -(band.from + band.to) / 2, 0.01]} scale={[WORLD_HALF_WIDTH * 2, band.to - band.from, 0.04]} />
      ))}
      <mesh geometry={unitBox} material={materials.water} position={[0, -DEPTH - 0.4, 0.02]} scale={[WORLD_HALF_WIDTH * 2, 0.8, 0.04]} />
      <primitive object={dirt.group} />

      {([0, 1] as const).map((seat) => (
        <group key={seat}>
          <mesh ref={(m) => void (shafts.current[seat] = m)} geometry={unitBox} material={materials.dug} position={[SHAFT_X[seat], 0, 0.04]} scale={[SHAFT_WIDTH, 0.001, 0.04]} />
          <mesh ref={(m) => void (geysers.current[seat] = m)} geometry={column} material={materials.water} position={[SHAFT_X[seat], -DEPTH, 0.3]} visible={false} />
          <primitive object={chibis[seat].root}>
            <Html center position={[0, (chibis[seat].height / CHIBI_SCALE) * 1.12, 0]} style={nameTag} zIndexRange={[2, 0]}>
              {DISPLAY_NAMES[seat === 0 ? 'el' : 'ella']}
            </Html>
          </primitive>
        </group>
      ))}
    </>
  );
}

const easeOut = (t: number) => 1 - (1 - t) ** 3;
const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * La pala, en el espacio del personaje (unidades del modelo). Su origen es donde va la mano de arriba;
 * el mango baja desde ahí. `pitch` negativo inclina la hoja hacia adelante.
 */
class Shovel {
  readonly group = new Group();
  private readonly length: number;
  private readonly height: number;
  private readonly blade: Mesh;

  constructor(height: number) {
    this.height = height;
    this.length = 0.62 * height;
    const handle = new Mesh(new BoxGeometry(0.035 * height, this.length, 0.035 * height), new MeshLambertMaterial({ color: COLORS_3D.shovel }));
    handle.position.y = -this.length / 2 + 0.05 * height;
    const grip = new Mesh(new BoxGeometry(0.12 * height, 0.03 * height, 0.035 * height), new MeshLambertMaterial({ color: COLORS_3D.shovel }));
    grip.position.y = 0.05 * height;
    this.blade = new Mesh(new BoxGeometry(0.17 * height, 0.16 * height, 0.025 * height), new MeshLambertMaterial({ color: COLORS_3D.blade, flatShading: true }));
    this.blade.position.y = -this.length + 0.02 * height;
    this.group.add(handle, grip, this.blade);
  }

  place(y: number, z: number, pitch: number) {
    this.group.position.set(0, y * this.height, z * this.height);
    this.group.rotation.set((pitch * Math.PI) / 180, 0, 0);
  }

  // Puntos del mango en el mundo, a `along` (fracción de la altura) desde la mano de arriba.
  handleWorld(along: number, out: Vector3) {
    this.group.updateMatrixWorld(true);
    return this.group.localToWorld(out.set(0, -along * this.height, 0));
  }

  tipWorld() {
    this.group.updateMatrixWorld(true);
    return this.blade.getWorldPosition(new Vector3());
  }
}

// Una palada en poses clave: [fase, altura de la mano, adelante, inclinación de la pala, espalda, rodillas, cabeza].
// 0 lista · 0,25 levanta · 0,5 clava (agachado) · 0,75 hace palanca · 0,9 lanza la tierra · 1 lista otra vez.
const KEYS_DIG: readonly (readonly [number, number, number, number, number, number, number])[] = [
  [0, 0.5, 0.17, -30, 8, 10, 6],
  [0.25, 0.63, 0.12, -10, -4, 4, -2],
  [0.5, 0.4, 0.18, -20, 24, 34, 14],
  [0.75, 0.35, 0.12, -60, 18, 26, 10],
  [0.9, 0.6, 0.17, -118, -6, 6, -8],
  [1, 0.5, 0.17, -30, 8, 10, 6],
];

function keyPose(phase: number) {
  const f = phase - Math.floor(phase);
  let i = 0;
  while (i < KEYS_DIG.length - 2 && KEYS_DIG[i + 1][0] <= f) i++;
  const [a, b] = [KEYS_DIG[i], KEYS_DIG[i + 1]];
  const t = smooth(Math.min(1, Math.max(0, (f - a[0]) / (b[0] - a[0]))));
  return a.map((v, k) => v + (b[k] - v) * t);
}

const top = new Vector3();
const low = new Vector3();
const pole = new Vector3();

function poseDigging(chibi: Chibi, shovel: Shovel, phase: number, fumbling: number, now: number) {
  const h = chibi.height / CHIBI_SCALE;
  const [, gripY, gripZ, pitch, spine, knee, head] = keyPose(phase);
  // Repetir lado: la pala rebota contra algo duro y la cabeza niega.
  const bounce = fumbling < 0.4 ? Math.sin(fumbling * 45) * (1 - fumbling / 0.4) : 0;
  const breathe = Math.sin(now / 500) * 1.5;

  chibi.reset();
  chibi.turn('Spine', spine * 0.6 + breathe);
  chibi.turn('Chest', spine * 0.4);
  chibi.turn('Head', head, bounce * 25, 0);
  chibi.turn('LeftUpperLeg', -knee * 0.7);
  chibi.turn('RightUpperLeg', -knee * 0.5);
  chibi.turn('LeftLowerLeg', knee * 1.2);
  chibi.turn('RightLowerLeg', knee);
  chibi.dropHips(knee * 0.0013 * h);

  shovel.group.visible = true;
  // La mano baja con la cadera al agacharse.
  shovel.place(gripY - knee * 0.0013, gripZ, pitch + bounce * 12);
  // Mano derecha arriba del mango, izquierda más abajo; codos hacia afuera y abajo.
  chibi.root.updateMatrixWorld(true);
  chibi.reach('Right', shovel.handleWorld(0.02, top), chibi.root.localToWorld(pole.set(-0.35 * h, 0.3 * h, -0.05 * h)));
  chibi.reach('Left', shovel.handleWorld(0.2, low), chibi.root.localToWorld(pole.set(0.35 * h, 0.25 * h, 0.05 * h)));
}

// Llegó al agua: suelta la pala y festeja con los brazos arriba mientras el géiser lo sube.
function poseCelebrating(chibi: Chibi, shovel: Shovel, now: number) {
  const wave = Math.sin(now / 120) * 15;
  chibi.reset();
  shovel.group.visible = false;
  chibi.arm('Left', -55, wave, 20);
  chibi.arm('Right', -55, -wave, 20);
  chibi.turn('Head', -10, 0, 0);
  chibi.turn('LeftUpperLeg', -25);
  chibi.turn('LeftLowerLeg', 40);
}

function Controls({ ctx, onPress }: { ctx: MinigameContext; onPress: (seat: Seat, side: Side) => void }) {
  const pair = ctx.local.length === 1;
  return (
    <div style={controls}>
      {ctx.local.map((seat) => (
        <div key={seat} style={group}>
          {!pair && <span style={groupLabel}>{DISPLAY_NAMES[seat === 0 ? 'el' : 'ella']}</span>}
          {(['L', 'R'] as const).map((side) => (
            <button
              key={side}
              style={button(pair)}
              onPointerDown={(event) => {
                event.preventDefault();
                onPress(seat, side);
              }}
              aria-label={side === 'L' ? 'Pala izquierda' : 'Pala derecha'}
            >
              {side === 'L' ? '◀' : '▶'}
            </button>
          ))}
        </div>
      ))}
    </div>
  );
}

function FumbleHint({ show }: { show: boolean }) {
  const [visible, setVisible] = useState(show);
  useEffect(() => {
    const timer = window.setTimeout(() => setVisible(false), 700);
    return () => window.clearTimeout(timer);
  }, []);
  return visible ? <div style={hint}>¡Alterna!</div> : null;
}

const nameTag: CSSProperties = {
  font: `600 12px ${SANS}`,
  color: COLORS.overlayText,
  background: COLORS.overlay,
  padding: '2px 8px',
  borderRadius: 10,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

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

const group: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, flex: 1, justifyContent: 'center' };
const groupLabel: CSSProperties = { font: `600 12px ${SANS}`, color: COLORS.muted };

const button = (big: boolean): CSSProperties => ({
  flex: big ? 1 : undefined,
  width: big ? undefined : 56,
  height: big ? 76 : 60,
  borderRadius: 18,
  border: `1px solid ${COLORS.overlayLine}`,
  background: alpha(PALETTE.dusk, 0.6),
  color: COLORS.overlayText,
  font: `24px ${SANS}`,
  touchAction: 'none',
});

const hint: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 112,
  transform: 'translateX(-50%)',
  zIndex: 3,
  pointerEvents: 'none',
  font: `600 16px ${SANS}`,
  color: PALETTE.candle,
};
