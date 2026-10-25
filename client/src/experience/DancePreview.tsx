import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { CharacterRig } from '../characters/CharacterRig';
import { DANCE_STYLES, FABLE, createDance, dancePhase, figureAt, partnerPoses, pulseTime, type DanceStyle } from '@shared/dance.ts';
import { danceBody, updateDanceArmGoals } from '../couple/danceArms';
import { COLORS, PALETTE, SANS, SERIF } from '../ui/theme';

// Visor de desarrollo (?modelos=baile): las variantes del vals del claro, bailando a la vez, para elegir una.
// Se repite un tramo de la canción que incluye los giros de todas.
const LOOP_FROM = pulseTime(FABLE, 9) - 0.5;
const LOOP_TO = pulseTime(FABLE, 19);
// Para ir derecho a ver el giro: justo antes del primero (compás 15).
const SPIN_AT = pulseTime(FABLE, 15) - 1;
const START = { center: { x: 0, z: 0 }, heading: Math.PI / 2 };

// El reloj de la canción, compartido por todas: con música lo marca el audio; sin música, el tiempo que pasa.
type Clock = { songTime: number; paused?: boolean };

function Dancers({ style, clock }: { style: DanceStyle; clock: Clock }) {
  const el = useGLTF('/models/placeholder-el.glb');
  const ella = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [new CharacterRig(el), new CharacterRig(ella)] as const, [el, ella]);
  const dance = useMemo(() => createDance(FABLE), []);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 1 / 20);
    const phase = dancePhase(dance, clock.songTime);
    const figure = figureAt(style, START, phase);
    const poses = partnerPoses(figure.formation, figure.gap);
    poses[1].yaw += figure.spin;
    rigs.forEach((rig, i) => {
      rig.root.position.set(poses[i].pos.x, 0, poses[i].pos.z);
      rig.root.rotation.y = poses[i].yaw;
      rig.animate({ mode: 'dance', barU: phase.barU, pulse: phase.pulse, stepping: phase.stepping, stepIndex: phase.stepIndex, body: danceBody(figure, i) }, dt);
    });
    updateDanceArmGoals(rigs, 0, figure);
    rigs.forEach((rig) => rig.applyArmIK(dt));
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
    </>
  );
}

function Ticker({ clock, audio }: { clock: Clock; audio: HTMLAudioElement | null }) {
  useFrame((_, dt) => {
    if (clock.paused) return;
    if (audio && !audio.paused) {
      clock.songTime = audio.currentTime;
      if (audio.currentTime > LOOP_TO) audio.currentTime = LOOP_FROM;
      return;
    }
    clock.songTime += Math.min(dt, 0.1);
    if (clock.songTime > LOOP_TO) clock.songTime = LOOP_FROM;
  });
  return null;
}

export function DancePreview() {
  // Un solo reloj para las cuatro, así se comparan paso a paso.
  const clock = useRef<Clock>({ songTime: LOOP_FROM }).current;
  // Para revisar cuadro por cuadro desde la consola: __danceClock.paused = true; __danceClock.songTime = 20.
  if (import.meta.env.DEV) (window as unknown as { __danceClock: Clock }).__danceClock = clock;
  const audio = useMemo(() => new Audio('/audio/fable.m4a'), []);
  const [playing, setPlaying] = useState(false);
  useEffect(() => () => audio.pause(), [audio]);

  const toggleMusic = () => {
    if (playing) {
      audio.pause();
      setPlaying(false);
      return;
    }
    audio.currentTime = clock.songTime;
    void audio.play().then(() => setPlaying(true));
  };
  const toSpin = () => {
    clock.songTime = SPIN_AT;
    if (playing) audio.currentTime = SPIN_AT;
  };

  return (
    <div style={page}>
      <h1 style={heading}>El vals del claro</h1>
      <div style={buttons}>
        <button style={button} onClick={toggleMusic}>
          {playing ? 'Sin música' : 'Con música ♪'}
        </button>
        <button style={button} onClick={toSpin}>
          Ver el giro
        </button>
      </div>
      <div style={grid}>
        {DANCE_STYLES.map(({ id, name }) => (
          <div key={id} style={card}>
            <div style={{ height: 250 }}>
              <Canvas dpr={[1, 2]} camera={{ fov: 32, position: [3.1, 1.8, 3.1] }} onCreated={({ camera }) => camera.lookAt(0, 0.9, 0)}>
                <color attach="background" args={[PALETTE.dusk]} />
                <ambientLight intensity={1.4} />
                <directionalLight position={[2, 4, 3]} intensity={2.2} />
                <mesh rotation={[-Math.PI / 2, 0, 0]}>
                  <circleGeometry args={[2.2, 40]} />
                  <meshStandardMaterial color="#3a3150" roughness={1} />
                </mesh>
                {id === DANCE_STYLES[0].id && <Ticker clock={clock} audio={playing ? audio : null} />}
                <Suspense fallback={null}>
                  <Dancers style={id} clock={clock} />
                </Suspense>
              </Canvas>
            </div>
            <p style={caption}>{name}</p>
          </div>
        ))}
      </div>
    </div>
  );
}

const page: CSSProperties = {
  minHeight: '100dvh',
  padding: '16px 16px 24px',
  background: COLORS.background,
  display: 'flex',
  flexDirection: 'column',
  gap: 12,
  overflowY: 'auto',
};
const heading: CSSProperties = { margin: '4px 0', font: `italic 600 22px ${SERIF}`, color: COLORS.text, textAlign: 'center' };
const buttons: CSSProperties = { display: 'flex', gap: 8, justifyContent: 'center' };
const button: CSSProperties = {
  padding: '9px 16px',
  borderRadius: 999,
  border: `1px solid ${COLORS.line}`,
  background: COLORS.surface,
  color: COLORS.text,
  font: `600 14px ${SANS}`,
};
const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10 };
const card: CSSProperties = { borderRadius: 16, overflow: 'hidden', border: `1px solid ${COLORS.line}` };
const caption: CSSProperties = { margin: 0, padding: '8px 10px', font: `600 13px ${SANS}`, color: COLORS.text, background: COLORS.surface };
