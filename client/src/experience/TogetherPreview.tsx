import { lapSofaModel } from '../garden/cottage';
import { createRandom } from '@shared/random.ts';
import { makeBlanket } from '../couple/PicnicBlanket';
import { blanketState } from '../couple/picnicSpread';
import { OPEN_WORLD } from '@shared/simulation.ts';
import { Joystick } from '../ui/TouchControls';
import { InputState } from '../couple/input';
import { previewConnection } from './previewConnection';
import { TogetherControls } from '../ui/TogetherControls';
import { QuickChat } from '../ui/QuickChat';
import { coupleView } from '../couple/Couple';
import { Suspense, useEffect, useMemo, useState, type CSSProperties } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Mesh, MeshLambertMaterial, Vector3 } from 'three';
import { assetGeometry } from '../world/builders';
import type { Together, TogetherKind } from '@shared/together.ts';
import { CharacterRig, HIS_SIT_SPREAD } from '../characters/CharacterRig';
import { BED_POSE, CARRY, HUG, KISS, PALM, PICNIC, TACKLE, TogetherAnimator, togetherShot } from '../couple/together';
import { COLORS } from '../ui/theme';
import { BaseScene, CANVAS_COLOR } from './BaseScene';

/**
 * Taller de las interacciones (?modelos=juntos, JU-14): los dos haciendo cada una, con su línea de tiempo, para mirarlas
 * desde varios ángulos y ajustar las poses. En desarrollo, `window.__juntos` deja elegir desde la consola.
 */
const KINDS: TogetherKind[] = ['manos', 'abrazo', 'beso', 'picnic', 'cargar', 'tumbar', 'cama', 'fogata', 'regazo'];
const VIEWS = {
  juego: { pos: [0.85, 1.45, -2.35], look: [0, 1.2, 0] },
  frente: { pos: [2.6, 1.3, 0.2], look: [0, 0.9, 0] },
  lejos: { pos: [4.6, 2.4, 1.2], look: [0, 0.6, 0] },
  lado: { pos: [0.2, 1.3, 2.8], look: [0, 0.9, 0] },
  atras: { pos: [-2.4, 1.6, -1.2], look: [0, 0.9, 0] },
  arriba: { pos: [0.6, 3.4, 0.9], look: [0, 0.2, 0] },
  cerca: { pos: [1.1, 1.55, 0.35], look: [0, 1.4, 0] },
  cama: { pos: [1.65, 2.2, -0.9], look: [-0.45, 0.7, 0] },
  fogata: { pos: [3.6, 1.7, 0.9], look: [0.4, 0.7, 0] },
  camaArriba: { pos: [-0.1, 3.4, 0.05], look: [-0.1, 0.6, 0] },
  suelo: { pos: [-0.6, 1.3, 2.3], look: [-0.7, 0.25, 0] },
  espalda: { pos: [1.35, 1.15, 0.1], look: [0.1, 1.0, 0] },
  espaldaEl: { pos: [-1.35, 1.25, -0.1], look: [-0.1, 1.1, 0] },
} as const;
type View = keyof typeof VIEWS;

type Control = { kind: TogetherKind | null; time: number | null; walking: boolean; view: View; variant: number; replay: number };

function Scene({ control }: { control: Control }) {
  const el = useGLTF('/models/placeholder-el.glb');
  const ella = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [Object.assign(new CharacterRig(el), { sitSpread: HIS_SIT_SPREAD }), new CharacterRig(ella)] as const, [el, ella]);
  const animator = useMemo(() => new TogetherAnimator(), []);
  const clock = useMemo(() => ({ t: 0, kind: '' as string | null, started: 0, replay: -1 }), []);
  const { camera } = useThree();
  const shot = useMemo(() => ({ position: new Vector3(), look: new Vector3() }), []);
  // La cama, para la de la cama.
  const bed = useMemo(() => {
    const mesh = new Mesh(assetGeometry('bed', 0), new MeshLambertMaterial({ vertexColors: true }));
    mesh.rotation.y = Math.PI / 2;
    return mesh;
  }, []);

  const sofa = useMemo(() => {
    const mesh = new Mesh(lapSofaModel(createRandom('taller')), new MeshLambertMaterial({ vertexColors: true }));
    mesh.rotation.y = Math.PI / 2;
    return mesh;
  }, []);
  const blanket = useMemo(() => { const group = makeBlanket(); group.rotation.y = Math.PI / 2; group.position.y = .01; group.scale.setScalar(1); return group; }, []);

  useEffect(() => {
    const view = VIEWS[control.view];
    camera.position.set(view.pos[0], view.pos[1], view.pos[2]);
    camera.lookAt(new Vector3(view.look[0], view.look[1], view.look[2]));
  }, [control.view, camera]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.05);
    if (clock.kind !== control.kind || clock.replay !== control.replay) {
      clock.replay = control.replay;
      clock.kind = control.kind;
      clock.t = 0;
      clock.started++;
    }
    clock.t = control.time ?? clock.t + dt;
    // Donde estaban antes de empezar: él mirando hacia +x, ella delante de él.
    rigs[0].root.position.set(-0.5, 0, 0);
    rigs[0].root.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), Math.PI / 2);
    rigs[1].root.position.set(0.5, 0, 0);
    rigs[1].root.quaternion.setFromAxisAngle(new Vector3(0, 1, 0), -Math.PI / 2);
    if (control.kind === 'cargar') rigs[0].root.position.set(0, 0, 0);
    const together: Together | null = control.kind ? { kind: control.kind, x: 0, z: 0, yaw: Math.PI / 2, startedAt: clock.started, variant: control.variant } : null;
    if (control.view === 'juego') {
      if (together && togetherShot(together, clock.t, 0, shot.position, shot.look, OPEN_WORLD)) {
        camera.position.copy(shot.position);
        camera.lookAt(shot.look);
      } else {
        camera.position.set(0, 2.5, 6.3);
        camera.lookAt(new Vector3(0, 1.1, 0));
      }
    }
    bed.visible = control.kind === 'cama';
    blanket.visible = control.kind === 'picnic';
    if (control.kind === 'picnic') {
      const state = blanketState(clock.t);
      const mesh = blanket.userData.blanket as Mesh;
      mesh.position.y = state.height;
      mesh.scale.y = state.open;
      const position = mesh.geometry.getAttribute('position');
      for (let i = 0; i < position.count; i++) position.setZ(i, state.bulge * Math.cos((Math.PI * position.getX(i)) / 1.7));
      position.needsUpdate = true;
    }
    sofa.visible = control.kind === 'regazo';
    animator.apply(rigs, together, clock.t, 0, dt);
    if (!['cama', 'picnic', 'beso', 'manos'].includes(control.kind ?? '')) rigs.forEach((rig, i) => rig.animate({ mode: 'walk', speed: control.walking && i === 0 ? 0.8 : 0 }, dt));
    animator.arms(rigs);
    rigs.forEach((rig, i) => {
      rig.applyArmIK(dt);
      coupleView.x[i] = rig.root.position.x;
      coupleView.z[i] = rig.root.position.z;
    });
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
      <primitive object={bed} />
      <primitive object={blanket} />
      <primitive object={sofa} />
    </>
  );
}

