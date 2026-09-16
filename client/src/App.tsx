import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import { Grid } from '@react-three/drei';
import { Couple } from './couple/Couple';
import { InputState } from './couple/input';
import { HandButton, Joystick } from './ui/TouchControls';

export function App() {
  const input = useMemo(() => new InputState(), []);
  const [controlled, setControlled] = useState<0 | 1>(1);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [devHands, setDevHands] = useState<[boolean, boolean]>([false, false]);
  const statusRef = useRef<HTMLDivElement>(null);

  useEffect(() => input.attach(), [input]);
  useEffect(() => {
    input.touchTarget = controlled;
  }, [input, controlled]);
  useEffect(() => {
    input.devHands = devHands;
  }, [input, devHands]);

  const toggleDevHand = (index: 0 | 1) => {
    const fixing = !devHands[index];
    // Fixing a hand means someone else is walking, so hand the touch controls to the other character.
    if (fixing && controlled === index) setControlled(index === 0 ? 1 : 0);
    setDevHands(index === 0 ? [fixing, devHands[1]] : [devHands[0], fixing]);
  };

  return (
    <>
      <Canvas dpr={[1, 2]} camera={{ fov: 45 }}>
        <color attach="background" args={['#2a3138']} />
        <fog attach="fog" args={['#2a3138', 10, 28]} />
        <hemisphereLight args={['#dfe6d2', '#3a3326', 1.1]} />
        <directionalLight position={[2, 4, 3]} intensity={1.6} />
        <mesh rotation-x={-Math.PI / 2} position-y={-0.002}>
          <planeGeometry args={[80, 80]} />
          <meshStandardMaterial color="#4b5a3c" roughness={1} />
        </mesh>
        <Grid infiniteGrid cellSize={1} sectionSize={5} cellColor="#5b6b49" sectionColor="#76875f" fadeDistance={28} />
        <Suspense fallback={null}>
          <Couple input={input} showSkeleton={showSkeleton} statusRef={statusRef} />
        </Suspense>
      </Canvas>

      <div style={topBar}>
        <div style={row}>
          <span style={label}>Controlas:</span>
          <button style={button(controlled === 0)} onClick={() => setControlled(0)}>
            Él
          </button>
          <button style={button(controlled === 1)} onClick={() => setControlled(1)}>
            Ella
          </button>
          <button style={button(showSkeleton)} onClick={() => setShowSkeleton((v) => !v)}>
            Esqueleto
          </button>
          <button style={devButton(devHands[0])} onClick={() => toggleDevHand(0)}>
            Dev: mano de Él {devHands[0] ? 'fija' : 'libre'}
          </button>
          <button style={devButton(devHands[1])} onClick={() => toggleDevHand(1)}>
            Dev: mano de Ella {devHands[1] ? 'fija' : 'libre'}
          </button>
        </div>
        <div ref={statusRef} style={status} />
        <div style={hint}>Teclado — Él: WASD + E · Ella: flechas + Enter</div>
      </div>

      <Joystick input={input} />
      <HandButton input={input} />
    </>
  );
}

const topBar: CSSProperties = {
  position: 'fixed',
  top: 'max(12px, env(safe-area-inset-top))',
  left: 16,
  right: 16,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  pointerEvents: 'none',
  font: '13px system-ui, sans-serif',
  color: '#e9dfc9',
  textAlign: 'center',
};

const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', alignItems: 'center', gap: 6, pointerEvents: 'auto' };
const label: CSSProperties = { opacity: 0.8 };
const status: CSSProperties = { fontVariantNumeric: 'tabular-nums', textShadow: '0 1px 2px #000' };
const hint: CSSProperties = { opacity: 0.6, fontSize: 12 };

const devButton = (active: boolean): CSSProperties => ({
  ...button(active),
  border: '1px dashed #d9a25f',
  ...(active ? { background: '#d9a25f' } : { color: '#d9a25f' }),
});

const button = (active: boolean): CSSProperties => ({
  font: '600 13px system-ui, sans-serif',
  padding: '7px 12px',
  borderRadius: 8,
  border: '1px solid #8a8f86',
  background: active ? '#e9dfc9' : 'rgba(20, 22, 24, 0.7)',
  color: active ? '#1d2126' : '#e9dfc9',
});
