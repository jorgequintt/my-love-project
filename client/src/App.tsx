import { Suspense, useState, type CSSProperties } from 'react';
import { Canvas } from '@react-three/fiber';
import { OrbitControls } from '@react-three/drei';
import { Character, type CharacterAction } from './Character';

const EL_URL = '/models/placeholder-el.glb';
const ELLA_URL = '/models/placeholder-ella.glb';

export function App() {
  const [action, setAction] = useState<CharacterAction>('Idle');
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [lowRes, setLowRes] = useState(true);

  return (
    <>
      <Canvas
        key={lowRes ? 'low' : 'full'}
        dpr={lowRes ? 0.35 : [1, 2]}
        gl={{ antialias: !lowRes }}
        style={{ imageRendering: lowRes ? 'pixelated' : 'auto' }}
        camera={{ position: [0, 1.3, 3.6], fov: 40 }}
      >
        <color attach="background" args={['#2a3138']} />
        <fog attach="fog" args={['#2a3138', 6, 16]} />
        <hemisphereLight args={['#dfe6d2', '#3a3326', 1.1]} />
        <directionalLight position={[2, 4, 3]} intensity={1.6} />
        <mesh rotation-x={-Math.PI / 2}>
          <circleGeometry args={[12, 24]} />
          <meshStandardMaterial color="#4b5a3c" roughness={1} />
        </mesh>
        <Suspense fallback={null}>
          <Character url={EL_URL} action={action} showSkeleton={showSkeleton} position={[-0.45, 0, 0]} />
          <Character url={ELLA_URL} action={action} showSkeleton={showSkeleton} position={[0.45, 0, 0]} />
        </Suspense>
        <OrbitControls target={[0, 0.9, 0]} />
      </Canvas>

      <div style={toolbar}>
        <button style={button(action === 'Idle')} onClick={() => setAction('Idle')}>
          Idle
        </button>
        <button style={button(action === 'Walk')} onClick={() => setAction('Walk')}>
          Walk
        </button>
        <button style={button(showSkeleton)} onClick={() => setShowSkeleton((v) => !v)}>
          Esqueleto
        </button>
        <button style={button(lowRes)} onClick={() => setLowRes((v) => !v)}>
          Baja resolución
        </button>
      </div>
    </>
  );
}

const toolbar: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 'max(16px, env(safe-area-inset-bottom))',
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'center',
  gap: 8,
  padding: '0 16px',
};

const button = (active: boolean): CSSProperties => ({
  font: '600 14px system-ui, sans-serif',
  padding: '10px 14px',
  borderRadius: 8,
  border: '1px solid #8a8f86',
  background: active ? '#e9dfc9' : 'rgba(20, 22, 24, 0.7)',
  color: active ? '#1d2126' : '#e9dfc9',
});