export function TogetherPreview() {
  const input = useMemo(() => new InputState(), []);
  const [control, setControl] = useState<Control>({ kind: null, time: null, walking: false, view: 'juego', variant: 0, replay: 0 });
  const { net, notify } = useMemo(() => previewConnection((message, preview) => {
    if (message.type === 'propose' || message.type === 'together') {
      const kind = message.kind;
      if (KINDS.includes(kind as TogetherKind)) setControl(current => ({ ...current, kind: kind as TogetherKind, time: null }));
    }
    if (message.type === 'togetherEnd') { preview.together = null; setControl(current => ({ ...current, kind: null, time: null })); }
    if (message.type === 'togetherVariant') setControl(current => ({ ...current, variant: message.variant }));
  }), []);
  useEffect(() => {
    net.together = control.kind ? { kind: control.kind, x: 0, z: 0, yaw: Math.PI / 2, startedAt: performance.now(), variant: control.variant } : null;
    notify();
  }, [control.kind, control.variant, net, notify]);
  useEffect(() => {
    if (!import.meta.env.DEV) return;
    (window as unknown as { __juntos: unknown }).__juntos = {
      set: (next: Partial<Control>) => setControl((current) => ({ ...current, ...next })),
      // Los números de las poses, para ajustarlos en vivo (después se copian a together.ts).
      pose: { HUG, KISS, PICNIC, CARRY, TACKLE, PALM, BED_POSE },
    };
  }, []);
  return (
    <>
      <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 45, position: [2.6, 1.3, 0.2] }}>
        <BaseScene />
        <Suspense fallback={null}>
          <Scene control={control} />
        </Suspense>
      </Canvas>
      <Joystick input={input} />
      <TogetherControls net={net} hidden={false} bed={null} fire={null} />
      <QuickChat net={net} />
      <details style={bar}>
        <summary style={{ color: COLORS.text, padding: '8px', background: COLORS.overlay, borderRadius: 12 }}>Vista y pruebas</summary>
        <div style={row}>
          <button style={chip(control.kind === null)} onClick={() => setControl({ ...control, kind: null, time: null })}>Soltar / bajar</button>
          {KINDS.map((kind) => (
            <button key={kind} style={chip(kind === control.kind)} onClick={() => setControl({ ...control, kind, time: null })}>
              {kind}
            </button>
          ))}
        </div>
        <div style={row}>
          {(Object.keys(VIEWS) as View[]).map((view) => (
            <button key={view} style={chip(view === control.view)} onClick={() => setControl({ ...control, view })}>
              {view}
            </button>
          ))}
          {control.kind === 'cama' && ['En tu pecho', 'Cucharita', 'Frente a frente'].map((label, variant) => <button key={label} style={chip(control.variant === variant)} onClick={() => setControl({ ...control, variant })}>{label}</button>)}
          {[['De pie', 0], ['Sentados', control.kind === 'picnic' ? 1.05 : 1.35], ['Recostados', control.kind === 'picnic' ? 1.9 : 2.4], ['Descansando', 5]] .map(([label, time]) => <button key={label} style={chip(control.time === time)} onClick={() => setControl({ ...control, time: time as number })}>{label}</button>)}
          <button style={chip(false)} onClick={() => setControl({ ...control, time: null, replay: control.replay + 1 })}>Repetir entrada</button>
          <button style={chip(control.time === 2.5)} onClick={() => setControl({ ...control, time: 2.5 })}>Pausar a 2,5 s</button>
          <button style={chip(control.walking)} onClick={() => setControl({ ...control, walking: !control.walking })}>
            caminar
          </button>
        </div>
      </details>
    </>
  );
}

const bar: CSSProperties = { position: 'fixed', left: 8, right: 8, top: 'max(8px, env(safe-area-inset-top))', zIndex: 4, maxHeight: '35vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: 6 };
const row: CSSProperties = { display: 'flex', flexWrap: 'wrap', justifyContent: 'center', gap: 6 };
const chip = (active: boolean): CSSProperties => ({
  font: '600 13px system-ui, sans-serif',
  padding: '6px 10px',
  borderRadius: 16,
  border: `1px solid ${COLORS.overlayLine}`,
  background: active ? COLORS.candle : COLORS.overlay,
  color: active ? COLORS.onCandle : COLORS.overlayText,
});
