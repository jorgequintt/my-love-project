import { Suspense, useMemo, type CSSProperties } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Chibi, type EyeStyle } from '../minigames/Chibi';
import { COLORS, PALETTE, SANS, SERIF } from '../ui/theme';

// Visor de desarrollo (?modelos=ojos): los ojos de los chibis de cerca, quietos y festejando, y los otros estilos.
const OPTIONS: { style: EyeStyle; cheer?: boolean; label: string }[] = [
  { style: 'sparkle', label: 'Puntitos con brillo (los de siempre)' },
  { style: 'sparkle', cheer: true, label: 'Al festejar: arquitos felices' },
  { style: 'dots', label: 'Otros estilos · puntitos' },
];

function Pair({ style, cheer }: { style: EyeStyle; cheer?: boolean }) {
  const el = useGLTF('/models/placeholder-el-chibi.glb');
  const ella = useGLTF('/models/placeholder-ella-chibi.glb');
  const chibis = useMemo(() => [new Chibi(el, 1, style), new Chibi(ella, 1, style)] as const, [el, ella, style]);
  chibis[0].root.position.set(-0.3, 0, 0);
  chibis[1].root.position.set(0.3, 0, 0);

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    chibis.forEach((chibi, i) => {
      chibi.reset();
      if (cheer) {
        chibi.root.position.y = chibi.celebrate(t * 1000);
        return;
      }
      chibi.arm('Left', 78, 0);
      chibi.arm('Right', 78, 0);
      // Se miran un poquito y se mecen, para ver los ojos con algo de giro.
      chibi.turn('Head', 4 * Math.sin(t * 1.3 + i), (i === 0 ? 1 : -1) * (12 + 8 * Math.sin(t * 0.7)), 0);
    });
  });

  return (
    <>
      <primitive object={chibis[0].root} />
      <primitive object={chibis[1].root} />
    </>
  );
}

export function EyesPreview() {
  return (
    <div style={page}>
      <h1 style={heading}>Ojos de los chibis</h1>
      {OPTIONS.map(({ style, cheer, label }) => (
        <div key={label} style={card}>
          <div style={{ height: 170 }}>
            <Canvas dpr={[1, 2]} camera={{ fov: 30, position: [0, 1.15, 2.3] }} onCreated={({ camera }) => camera.lookAt(0, 1.08, 0)}>
              <color attach="background" args={[PALETTE.dusk]} />
              <ambientLight intensity={1.6} />
              <directionalLight position={[2, 3, 4]} intensity={2.2} />
              <Suspense fallback={null}>
                <Pair style={style} cheer={cheer} />
              </Suspense>
            </Canvas>
          </div>
          <p style={caption}>{label}</p>
        </div>
      ))}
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
const card: CSSProperties = { borderRadius: 16, overflow: 'hidden', border: `1px solid ${COLORS.line}` };
const caption: CSSProperties = { margin: 0, padding: '8px 12px', font: `600 14px ${SANS}`, color: COLORS.text, background: COLORS.surface };
