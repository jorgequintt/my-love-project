import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { Vector3 } from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { CharacterRig } from '../characters/CharacterRig';
import {
  DEFAULT_STYLE,
  FABLE,
  HOLD_GAP,
  HOLD_SECONDS,
  createDance,
  dancePhase,
  figureAt,
  partnerPoses,
  pulseDuration,
  pulseTime,
  holdStartTime,
} from '@shared/dance.ts';
import { danceBody, updateDanceArmGoals } from '../couple/danceArms';
import { dancePose, savedDancePose, type ArmName, type DancePose } from '../couple/dancePose';
import { COLORS, PALETTE, SANS, SERIF } from '../ui/theme';

/**
 * Editor de poses del baile (?modelos=pose), solo en desarrollo. La pareja queda quieta en un momento del baile
 * (el vals, tomados de la mano o el beso) y cada control mueve en vivo una mano, un codo, el giro de una
 * mano o la pose del beso. «Guardar» lo escribe en client/src/couple/dancePose.json, que es lo que usa el juego.
 */
type Moment = 'vals' | 'mano' | 'beso';
const MOMENTS: { id: Moment; name: string }[] = [
  { id: 'vals', name: 'Vals' },
  { id: 'mano', name: 'De la mano' },
  { id: 'beso', name: 'Beso' },
];
type Shot = 'todo' | 'manos' | 'labios';

const START = { center: { x: 0, z: 0 }, heading: Math.PI / 2 };
const BAR = pulseDuration(FABLE);
// El vals: un compás cualquiera.
const WALTZ_AT = pulseTime(FABLE, 3);
const HOLD_AT = holdStartTime(FABLE) + HOLD_SECONDS + 1;

// En qué segundo de la canción queda congelado cada momento; `u` (0–1) recorre el paso.
function momentTime(moment: Moment, u: number) {
  return moment === 'vals' ? WALTZ_AT + u * BAR : HOLD_AT;
}

type View = { moment: Moment; u: number };

function Dancers({ view, rigsRef }: { view: RefObject<View>; rigsRef: RefObject<readonly [CharacterRig, CharacterRig] | null> }) {
  const el = useGLTF('/models/placeholder-el.glb');
  const ella = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [new CharacterRig(el), new CharacterRig(ella)] as const, [el, ella]);
  const dance = useMemo(() => createDance(FABLE), []);
  rigsRef.current = rigs;
  if (import.meta.env.DEV) (window as unknown as { __poseRigs: unknown }).__poseRigs = rigs;

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const { moment, u } = view.current;
    const songTime = momentTime(moment, u);
    const phase = dancePhase(dance, songTime);
    const figure = figureAt(DEFAULT_STYLE, START, phase);
    const rest = moment === 'mano' || moment === 'beso' ? 1 : 0;
    const near = moment === 'beso' ? 1 : 0;
    const gap = figure.gap + (HOLD_GAP - figure.gap) * rest + (dancePose.kiss.gap - HOLD_GAP) * near;
    const poses = partnerPoses(figure.formation, gap);
    poses[1].yaw += figure.spin;
    const shift = dancePose.kiss.side * near;
    poses[1].pos.x += Math.cos(figure.formation.heading) * shift;
    poses[1].pos.z -= Math.sin(figure.formation.heading) * shift;
    rigs.forEach((rig, i) => {
      rig.root.position.set(poses[i].pos.x, 0, poses[i].pos.z);
      rig.root.rotation.y = poses[i].yaw;
      rig.animate({ mode: 'dance', barU: phase.barU, pulse: phase.pulse, stepping: phase.stepping, stepIndex: phase.stepIndex, rest, body: danceBody(figure, i) }, dt);
    });
    updateDanceArmGoals(rigs, rest, figure);
    rigs[0].setKiss(near, dancePose.kiss.el);
    rigs[1].setKiss(near, dancePose.kiss.ella);
    rigs.forEach((rig) => rig.applyArmIK(dt));
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
    </>
  );
}

const a = new Vector3();
const b = new Vector3();
const side = new Vector3();

