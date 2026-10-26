import { Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import type { OrbitControls as Controls } from 'three-stdlib';
import { CharacterRig } from '../characters/CharacterRig';
import { FACES, hideModelEyes, OPEN_EYES, type EyeLook } from '../characters/faceEyes';
import { COLORS, PALETTE, SANS, SERIF } from '../ui/theme';
import { BaseScene, CANVAS_COLOR } from './BaseScene';

// Visor de desarrollo (?modelos=caras): cómo se verían los ojos nuevos de los personajes, en cada momento.
type Mode = 'ahora' | 'nuevos' | 'bailando' | 'beso' | 'felices' | 'mirandose';
const MODES: { id: Mode; label: string; note: string }[] = [
  { id: 'ahora', label: 'Ahora', note: 'Las ranuras de siempre, sin blanco ni brillo, y quietas.' },
  { id: 'nuevos', label: 'Ojos nuevos', note: 'Almendra con blanco crema, iris marrón y brillito; pestañas (en ella con colita), cejas finas. Parpadean cada tanto, a veces dos veces.' },
  { id: 'mirandose', label: 'Mirándose', note: 'Cerca o de la mano, los iris se van hacia el otro.' },
  { id: 'bailando', label: 'Bailando', note: 'Entrecerrados y tiernos: ella mira hacia arriba, a él; él, hacia abajo, a ella.' },
  { id: 'beso', label: 'Beso', note: 'Cerrados: queda la línea de las pestañas, curvada hacia abajo.' },
  { id: 'felices', label: 'Felices', note: 'Los arquitos de los chibis, al tomarse de la mano o al ganar un juego.' },
];

// Cuánto se giran el uno hacia el otro en cada momento (grados).
const TURN: Record<Mode, number> = { ahora: 0, nuevos: 0, mirandose: 22, bailando: 28, beso: 34, felices: 8 };

// Lo que hace cada uno (0: él, a la izquierda; 1: ella, a la derecha). Mirar al otro es hacia +x del personaje
// para él (su izquierda queda hacia ella) y hacia −x para ella.
function lookFor(mode: Mode, index: number, time: number): EyeLook {
  const toward = index === 0 ? 1 : -1;
  const drift = { gazeX: 0.25 * Math.sin(time * 0.6 + index * 2), gazeY: 0.15 * Math.sin(time * 0.43 + index) };
  switch (mode) {
    case 'mirandose':
      return { ...OPEN_EYES, gazeX: 0.8 * toward, gazeY: index === 0 ? -0.25 : 0.3, brows: 0.3 };
    case 'bailando':
      return { ...OPEN_EYES, open: index === 0 ? 0.72 : 0.8, gazeX: 0.55 * toward, gazeY: index === 0 ? -0.45 : 0.5, brows: 0.15 };
    case 'beso':
      return { ...OPEN_EYES, open: 0 };
    case 'felices':
      return { ...OPEN_EYES, happy: 1 };
    default:
      return { ...OPEN_EYES, ...drift };
  }
}

function Couple({ mode, brows }: { mode: Mode; brows: boolean }) {
  const el = useGLTF('/models/placeholder-el.glb');
  const ella = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [new CharacterRig(el), new CharacterRig(ella)] as const, [el, ella]);

  // En «Ahora» se ven las ranuras del modelo; con los ojos nuevos, se esconden.
  useEffect(() => {
    rigs.forEach((rig, i) => {
      hideModelEyes(rig.root, i === 0 ? FACES.el : FACES.ella, mode !== 'ahora');
      if (rig.eyes) rig.eyes.group.visible = mode !== 'ahora';
    });
  }, [mode, rigs]);

  useFrame(({ clock }, dt) => {
    const time = clock.elapsedTime;
    rigs.forEach((rig, i) => {
      const side = i === 0 ? -1 : 1;
      rig.root.position.set(side * 0.2, 0, 0);
      const turn = (TURN[mode] * Math.PI) / 180;
      rig.root.rotation.y += (-side * turn - rig.root.rotation.y) * (1 - Math.exp(-4 * dt));
      // Los ojos los mueve el personaje (y parpadea solo); acá solo se le dice cómo mirar en cada momento.
      rig.eyeOverride = lookFor(mode, i, time);
      rig.eyes?.group.children.forEach((child, k) => k % 2 === 1 && (child.visible = brows));
      rig.animate({ mode: 'walk', speed: 0 }, dt);
    });
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
    </>
  );
}

// Encuadres: los dos, o la cara de cada uno de cerca.
type Frame = 'dos' | 'el' | 'ella';
const FRAMES: Record<Frame, { camera: [number, number, number]; target: [number, number, number] }> = {
  dos: { camera: [0, 1.63, 1.55], target: [0, 1.6, 0] },
  el: { camera: [-0.2, 1.69, 0.5], target: [-0.2, 1.68, 0] },
  ella: { camera: [0.2, 1.52, 0.47], target: [0.2, 1.51, 0] },
};

function Framing({ frame }: { frame: Frame }) {
  const camera = useThree((state) => state.camera);
  const controls = useThree((state) => state.controls) as Controls | null;
  // Para mirar de muy cerca desde la consola: __eyeCam(x, y, z, mirarX, mirarY, mirarZ).
  useEffect(() => {
    (window as unknown as { __eyeCam: unknown }).__eyeCam = (...v: number[]) => {
      camera.position.set(v[0], v[1], v[2]);
      controls?.target.set(v[3], v[4], v[5]);
      controls?.update();
    };
  }, [camera, controls]);
  useEffect(() => {
    camera.position.set(...FRAMES[frame].camera);
    controls?.target.set(...FRAMES[frame].target);
    controls?.update();
  }, [frame, camera, controls]);
  return null;
}

export function FaceEyesPreview() {
  const [frame, setFrame] = useState<Frame>('dos');
  const [mode, setMode] = useState<Mode>('nuevos');
  const [brows, setBrows] = useState(true);
  const current = MODES.find((entry) => entry.id === mode)!;
  return (
    <div style={page}>
      <div style={{ flex: 1, minHeight: 0 }}>
        <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 28, position: FRAMES.dos.camera }}>
          <BaseScene />
          <Suspense fallback={null}>
            <Couple mode={mode} brows={brows} />
          </Suspense>
          <OrbitControls makeDefault enablePan={false} minDistance={0.2} maxDistance={4} />
          <Framing frame={frame} />
        </Canvas>
      </div>
      <div style={panel}>
        <h1 style={heading}>Ojos de los personajes</h1>
        <p style={caption}>{current.note}</p>
        <div style={chips}>
          {MODES.map((entry) => (
            <button key={entry.id} style={chip(entry.id === mode)} onClick={() => setMode(entry.id)}>
              {entry.label}
            </button>
          ))}
        </div>
        <div style={{ ...chips, marginTop: 8 }}>
          {(
            [
              ['dos', 'Los dos'],
              ['el', 'Él de cerca'],
              ['ella', 'Ella de cerca'],
            ] as const
          ).map(([id, label]) => (
            <button key={id} style={chip(id === frame, true)} onClick={() => setFrame(id)}>
              {label}
            </button>
          ))}
          <button style={chip(brows, true)} onClick={() => setBrows(!brows)}>
            {brows ? 'Con cejas' : 'Sin cejas'}
          </button>
        </div>
      </div>
    </div>
  );
}

const page: CSSProperties = { position: 'fixed', inset: 0, display: 'flex', flexDirection: 'column', background: PALETTE.dusk, color: COLORS.text };
const panel: CSSProperties = { padding: '10px 16px max(16px, env(safe-area-inset-bottom))', background: PALETTE.dusk };
const heading: CSSProperties = { margin: 0, font: `italic 22px ${SERIF}`, color: COLORS.text };
const caption: CSSProperties = { margin: '4px 0 10px', font: `13px ${SANS}`, color: COLORS.muted, minHeight: 34 };
const chips: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };
const chip = (active: boolean, quiet = false): CSSProperties => ({
  font: `600 13px ${SANS}`,
  padding: '9px 12px',
  borderRadius: 999,
  border: `1px solid ${alphaLine}`,
  background: active ? (quiet ? 'rgba(242, 219, 232, 0.18)' : COLORS.accent) : 'transparent',
  color: active && !quiet ? COLORS.onAccent : COLORS.text,
});
const alphaLine = 'rgba(242, 219, 232, 0.25)';
