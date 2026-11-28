import { InputState } from '../couple/input';
import { SeatControls } from '../ui/SeatControls';
import { standingSpot } from '@shared/benches.ts';
import { nearbySeating, seatedPair, seatingAnchor, seatingExit, togetherSeating, SEAT_ENTRY_SECONDS } from '@shared/seating.ts';
import { SeatedPoseAnimator, seatedSideToward } from '../couple/seatedArms';
import { TogetherTargets } from '../couple/TogetherTargets';
import { Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, useGLTF } from '@react-three/drei';
import { Mesh, MeshLambertMaterial, MeshBasicMaterial, Vector3 } from 'three';
import { BED_AT, bedExit, FIRE_AT, FIRE_BENCH, toWorld } from '@shared/world/cottage.ts';
import { BED_EXIT_SECONDS } from '@shared/bedMotion.ts';
import { DEFAULT_BODY_PARAMS } from '@shared/protocol.ts';
import { createCouple, stepCouple } from '@shared/simulation.ts';
import { prepareApproach } from '@shared/approach.ts';
import { togetherAnchor, canChainTogether, TOGETHER_SECONDS } from '@shared/together.ts';
import { changeJukebox } from '@shared/jukebox.ts';
import { FABLE } from '@shared/dance.ts';
import { worldCollision } from '@shared/world/world.ts';
import { createRandom } from '@shared/random.ts';
import type { Item, WorldDoc } from '@shared/world/types.ts';
import { cottage, bed, cottageGlow } from '../garden/cottage';
import { Cabin } from '../house/Cabin';
import { CharacterRig, HIS_SIT_SPREAD } from '../characters/CharacterRig';
import { TogetherAnimator } from '../couple/together';
import { SongPlayer } from '../couple/SongPlayer';
import { coupleView, publishSeatStatus } from '../couple/Couple';
import { previewConnection } from './previewConnection';
import { JukeboxModel, useJukebox } from '../music/Jukebox';
import { TogetherControls } from '../ui/TogetherControls';
import { QuickChat } from '../ui/QuickChat';
import { ContextSlot } from '../ui/ContextActions';
import { CANVAS_COLOR } from './BaseScene';

const HOUSE: Item = { id: 'comfort-preview', x: 0, z: 0, r: 0, s: 1, v: 0 };
const BED: Item = { id: 'bed', ...BED_AT, r: 0, s: 1, v: 0 };
const WORLD = worldCollision({ objects: { cottage: [HOUSE], bed: [BED] }, ponds: [], walkRadius: 40 } as unknown as WorldDoc);
const VIEWS = { sala: { at: [7.7, 9, 13], look: [0, .4, 0] }, cama: { at: [8.3, 5, 1.8], look: [BED_AT.x, .5, BED_AT.z] }, rocola: { at: [3.9, 2.05, 4.8], look: [6.25, .8, 2.5] } };
type View = keyof typeof VIEWS;

