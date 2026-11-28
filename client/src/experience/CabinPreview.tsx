import { CottageGardenPlants, CottageGardenControls, type CottageGardenStore, type GardenSelection } from '../house/CottageGarden';
import { previewGarden } from './previewGarden';
import { ContextSlot } from '../ui/ContextActions';
import { cabinPaths } from '@shared/world/cabinPaths.ts';
import { PathMesh } from '../world/WorldScene';
import { BED_ENTRY, BED_ENTRY_SECONDS, BED_EXIT_SECONDS } from '../couple/bedEntry';
import { QuickChat } from '../ui/QuickChat';
import { previewConnection } from './previewConnection';
import { Suspense, useEffect, useMemo, useState } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { Mesh, MeshLambertMaterial, MeshBasicMaterial, Vector3 } from 'three';
import { BED_AT, SIDE_GARDEN } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import { cottage, bed, cottageGlow } from '../garden/cottage';
import { createRandom } from '@shared/random.ts';
import { Cabin } from '../house/Cabin';
import { CharacterRig, HIS_SIT_SPREAD } from '../characters/CharacterRig';
import { TogetherAnimator } from '../couple/together';
import { coupleView } from '../couple/Couple';
import { CANVAS_COLOR } from './BaseScene';
import { BedMoment } from '../ui/TogetherControls';

const HOUSE: Item = { id: 'cabin-preview', x: 0, z: 0, r: 0, s: 1, v: 0 };
const PATHS = cabinPaths([{ id: 'casita-claro', points: [{ x: -1, z: 6 }, { x: -4, z: 20 }, { x: -3, z: 33 }], width: 1.6 }, { id: 'casita-feria', points: [{ x: -6, z: 4 }, { x: -20, z: 15 }, { x: -33, z: 31 }], width: 1.6 }], [HOUSE]);
const VIEWS = {
  exterior: { position: [16, 12, 23], target: [0, 1, 0] },
  entrada: { position: [12, 9, 22], target: [-2.5, .5, 7.6] },
  atras: { position: [-13, 8, -19], target: [0, .6, -3.5] },
  jardin: { position: [16, 7.5, 7], target: [8.3, .5, 0] },
  costados: { position: [19, 8, -11], target: [1, .9, -.4] },
  sala: { position: [10, 13, 17], target: [-1, 0, 0] },
  dormitorio: { position: [BED_AT.x + 3.5, 4.4, BED_AT.z + 5.3], target: [BED_AT.x, 0.7, BED_AT.z] },
} as const;
type View = keyof typeof VIEWS;
type ReviewControl = { view: View; resting: boolean; variant: number; entryTime: number | null; exitTime: number | null; replay: number; gettingUp: boolean };

function Scene({ view, gardenKeep, gardenSelection, onGardenSelect, ...control }: ReviewControl & { gardenKeep: CottageGardenStore; gardenSelection: GardenSelection; onGardenSelect: (selection: GardenSelection) => void }) {
  const { resting } = control;

  const { camera } = useThree();
  const meshes = useMemo(() => {
    const random = createRandom('cabin-preview');
    const shell = new Mesh(cottage(random), new MeshLambertMaterial({ vertexColors: true }));
    const mattress = new Mesh(bed(random), new MeshLambertMaterial({ vertexColors: true }));
    mattress.position.set(BED_AT.x, 0, BED_AT.z);
    const glow = new Mesh(cottageGlow(), new MeshBasicMaterial({ color: '#ffdb9c' }));
    return [shell, mattress, glow];
  }, []);
  useEffect(() => () => meshes.forEach(m => { m.geometry.dispose(); (m.material as MeshLambertMaterial).dispose(); }), [meshes]);
  useEffect(() => {
    camera.position.fromArray(VIEWS[view].position);
    camera.lookAt(new Vector3(...VIEWS[view].target));
  }, [view, camera]);
  useFrame(() => {
    if (!resting) {
      coupleView.x[0] = view === 'jardin' ? SIDE_GARDEN.x - 1.25 : ['exterior', 'entrada', 'costados', 'atras'].includes(view) ? 25 : view === 'sala' ? -2 : BED_AT.x;
      coupleView.z[0] = view === 'jardin' ? 0 : ['exterior', 'entrada', 'costados', 'atras'].includes(view) ? 25 : view === 'sala' ? 1 : BED_AT.z;
      if (view === 'jardin') coupleView.seat[0] = null;
      coupleView.x[1] = coupleView.x[0] + 0.6;
      coupleView.z[1] = coupleView.z[0];
    }
  });
  return <>
    <color attach="background" args={['#293c3b']} />
    <fog attach="fog" args={['#293c3b', 38, 95]} />
    <hemisphereLight args={['#ffe8d3', '#817168', 2.1]} />
    <directionalLight position={[-5, 12, 8]} color="#ffddb0" intensity={2.1} />
    <mesh rotation-x={-Math.PI / 2} position-y={-0.08}><planeGeometry args={[180, 180]} /><meshLambertMaterial color="#647668" /></mesh>
    {meshes.map((mesh, i) => <primitive key={i} object={mesh} />)}
    {PATHS.map(path => <PathMesh key={path.id} path={path} />)}
    <Cabin house={HOUSE} />
    <CottageGardenPlants keep={gardenKeep} house={HOUSE} selected={gardenSelection} onSelect={onGardenSelect} enabled={view === 'jardin' && !resting} seat={0} />
    <Suspense fallback={null}><People {...control} /></Suspense>
    <OrbitControls key={view} target={[...VIEWS[view].target]} minDistance={2} maxDistance={40} maxPolarAngle={Math.PI / 2.04} />
  </>;
}