// Lleva la cámara a mirar toda la pareja, las manos o los labios (de perfil). Después se mueve con el mouse o los dedos.
function Shots({ shot, rigsRef, moment }: { shot: { kind: Shot; n: number }; rigsRef: RefObject<readonly [CharacterRig, CharacterRig] | null>; moment: Moment }) {
  const controls = useThree((s) => s.controls) as OrbitControlsImpl | null;
  const camera = useThree((s) => s.camera);
  useEffect(() => {
    const rigs = rigsRef.current;
    if (!controls || !rigs) return;
    const [el, ella] = rigs;
    // De perfil: perpendicular a la línea que los une (al final del baile ya giraron, no miran hacia donde empezaron).
    side.set(ella.root.position.x - el.root.position.x, 0, ella.root.position.z - el.root.position.z).normalize();
    side.set(-side.z, 0, side.x);
    if (shot.kind === 'todo') {
      controls.target.set(0, 1, 0);
      camera.position.set(2.6, 1.6, 2.6);
    } else if (shot.kind === 'labios') {
      el.boneWorld('Head', a);
      ella.boneWorld('Head', b);
      a.add(b).multiplyScalar(0.5);
      a.y += 0.08;
      controls.target.copy(a);
      camera.position.copy(a).addScaledVector(side, 0.9);
      camera.position.y += 0.02;
    } else {
      // En el vals, las manos tomadas al costado; tomados de la mano, entre los dos.
      if (moment === 'vals') {
        el.boneWorld('LeftHand', a);
        ella.boneWorld('RightHand', b);
      } else {
        el.boneWorld('LeftHand', a);
        ella.boneWorld('LeftHand', b);
      }
      a.add(b).multiplyScalar(0.5);
      controls.target.copy(a);
      camera.position.copy(a).addScaledVector(side, moment === 'vals' ? -0.9 : 0.9);
      camera.position.y += 0.25;
    }
    controls.update();
    // Solo cuando se pide un encuadre nuevo.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [shot.n, controls]);
  return null;
}

// --- Controles -------------------------------------------------------------------------------------------------

const ARMS: { id: ArmName; name: string }[] = [
  { id: 'elLeft', name: 'Él · mano izquierda' },
  { id: 'elRight', name: 'Él · mano derecha' },
  { id: 'ellaLeft', name: 'Ella · mano izquierda' },
  { id: 'ellaRight', name: 'Ella · mano derecha' },
];
const ELBOW_AXES = ['Codo arriba', 'Codo adelante', 'Codo afuera'];
const HAND_AXES = ['Mano: rotar', 'Mano: de lado', 'Mano: doblar'];

type Slider = { label: string; get: () => number; set: (v: number) => void; min: number; max: number; step: number };

function SliderRow({ s, onChange }: { s: Slider; onChange: () => void }) {
  const value = s.get();
  const update = (v: number) => {
    if (!Number.isFinite(v)) return;
    s.set(v);
    onChange();
  };
  return (
    <label style={row}>
      <span style={rowLabel}>{s.label}</span>
      <input type="range" min={s.min} max={s.max} step={s.step} value={value} onChange={(e) => update(Number(e.target.value))} style={range} />
      <input type="number" step={s.step} value={Number(value.toFixed(3))} onChange={(e) => update(Number(e.target.value))} style={number} />
    </label>
  );
}

function Group({ title, hint, children }: { title: string; hint?: string; children: ReactNode }) {
  return (
    <section style={group}>
      <h3 style={groupTitle}>{title}</h3>
      {hint && <p style={groupHint}>{hint}</p>}
      {children}
    </section>
  );
}

const offset = <T extends object>(label: string, obj: T, key: keyof T, min = -0.3, max = 0.3): Slider => ({
  label,
  get: () => obj[key] as number,
  set: (v) => ((obj as Record<keyof T, unknown>)[key] = v),
  min,
  max,
  step: 0.005,
});
const triple = (labels: string[], arr: number[], min: number, max: number, step: number): Slider[] =>
  labels.map((label, i) => ({ label, get: () => arr[i], set: (v) => (arr[i] = v), min, max, step }));

function armSliders(elbows: Record<string, number[]>, hands: Record<string, number[]>, only?: ArmName[]) {
  return ARMS.filter((arm) => !only || only.includes(arm.id)).map((arm) => ({
    arm,
    sliders: [...triple(ELBOW_AXES, elbows[arm.id], -1, 1, 0.01), ...triple(HAND_AXES, hands[arm.id], -180, 180, 1)],
  }));
}

function Controls({ moment, onChange, hasHair }: { moment: Moment; onChange: () => void; hasHair: boolean }) {
  const p = dancePose;
  // Una página abierta antes de que existiera la mirada no la trae: empieza como quedó por omisión.
  const gaze = ((p.waltz as typeof p.waltz & { gaze?: { up: number; turn: number } }).gaze ??= { up: 18, turn: 0 });
  const danceHair = ((p.waltz as typeof p.waltz & { hair?: number[] }).hair ??= [0, 0, 0]);
  const list = (sliders: Slider[]) => sliders.map((s) => <SliderRow key={s.label} s={s} onChange={onChange} />);
  const arms = (entries: ReturnType<typeof armSliders>) =>
    entries.map(({ arm, sliders }) => (
      <Group key={arm.id} title={arm.name}>
        {list(sliders)}
      </Group>
    ));

  if (moment === 'vals') {
    return (
      <>
        <Group title="Manos tomadas (él izquierda, ella derecha)" hint="En alturas del cuerpo de él. «Hacia el hombro» separa las dos manos.">
          {list([
            offset('Afuera', p.waltz.held, 'out'),
            offset('Arriba', p.waltz.held, 'up'),
            offset('Hacia ella', p.waltz.held, 'along'),
            offset('Hacia el hombro', p.waltz.held, 'toward', 0, 0.1),
            { label: 'Dedos cerrados (°)', get: () => p.waltz.curl, set: (v) => (p.waltz.curl = v), min: 0, max: 110, step: 1 },
          ])}
        </Group>
        <Group title="Ella lo mira" hint="Grados. Hacia arriba, a la cara de él; y cuánto gira la cabeza (positivo: hacia su izquierda).">
          {list([
            { label: 'Hacia arriba', get: () => gaze.up, set: (v) => (gaze.up = v), min: -20, max: 45, step: 0.5 },
            { label: 'Girar', get: () => gaze.turn, set: (v) => (gaze.turn = v), min: -40, max: 40, step: 0.5 },
          ])}
        </Group>
        <Group title="El pelo de ella (bailando)" hint="Grados, desde la nuca: la parte de atrás de la melena mientras bailan y se toman de las manos. En el beso manda la del beso.">
          {list(triple(['Hacia atrás', 'Girar', 'De lado'], danceHair, -90, 90, 0.5).map((slider) => ({ ...slider, label: `Pelo: ${slider.label.toLowerCase()}` })))}
        </Group>
        <Group title="Mano de él en la espalda de ella" hint="Desde el pecho de ella, en alturas de ella.">
          {list([offset('Al costado', p.waltz.back, 'side'), offset('Adelante', p.waltz.back, 'forward'), offset('Arriba', p.waltz.back, 'up')])}
        </Group>
        <Group title="Mano de ella en el brazo de él" hint="Desde el hombro derecho de él, en alturas de él.">
          {list([offset('Adelante', p.waltz.arm, 'forward'), offset('Al costado', p.waltz.arm, 'side'), offset('Arriba', p.waltz.arm, 'up')])}
        </Group>
        {arms(armSliders(p.waltz.elbows, p.waltz.hands))}
      </>
    );
  }
  const holdGroups = (
    <>
      <Group title="Manos tomadas entre los dos" hint="En alturas del cuerpo (el promedio de los dos).">
        {list([offset('Bajar desde los hombros', p.hold, 'down', 0, 0.5), offset('Hacia el hombro', p.hold, 'toward', 0, 0.1), offset('Separar hacia afuera', p.hold, 'spread', -0.15, 0.15)])}
      </Group>
      {arms(armSliders(p.hold.elbows, p.hold.hands))}
    </>
  );
  if (moment === 'mano') return holdGroups;
  // Una página abierta antes de que existiera el pelo no lo trae: empieza como cae.
  const ellaKiss = p.kiss.ella as typeof p.kiss.ella & { hair?: number[] };
  ellaKiss.hair ??= [0, 0, 0];
  const hair = ellaKiss.hair;
  const kiss = (who: 'el' | 'ella', name: string) => (
    <Group title={name} hint="Grados. Positivo: hacia adelante (la cabeza, hacia abajo).">
      {list(
        (['spine', 'chest', 'head', 'turn', 'tilt'] as const).map((key) => ({
          label: { spine: 'Espalda', chest: 'Pecho', head: 'Cabeza', turn: 'Girar la cabeza', tilt: 'Ladear la cabeza' }[key],
          get: () => p.kiss[who][key],
          set: (v: number) => (p.kiss[who][key] = v),
          min: -45,
          max: 45,
          step: 0.5,
        })),
      )}
    </Group>
  );
  return (
    <>
      <Group title="Juntos" hint="Distancia entre los dos (m) y cuánto se corre ella hacia la izquierda de él (m).">
        {list([offset('Distancia', p.kiss, 'gap', 0.15, 0.5), offset('Ella al costado', p.kiss, 'side', -0.15, 0.15)])}
      </Group>
      {kiss('el', 'Él')}
      {kiss('ella', 'Ella')}
      <Group
        title="El pelo de ella (la parte de atrás)"
        hint={
          hasHair
            ? 'Grados, desde la nuca. Para que la melena no se meta en la espalda al echar la cabeza atrás.'
            : 'Esta página tiene los modelos de antes, sin el pelo suelto: guarda y recarga la página para moverlo.'
        }
      >
        {list(triple(['Hacia atrás', 'Girar', 'De lado'], hair, -90, 90, 0.5))}
      </Group>
      <p style={groupHint}>Los brazos del beso son los de «De la mano».</p>
    </>
  );
}

export function PoseEditor() {
  const [moment, setMoment] = useState<Moment>('vals');
  const [u, setU] = useState(0.3);
  const [playing, setPlaying] = useState(false);
  const [shot, setShot] = useState<{ kind: Shot; n: number }>({ kind: 'todo', n: 0 });
  const [, setTick] = useState(0);
  const [status, setStatus] = useState<'guardado' | 'cambios' | 'guardando' | string>('guardado');
  const lastSaved = useRef<DancePose>(structuredClone(savedDancePose));
  const view = useRef<View>({ moment, u });
  view.current.moment = moment;
  const rigsRef = useRef<readonly [CharacterRig, CharacterRig] | null>(null);
  const wide = useWide();

  // «Animar»: el momento del paso avanza solo, en bucle, al ritmo de la canción.
  useEffect(() => {
    view.current.u = u;
    if (!playing) return;
    let frame = 0;
    let last = performance.now();
    const loop = (now: number) => {
      view.current.u = (view.current.u + (now - last) / 1000 / BAR) % 1;
      last = now;
      setU(view.current.u);
      frame = requestAnimationFrame(loop);
    };
    frame = requestAnimationFrame(loop);
    return () => cancelAnimationFrame(frame);
  }, [playing, moment, u]);

  const changed = () => {
    setTick((n) => n + 1);
    setStatus('cambios');
  };
  const save = async () => {
    setStatus('guardando');
    try {
      const response = await fetch('/__dance-pose', { method: 'POST', body: JSON.stringify(dancePose) });
      if (!response.ok) throw new Error(await response.text());
      lastSaved.current = structuredClone(dancePose);
      setStatus('guardado');
    } catch (error) {
      setStatus(`No se pudo guardar: ${error instanceof Error ? error.message : String(error)}`);
    }
  };
  const revert = () => {
    Object.assign(dancePose, structuredClone(lastSaved.current));
    setTick((n) => n + 1);
    setStatus('guardado');
  };

  const scrub = moment === 'vals';
  return (
    <div style={{ ...page, flexDirection: wide ? 'row' : 'column' }}>
      <div style={wide ? { flex: 1, minWidth: 0 } : { height: '46dvh', flexShrink: 0 }}>
        <Canvas dpr={[1, 2]} camera={{ fov: 32, position: [2.6, 1.6, 2.6], near: 0.02 }}>
          <color attach="background" args={[PALETTE.dusk]} />
          <ambientLight intensity={1.4} />
          <directionalLight position={[2, 4, 3]} intensity={2.2} />
          <mesh rotation={[-Math.PI / 2, 0, 0]}>
            <circleGeometry args={[2.2, 40]} />
            <meshStandardMaterial color="#3a3150" roughness={1} />
          </mesh>
          <OrbitControls makeDefault target={[0, 1, 0]} />
          <Suspense fallback={null}>
            <Dancers view={view} rigsRef={rigsRef} />
          </Suspense>
          <Shots shot={shot} rigsRef={rigsRef} moment={moment} />
        </Canvas>
      </div>
      <div style={{ ...panel, width: wide ? 380 : 'auto' }}>
        <div style={header}>
          <h1 style={heading}>Poses del baile</h1>
          <div style={chips}>
            {MOMENTS.map((m) => (
              <button key={m.id} style={chip(m.id === moment)} onClick={() => setMoment(m.id)}>
                {m.name}
              </button>
            ))}
          </div>
          {scrub && (
            <label style={row}>
              <span style={rowLabel}>Momento del paso</span>
              <input type="range" min={0} max={0.999} step={0.005} value={u} onChange={(e) => setU(Number(e.target.value))} style={range} />
              <button style={small} onClick={() => setPlaying(!playing)}>
                {playing ? '❚❚' : '▶'}
              </button>
            </label>
          )}
          <div style={chips}>
            {(['todo', 'manos', 'labios'] as const).map((kind) => (
              <button key={kind} style={chip(false)} onClick={() => setShot({ kind, n: shot.n + 1 })}>
                {{ todo: 'Ver todo', manos: 'Ver manos', labios: 'Ver labios' }[kind]}
              </button>
            ))}
          </div>
        </div>
        <div style={scroll}>
          <Controls moment={moment} onChange={changed} hasHair={rigsRef.current?.[1].hasHair ?? true} />
        </div>
        <div style={footer}>
          <span style={statusText}>{status === 'guardado' ? 'Guardado' : status === 'cambios' ? 'Hay cambios sin guardar' : status === 'guardando' ? 'Guardando…' : status}</span>
          <button style={secondary} onClick={revert} disabled={status === 'guardado'}>
            Deshacer
          </button>
          <button style={primary} onClick={save}>
            Guardar
          </button>
        </div>
      </div>
    </div>
  );
}

function useWide() {
  const query = '(min-width: 860px)';
  const [wide, setWide] = useState(() => window.matchMedia(query).matches);
  useEffect(() => {
    const media = window.matchMedia(query);
    const listener = () => setWide(media.matches);
    media.addEventListener('change', listener);
    return () => media.removeEventListener('change', listener);
  }, []);
  return wide;
}

const page: CSSProperties = { height: '100dvh', display: 'flex', background: COLORS.background, color: COLORS.text, overflow: 'hidden' };
const panel: CSSProperties = { display: 'flex', flexDirection: 'column', minHeight: 0, flex: '1 1 auto', borderLeft: `1px solid ${COLORS.line}` };
const header: CSSProperties = { padding: '12px 16px 8px', display: 'flex', flexDirection: 'column', gap: 8, borderBottom: `1px solid ${COLORS.line}` };
const heading: CSSProperties = { margin: 0, font: `italic 600 20px ${SERIF}` };
const chips: CSSProperties = { display: 'flex', gap: 6, flexWrap: 'wrap' };
const chip = (on: boolean): CSSProperties => ({
  padding: '7px 12px',
  borderRadius: 999,
  border: `1px solid ${on ? COLORS.candle : COLORS.line}`,
  background: on ? COLORS.candle : COLORS.surface,
  color: on ? COLORS.onCandle : COLORS.text,
  font: `600 13px ${SANS}`,
  touchAction: 'manipulation',
});
const scroll: CSSProperties = { flex: 1, overflowY: 'auto', padding: '8px 16px 16px', display: 'flex', flexDirection: 'column', gap: 10, minHeight: 0 };
const group: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, padding: '10px 12px', borderRadius: 12, background: COLORS.surface, border: `1px solid ${COLORS.line}` };
const groupTitle: CSSProperties = { margin: 0, font: `600 13px ${SANS}` };
const groupHint: CSSProperties = { margin: 0, font: `12px ${SANS}`, color: COLORS.text, opacity: 0.7 };
const row: CSSProperties = { display: 'grid', gridTemplateColumns: '112px 1fr 58px', alignItems: 'center', gap: 8, minHeight: 32 };
const rowLabel: CSSProperties = { font: `12px ${SANS}` };
const range: CSSProperties = { width: '100%', accentColor: COLORS.candle };
const number: CSSProperties = { width: '100%', padding: '4px 4px', borderRadius: 6, border: `1px solid ${COLORS.line}`, background: 'transparent', color: COLORS.text, font: `12px ${SANS}` };
const small: CSSProperties = { height: 30, borderRadius: 8, border: `1px solid ${COLORS.line}`, background: COLORS.surface, color: COLORS.text, font: `600 13px ${SANS}` };
const footer: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '10px 16px calc(10px + env(safe-area-inset-bottom))',
  borderTop: `1px solid ${COLORS.line}`,
};
const statusText: CSSProperties = { flex: 1, font: `12px ${SANS}`, opacity: 0.8 };
const primary: CSSProperties = { height: 40, padding: '0 18px', borderRadius: 12, border: 'none', background: COLORS.candle, color: COLORS.onCandle, font: `600 14px ${SANS}` };
const secondary: CSSProperties = { height: 40, padding: '0 14px', borderRadius: 12, border: `1px solid ${COLORS.line}`, background: 'transparent', color: COLORS.text, font: `500 14px ${SANS}` };
