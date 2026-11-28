import { ChatPreview } from './ChatPreview';
import { ComfortPreview } from './ComfortPreview';
import { BonePoseEditor } from './BonePoseEditor';
import { CabinPreview } from './CabinPreview';
import { Suspense, useMemo, useState, type CSSProperties } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { PLACEHOLDER_SONG, pulseDuration } from '@shared/dance.ts';
import { CharacterRig } from '../characters/CharacterRig';
import { COLORS } from '../ui/theme';
import { BaseScene, CANVAS_COLOR } from './BaseScene';
import { DancePreview } from './DancePreview';
import { PoseEditor } from './PoseEditor';
import { EyesPreview } from './EyesPreview';
import { FaceEyesPreview } from './FaceEyesPreview';
import { TogetherPreview } from './TogetherPreview';

// Visor de desarrollo (?modelos): los dos personajes de cerca, girando la cámara, con cada animación.
// ?modelos=chibi muestra las versiones de los minijuegos; ?modelos=ojos, los estilos de ojos de los chibis;
// ?modelos=baile, las variantes del vals del claro; ?modelos=pose, el editor de poses del baile;
// ?modelos=caras, los ojos nuevos de los personajes; ?modelos=juntos, las interacciones de los dos.
const FOCUS = new URLSearchParams(location.search).get('modelos');
const CHIBI = FOCUS === 'chibi';
const MODELS = CHIBI
  ? { el: '/models/placeholder-el-chibi.glb', ella: '/models/placeholder-ella-chibi.glb' }
  : { el: '/models/placeholder-el.glb', ella: '/models/placeholder-ella.glb' };
type Pose = 'quietos' | 'caminar' | 'baile';

function Characters({ pose }: { pose: Pose }) {
  const el = useGLTF(MODELS.el);
  const ella = useGLTF(MODELS.ella);
  const rigs = useMemo(() => [new CharacterRig(el), new CharacterRig(ella)] as const, [el, ella]);
  const clock = useMemo(() => ({ t: 0 }), []);

  useFrame((_, dt) => {
    clock.t += dt;
    rigs.forEach((rig, i) => {
      rig.root.position.set(i === 0 ? -0.45 : 0.45, 0, 0);
      if (pose === 'baile') {
        const beats = clock.t / pulseDuration(PLACEHOLDER_SONG);
        const pulse = Math.floor(beats);
        rig.animate({ mode: 'dance', barU: beats - pulse, pulse, stepping: true, stepIndex: pulse }, dt);
      } else {
        rig.animate({ mode: 'walk', speed: pose === 'caminar' ? 1.25 : 0 }, dt);
      }
    });
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
    </>
  );
}

// ?modelos=el o ?modelos=ella acerca la cámara a la cara de cada uno.
const CLOSE_UP = FOCUS === 'el' ? { x: -0.45, y: 1.67 } : FOCUS === 'ella' ? { x: 0.45, y: 1.52 } : null;

export function ModelViewer() {
  if (FOCUS === 'chat') return <ChatPreview />;
  if (FOCUS === 'confort') return <ComfortPreview />;
  if (FOCUS === 'casa') return <CabinPreview />;
  if (FOCUS === 'baile') return <DancePreview />;
  if (FOCUS === 'pose') return <BonePoseEditor />;
  if (FOCUS === 'pose-numeros') return <PoseEditor />;
  if (FOCUS === 'caras') return <FaceEyesPreview />;
  if (FOCUS === 'juntos') return <TogetherPreview />;
  return FOCUS === 'ojos' ? <EyesPreview /> : <Viewer />;
}

function Viewer() {
  const [pose, setPose] = useState<Pose>('quietos');
  return (
    <>
      <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 35, position: CLOSE_UP ? [CLOSE_UP.x, CLOSE_UP.y, 0.9] : CHIBI ? [0, 0.9, 3.4] : [0, 1.3, 3.6] }}>
        <BaseScene />
        <Suspense fallback={null}>
          <Characters pose={pose} />
        </Suspense>
        <OrbitControls target={CLOSE_UP ? [CLOSE_UP.x, CLOSE_UP.y, 0] : CHIBI ? [0, 0.6, 0] : [0, 0.95, 0]} enablePan={false} minDistance={0.3} maxDistance={8} />
      </Canvas>
      <div style={bar}>
        {(['quietos', 'caminar', 'baile'] as const).map((option) => (
          <button key={option} style={chip(option === pose)} onClick={() => setPose(option)}>
            {option}
          </button>
        ))}
      </div>
    </>
  );
}

const bar: CSSProperties = { position: 'fixed', left: 0, right: 0, bottom: 'max(20px, env(safe-area-inset-bottom))', display: 'flex', justifyContent: 'center', gap: 8 };
const chip = (active: boolean): CSSProperties => ({
  font: '600 14px system-ui, sans-serif',
  padding: '8px 14px',
  borderRadius: 20,
  border: `1px solid ${COLORS.overlayLine}`,
  background: active ? COLORS.candle : COLORS.overlay,
  color: active ? COLORS.onCandle : COLORS.overlayText,
});