/** Uses real routing, rig, audio and touch controls, with no connection or writes to a game room. */
export function ComfortPreview() {
  const [view, setView] = useState<View>('sala');
  const [controlled, setControlled] = useState<0 | 1>(0);
  const inputs = useMemo(() => ([0, 1] as const).map(who => { const input = new InputState(); input.touchTarget = who; return input; }) as [InputState, InputState], []);
  const input = inputs[controlled];
  const model = useMemo(() => ({ state: createCouple({ x: -1.5, z: .8 }, { x: -.5, z: 1.5 }, 0), animator: new TogetherAnimator() }), []);
  const { net, notify } = useMemo(() => {
    const preview = previewConnection((message, net) => {
      if (message.type === 'seatedShoulder' && seatedPair(WORLD.seats ?? [], model.state.bodies)) inputs.forEach(input => { input.cuddle = message.leaning; });
      if (message.type === 'jukebox') net.jukebox = changeJukebox(net.jukebox, message.command, performance.now());
      if (message.type === 'propose') net.proposal = { kind: message.kind, from: 1, bench: message.bench };
      if (message.type === 'respond') {
        const proposal = net.proposal, kind = proposal?.kind; net.proposal = null;
        if (!message.accept || !kind || kind === 'dance' || kind === 'kiss') return;
        const current = net.together, chain = canChainTogether(current, kind);
        if (current && ['sentados', 'regazo'].includes(current.kind) && performance.now() < current.startedAt + SEAT_ENTRY_SECONDS * 1000) return;
        const seating = kind === 'regazo' ? togetherSeating(current) ?? seatedPair(WORLD.seats ?? [], model.state.bodies) : kind === 'sentados' ? current?.seating ?? nearbySeating(WORLD.seats ?? [], model.state.bodies, 0, proposal?.bench) : null;
        if (['sentados', 'regazo'].includes(kind) && !seating) return;
        if (current?.kind === 'regazo' && kind === 'sentados' && seating?.indices) {
          model.state.bodies.forEach((body, i) => { const spot = seating.spots[i]; body.seat = seating.indices![i]; body.pos = { x: spot.x, z: spot.z }; body.yaw = spot.yaw; inputs[i].sit(body.seat); });
          model.state.together = null; net.together = null; return;
        }
        inputs.forEach(input => input.sit(null));
        const anchor = seating ? seatingAnchor(seating, kind === 'regazo') : chain && current ? current : kind === 'cama' ? { x: BED.x, z: BED.z, yaw: BED.r } : kind === 'fogata' ? { ...toWorld(HOUSE, FIRE_BENCH.x, FIRE_BENCH.z), yaw: Math.PI } : togetherAnchor(kind, model.state.bodies[0], model.state.bodies[1]);
        const approach = chain || kind === 'regazo' ? undefined : prepareApproach({ ...anchor, kind, ...(seating ? { seating } : {}) }, model.state.bodies, WORLD) ?? undefined;
        if (!chain && kind !== 'regazo' && !approach) return;
        net.together = { kind, x: anchor.x, z: anchor.z, yaw: anchor.yaw, startedAt: performance.now() + (approach?.duration ?? 0) * 1000, variant: 0, approach, ...(seating ? { seating } : {}) };
      }
      if (message.type === 'togetherVariant' && net.together) net.together = { ...net.together, variant: message.variant };
      if (message.type === 'togetherEnd' && net.together) {
        if (net.together.kind === 'cama' && performance.now() >= net.together.startedAt) net.together = { ...net.together, gettingUpAt: performance.now() };
        else {
          if (net.together.seating && performance.now() >= net.together.startedAt) model.state.bodies.forEach((body, i) => { const exit = seatingExit(net.together!.seating!, i as 0 | 1); body.pos = exit.pos; body.yaw = exit.yaw; });
          net.together = null;
        }
      }
    });
    preview.net.seat = 0; preview.net.serverNow = () => performance.now(); Object.defineProperty(preview.net, 'clockReady', { get: () => true });
    return preview;
  }, [model, inputs]);
  const song = useMemo(() => new SongPlayer(FABLE), []), music = useJukebox(song, net, false, HOUSE);
  const fire = toWorld(HOUSE, FIRE_AT.x, FIRE_AT.z);
  const reset = (rocola = false) => { inputs.forEach(input => input.sit(null)); net.together = null; net.proposal = null; model.animator = new TogetherAnimator(); model.state = createCouple(rocola ? { x: 5.1, z: .6 } : { x: -1.5, z: .8 }, rocola ? { x: 5.3, z: 1.3 } : { x: -.5, z: 1.5 }, 0); notify(); };
  const goToSeat = () => {
    inputs.forEach(input => input.sit(null));
    const bench = WORLD.seats!.find(spot => !spot.lie)!.bench;
    const spots = WORLD.seats!.filter(spot => spot.bench === bench);
    const positions = spots.map(spot => { const stand = standingSpot(spot); return { x: stand.x + Math.sin(spot.yaw) * .8, z: stand.z + Math.cos(spot.yaw) * .8 }; });
    net.together = null; model.animator = new TogetherAnimator();
    model.state = createCouple(positions[0], positions[1], spots[0].yaw);
    net.proposal = null; notify();
  };
  return <>
    <Canvas {...CANVAS_COLOR} dpr={[1, 1.5]} camera={{ fov: 42, position: [7.7, 9, 13] }}>
      <color attach="background" args={['#293c3b']} /><hemisphereLight args={['#ffe8d3', '#817168', 2.1]} /><directionalLight position={[-5, 12, 8]} color="#ffddb0" intensity={2.1} />
      <mesh rotation-x={-Math.PI / 2} position-y={-.08}><planeGeometry args={[100, 100]} /><meshLambertMaterial color="#647668" /></mesh>
      <PreviewHouse /><Cabin house={HOUSE} /><TogetherTargets onSeat={index => input.sit(index)} net={net} house={HOUSE} bed={BED} seats={WORLD.seats} /><JukeboxModel house={HOUSE} playing={music.playing} onOpen={music.open} />
      <Suspense fallback={null}><People model={model} net={net} notify={notify} inputs={inputs} /></Suspense>
      <PreviewCamera view={view} />
    </Canvas>
    <header style={{ position: 'fixed', top: 14, left: 14, color: '#f4e5d3', font: '13px system-ui', maxWidth: 'calc(100vw - 85px)' }}><strong>Casa, encuentros y rocola</strong><p style={{ margin: '5px 0', fontSize: 11, opacity: .7 }}>Vista de prueba · Tu partida queda intacta</p></header>
    <details style={{ position: 'fixed', left: 14, top: 75, color: '#f4e5d3', font: '12px system-ui', zIndex: 3, maxWidth: 'calc(100vw - 80px)', background: '#302d29ed', borderRadius: 12, padding: 10 }}><summary style={{ minHeight: 30, cursor: 'pointer' }}>Probar encuentros y cámaras</summary><div style={{ display: 'flex', gap: 5, flexWrap: 'wrap', maxWidth: 420, marginTop: 8 }}>{(['cama', 'sentados', 'fogata', 'manos'] as const).map(kind => <button key={kind} style={button} onClick={() => { if (kind === 'sentados') goToSeat(); else net.send({ type: 'propose', kind }); }}>{({ cama: 'Invitación a la cama', sentados: 'Ir al sofá', fogata: 'Invitación a la fogata', manos: 'Tomarnos de las manos' })[kind]}</button>)}<button style={button} onClick={() => { const who = controlled === 0 ? 1 : 0; net.seat = who; setControlled(who); notify(); }}>Controlar a {controlled === 0 ? 'Ella' : 'Él'}</button><button style={button} onClick={() => { reset(); setView('sala'); }}>Reiniciar prueba</button>{(['sala', 'cama', 'rocola'] as const).map(view => <button style={button} key={view} onClick={() => { if (view === 'rocola') reset(true); setView(view); }}>{({ sala: 'Ver la casa', cama: 'Ver dormitorio', rocola: 'Ver rocola' })[view]}</button>)}</div></details>
    <SeatControls input={input} net={net} seats={WORLD.seats ?? []} paired seat={controlled} />
    <TogetherControls net={net} hidden={false} bed={BED} fire={fire} seats={WORLD.seats} />
    <ContextSlot />{music.controls}<QuickChat net={net} />
  </>;
}
const button: CSSProperties = { minHeight: 44, border: '1px solid #d8c3a54d', borderRadius: 12, padding: '8px 12px', color: '#f4e5d3', background: '#4b4039', font: '12px system-ui', cursor: 'pointer' };
function PreviewCamera({ view }: { view: View }) {
  const { camera } = useThree(); useEffect(() => { camera.position.fromArray(VIEWS[view].at); camera.lookAt(new Vector3(...VIEWS[view].look)); }, [camera, view]);
  return <OrbitControls key={view} target={new Vector3(...VIEWS[view].look)} minDistance={1} maxDistance={30} maxPolarAngle={Math.PI / 2.04} />;
}
function PreviewHouse() {
  const meshes = useMemo(() => { const random = createRandom('comfort-preview'); const shell = new Mesh(cottage(random), new MeshLambertMaterial({ vertexColors: true })), mattress = new Mesh(bed(random), new MeshLambertMaterial({ vertexColors: true })), glow = new Mesh(cottageGlow(), new MeshBasicMaterial({ color: '#ffdb9c' })); mattress.position.set(BED.x, 0, BED.z); return [shell, mattress, glow]; }, []);
  useEffect(() => () => meshes.forEach(m => { m.geometry.dispose(); (m.material as MeshLambertMaterial).dispose(); }), [meshes]); return <>{meshes.map((mesh, i) => <primitive object={mesh} key={i} />)}</>;
}
function People({ model, net, notify, inputs }: { model: { state: ReturnType<typeof createCouple>; animator: TogetherAnimator }; net: ReturnType<typeof previewConnection>['net']; notify: () => void; inputs: [InputState, InputState] }) {
  const a = useGLTF('/models/placeholder-el.glb'), b = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [Object.assign(new CharacterRig(a), { sitSpread: HIS_SIT_SPREAD }), new CharacterRig(b)] as const, [a, b]);
  const seatedAnim = useMemo(() => new SeatedPoseAnimator(), []);
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, .05), now = performance.now(), together = net.together;
    if (together?.gettingUpAt !== undefined && now > together.gettingUpAt + BED_EXIT_SECONDS * 1000) { net.together = null; model.state.bodies.forEach((b, i) => { b.pos = bedExit(BED, i as 0 | 1); }); notify(); }
    if (together?.kind === 'beso' && now > together.startedAt + TOGETHER_SECONDS.beso! * 1000) { net.together = { ...together, kind: 'manos', startedAt: now }; notify(); }
    if (net.together && !model.state.together) inputs.forEach(input => input.sit(null));
    model.state.together = net.together; stepCouple(model.state, DEFAULT_BODY_PARAMS, [inputs[0].read(0), inputs[1].read(1)], dt, WORLD, now);
    rigs.forEach((rig, i) => { const body = model.state.bodies[i]; rig.root.position.set(body.pos.x, 0, body.pos.z); rig.root.rotation.set(0, body.yaw, 0); if (!net.together) { rig.setSitting(body.seat !== null); rig.setLean(i === 1 && body.cuddling ? seatedSideToward(rig, rigs[0]) : 0); } if (!(net.together?.approach && (now < net.together.startedAt || ['fogata', 'sentados'].includes(net.together.kind))) && !['cama', 'picnic', 'manos', 'beso', 'sentados', 'regazo'].includes(net.together?.kind ?? '')) rig.animate({ mode: 'walk', speed: body.speed }, dt); });
    model.animator.apply(rigs, net.together, net.together ? (now - net.together.startedAt) / 1000 : 0, 0, dt); rigs.forEach(rig => rig.root.updateMatrixWorld(true)); model.animator.arms(rigs);
    seatedAnim.apply(rigs, model.state, WORLD.seats ?? [], dt, model.animator.busy);
    inputs.forEach((input, i) => publishSeatStatus(input, model.state, i as 0 | 1, net.together ? [] : WORLD.seats ?? []));
    rigs.forEach((rig, i) => { rig.applyArmIK(dt); coupleView.x[i] = rig.root.position.x; coupleView.z[i] = rig.root.position.z; coupleView.seat[i] = model.state.bodies[i].seat; });
  }); return <>{rigs.map((rig, i) => <primitive object={rig.root} key={i} />)}</>;
}