function People({ resting, variant, entryTime, exitTime, replay, gettingUp }: Omit<ReviewControl, 'view'>) {
  const el = useGLTF('/models/placeholder-el.glb');
  const ella = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [Object.assign(new CharacterRig(el), { sitSpread: HIS_SIT_SPREAD }), new CharacterRig(ella)] as const, [el, ella]);
  const animator = useMemo(() => new TogetherAnimator(), [replay]);
  const clock = useMemo(() => ({ started: performance.now(), resting: false, replay: 0, exitAt: null as number | null }), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, .05);
    if (resting && (!clock.resting || clock.replay !== replay)) { clock.started = performance.now(); clock.exitAt = null; }
    if (!gettingUp) clock.exitAt = null;
    else if (clock.exitAt === null) clock.exitAt = performance.now();
    clock.replay = replay;
    clock.resting = resting;
    rigs.forEach((rig, i) => {
      rig.root.position.set(BED_AT.x + (i === 0 ? -1.7 : 1.7), 0.06, BED_AT.z + .45);
      rig.root.rotation.set(0, (i === 0 ? -1 : 1) * Math.PI / 2, 0);
      rig.setSitting(false);
      if (!resting) rig.animate({ mode: 'walk', speed: 0 }, dt);
    });
    animator.apply(rigs, resting ? { kind: 'cama', x: BED_AT.x, z: BED_AT.z, yaw: 0, startedAt: clock.started, variant, ...(clock.exitAt !== null ? { gettingUpAt: clock.exitAt } : {}) } : null, clock.exitAt !== null ? (clock.exitAt - clock.started) / 1000 + (exitTime ?? (performance.now() - clock.exitAt) / 1000) : entryTime ?? (performance.now() - clock.started) / 1000, .06, dt);
    rigs.forEach(rig => rig.root.updateMatrixWorld(true));
    animator.arms(rigs);
    rigs.forEach((rig, i) => {
      rig.applyArmIK(dt);
      if (resting) { coupleView.x[i] = rig.root.position.x; coupleView.z[i] = rig.root.position.z; }
    });
  });
  return <>{rigs.map((rig, i) => <primitive key={i} object={rig.root} />)}</>;
}

/** A data-free review of the real cabin geometry and couple animator. */
export function CabinPreview() {
  const [view, setView] = useState<View>('exterior');
  const gardenKeep = useMemo(() => previewGarden(), []);
  const [gardenSelection, setGardenSelection] = useState<GardenSelection>(null);
  const [resting, setResting] = useState(false);
  const [variant, setVariant] = useState(0);
  const [entryTime, setEntryTime] = useState<number | null>(null);
  const [replay, setReplay] = useState(0);
  const [gettingUp, setGettingUp] = useState(false);
  const [exitTime, setExitTime] = useState<number | null>(null);
  useEffect(() => {
    if (!gettingUp || exitTime !== null) return;
    const timer = window.setTimeout(() => { setResting(false); setGettingUp(false); setEntryTime(null); }, BED_EXIT_SECONDS * 1000 + 100);
    return () => window.clearTimeout(timer);
  }, [gettingUp, exitTime, replay]);
  return <>
    <Canvas {...CANVAS_COLOR} dpr={[1, 1.5]} camera={{ fov: 42, position: [16, 12, 23] }}><Scene gardenKeep={gardenKeep} gardenSelection={gardenSelection} onGardenSelect={setGardenSelection} view={view} resting={resting} variant={variant} entryTime={entryTime} exitTime={exitTime} replay={replay} gettingUp={gettingUp} /></Canvas>
    <header style={{ position: 'fixed', top: 'max(28px, env(safe-area-inset-top))', left: 28, color: '#f4e5d3', pointerEvents: 'none' }}>
      <div style={{ font: '500 10px system-ui', letterSpacing: '.28em', opacity: .7 }}>UN REFUGIO PARA LOS DOS</div>
      <h1 style={{ font: 'normal 34px Georgia, serif', margin: '9px 0' }}>Nuestra casita.</h1>
      <p style={{ font: '13px system-ui', opacity: .75 }}>El bosque afuera. Todo nuestro tiempo, aquí.</p>
    </header>
    {!resting && view !== 'jardin' && <nav style={{ position: 'fixed', bottom: 28, left: '50%', transform: 'translateX(-50%)', display: 'flex', flexWrap: 'wrap', justifyContent: 'center', width: 'min(94vw, 600px)', gap: 8 }}>
      {(Object.keys(VIEWS) as View[]).map(v => <button key={v} onClick={() => setView(v)} style={{ ...button, background: v === view ? '#dec4a5' : '#302d29ed', color: v === view ? '#302d29' : '#f4e5d3' }}>{({ exterior: 'El porche', entrada: 'La entrada', costados: 'Los costados', atras: 'Detrás', jardin: 'El jardincito', sala: 'La casa', dormitorio: 'Nuestro rincón' })[v]}</button>)}
      <button style={{ ...button, background: '#dec4a5', color: '#302d29' }} onClick={() => { setView('dormitorio'); setEntryTime(null); setGettingUp(false); setResting(true); }}>Un ratito juntos ♡</button>
    </nav>}
    {view === 'jardin' && !resting && <>
      <button style={{ ...button, position: 'fixed', top: 150, left: 28 }} onClick={() => { setGardenSelection(null); setView('exterior'); }}>Volver a la casa</button>
      <CottageGardenControls keep={gardenKeep} house={HOUSE} selected={gardenSelection} onSelect={setGardenSelection} enabled seat={0} />
      <ContextSlot /><PreviewChat />
      <div style={{ position: 'fixed', top: 204, left: 28, maxWidth: 270, color: '#e4d4c4', font: '12px system-ui', pointerEvents: 'none' }}>Prueba plantar y regar. Los cambios de esta vista no se guardan en tu partida.</div>
    </>}
    {resting && <details style={{ position: 'fixed', top: 140, left: 28, color: '#f4e5d3', font: '13px system-ui', maxWidth: 'calc(100vw - 56px)' }}>
      <summary>{gettingUp ? 'Revisar salida' : 'Revisar entrada'}</summary>
      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginTop: 8 }}>
        {!gettingUp && ([['De pie', BED_ENTRY.approach * 0.55], ['Sentados', BED_ENTRY.approach + BED_ENTRY.sit], ['Recostados', BED_ENTRY_SECONDS - BED_ENTRY.settle], ['Abrazo', BED_ENTRY_SECONDS]] as const).map(([label, time]) => <button style={button} key={label} onClick={() => setEntryTime(time)}>{label}</button>)}
        {!gettingUp && <button style={button} onClick={() => { setGettingUp(true); setExitTime(0); }}>Probar salida</button>}
        {gettingUp && ([['Abrazados', 0], ['Separarnos', 0.6], ['Sentados', 1.65], ['De pie', 2.35], ['Fuera', BED_EXIT_SECONDS]] as const).map(([label, time]) => <button style={button} key={label} onClick={() => setExitTime(time)}>{label}</button>)}
        <button style={button} onClick={() => { setEntryTime(null); setExitTime(null); setReplay(n => n + 1); }}>Animar</button>
      </div>
    </details>}
    {resting && <PreviewChat />}
    {resting && <BedMoment variant={variant} disabled={gettingUp} gettingUp={gettingUp} onVariant={setVariant} onLeave={() => { setGettingUp(true); setExitTime(null); }} />}
  </>;
}
const button = { border: '1px solid #d8c3a54d', borderRadius: 999, padding: '13px 20px', color: '#f4e5d3', background: '#302d29ed', font: '500 13px system-ui', minHeight: 44, cursor: 'pointer' };

// Review the real chat controls without sending messages or opening a game connection.
function PreviewChat() {
  const { net } = useMemo(() => previewConnection(), []);
  return <QuickChat net={net} />;
}
