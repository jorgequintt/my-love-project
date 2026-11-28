import { Suspense, useEffect, useMemo, useRef, useState, type RefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { OrbitControls, TransformControls, useGLTF } from '@react-three/drei';
import { Box3, BufferAttribute, BufferGeometry, Group, Mesh, MeshLambertMaterial, Object3D, Quaternion, Vector3 } from 'three';
import type { TransformControls as TransformImpl, OrbitControls as OrbitImpl } from 'three-stdlib';
import { lapSofaModel } from '../garden/cottage';
import { createRandom } from '@shared/random.ts';
import { CharacterRig, HIS_SIT_SPREAD } from '../characters/CharacterRig';
import { authoredPoses, savedAuthoredPoses, replacePoseLibrary, copyPoseLibrary, samplePoseTimeline, ensurePoseKeyframe, POSE_LABELS, BONE_LABELS, type PoseId, type EditableBone, type Effector, type PoseLibrary, type RigCorrection, type Rotation, type Triple } from '../couple/poseLibrary';
import { EDITABLE_BONES, EFFECTORS, POSE_IDS, validatePoseLibrary } from '../couple/poseSchema.mjs';
import { TogetherAnimator, togetherShot } from '../couple/together';
import { makeBlanket } from '../couple/PicnicBlanket';
import { assetGeometry } from '../world/builders';
import { OPEN_WORLD } from '@shared/simulation.ts';
import type { Together } from '@shared/together.ts';
import { createDance, dancePhase, figureAt, partnerPoses, DEFAULT_STYLE, FABLE, pulseTime } from '@shared/dance.ts';
import { danceBody, updateDanceArmGoals } from '../couple/danceArms';
import './BonePoseEditor.css';

type Selection = { who: 0 | 1; bone: EditableBone | 'Root' };
type CameraView = 'perspectiva' | 'frente' | 'lado' | 'arriba' | 'juego';
type Control = { pose: PoseId; time: number; seek: number; playing: boolean; selection: Selection; mode: 'rotate' | 'translate'; space: 'local' | 'world'; bones: boolean; phone: boolean; view: CameraView; frame: number; snap: boolean };
type Rigs = readonly [CharacterRig, CharacterRig];
type SceneBridge = { rigs: Rigs | null; cancel: (() => void) | null };
const DRAFT = 'casita-pose-studio-v1';
const isEffector = (bone: string): bone is Effector => (EFFECTORS as readonly string[]).includes(bone);
const poleFor = (bone: string): Effector | null => ({ LeftLowerArm: 'LeftHand', RightLowerArm: 'RightHand', LeftLowerLeg: 'LeftFoot', RightLowerLeg: 'RightFoot' } as Record<string, Effector>)[bone] ?? null;
const canMove = (bone: string) => bone === 'Root' || isEffector(bone) || !!poleFor(bone);
const clone = <T,>(value: T): T => structuredClone(value);
function initialLibrary(): PoseLibrary {
  try { const value = localStorage.getItem(DRAFT); if (value) return validatePoseLibrary(JSON.parse(value)); } catch { /* A malformed old draft never prevents opening the studio. */ }
  return clone(savedAuthoredPoses);
}
function togetherFor(pose: PoseId): Together | null {
  if (pose === 'sentados:hombro') return { kind: 'sentados', variant: 1, x: 0, z: 0, yaw: 0, startedAt: 1 };
  if (pose === 'picnic:sentados' || pose === 'picnic:comer' || pose === 'picnic') return { kind: 'picnic', variant: pose === 'picnic:sentados' ? 0 : pose === 'picnic:comer' ? 1 : 2, x: 0, z: 0, yaw: 0, startedAt: 1 };
  return pose === 'vals' ? null : { kind: pose.startsWith('cama:') ? 'cama' : pose as Together['kind'], variant: pose.startsWith('cama:') ? Number(pose.slice(-1)) : 0, x: 0, z: 0, yaw: 0, startedAt: 1 };
}
function patchFor(doc: PoseLibrary, pose: PoseId, who: 0 | 1, time: number): RigCorrection { return pose === 'tumbar' ? ensurePoseKeyframe(doc, time).pair[who] : (doc.poses[pose] ??= [{}, {}])[who]; }

function StudioScene({ control, bridge, select, begin, edit, end, clockChanged }: {
  control: Control; bridge: RefObject<SceneBridge>; select: (selection: Selection) => void;
  begin: () => void; edit: (mutate: (patch: RigCorrection) => void) => void; end: () => void; clockChanged: (time: number) => void;
}) {
  const a = useGLTF('/models/placeholder-el.glb'), b = useGLTF('/models/placeholder-ella.glb');
  const rigs = useMemo(() => [Object.assign(new CharacterRig(a), { sitSpread: HIS_SIT_SPREAD }), new CharacterRig(b)] as const, [a, b]);
  rigs.forEach(rig => { rig.capturePoseBaseline = true; });
  bridge.current.rigs = rigs;
  const { camera, size, controls } = useThree();
  const proxy = useMemo(() => new Object3D(), []);
  const transform = useRef<TransformImpl>(null);
  const drag = useRef<{ baseRotation: Quaternion; parent: Quaternion; baseHip: Vector3; baseJoint: Vector3; heading: number } | null>(null);
  const anim = useMemo(() => ({ current: new TogetherAnimator(), pose: '' as string, seek: -1, t: 5, tick: 0, frame: -1, width: 0, height: 0 }), []);
  const dancers = useMemo(() => createDance(FABLE), []);
  const markers = useMemo(() => rigs.map(rig => Object.fromEntries(['Root', ...EDITABLE_BONES].filter(name => name === 'Root' || rig.editableBone(name as EditableBone)).map(name => [name, new Group()]))), [rigs]);
  const lines = useMemo(() => rigs.map(() => {
    const g = new BufferGeometry(); g.setAttribute('position', new BufferAttribute(new Float32Array(EDITABLE_BONES.length * 6), 3)); return g;
  }), [rigs]);
  const bed = useMemo(() => new Mesh(assetGeometry('bed', 0), new MeshLambertMaterial({ vertexColors: true })), []);
  const blanket = useMemo(makeBlanket, []);
  const sofa = useMemo(() => new Mesh(lapSofaModel(createRandom('pose-studio-sofa')), new MeshLambertMaterial({ vertexColors: true })), []);
  useEffect(() => () => { lines.forEach(g => g.dispose()); sofa.geometry.dispose(); (sofa.material as MeshLambertMaterial).dispose(); bed.geometry.dispose(); (bed.material as MeshLambertMaterial).dispose(); blanket.traverse(o => { if (o instanceof Mesh) { o.geometry.dispose(); const materials = Array.isArray(o.material) ? o.material : [o.material]; materials.forEach(m => { if ('map' in m) (m.map as { dispose(): void } | null)?.dispose(); m.dispose(); }); } }); }, [lines, bed, blanket, sofa]);

  const selectedObject = () => control.selection.bone === 'Root' ? rigs[control.selection.who].root : rigs[control.selection.who].editableBone(control.selection.bone)!;
  const mouseDown = () => {
    const rig = rigs[control.selection.who], base = rig.poseBaseline;
    if (!base) return;
    const bone = control.selection.bone;
    const object = selectedObject();
    drag.current = { baseRotation: bone === 'Root' ? base.rootQuaternion.clone() : base.bones[bone]!.rotation.clone(), parent: bone === 'Root' ? new Quaternion() : object.parent!.getWorldQuaternion(new Quaternion()), baseHip: base.hip.clone(), heading: base.heading, baseJoint: bone === 'Root' ? new Vector3() : base.bones[bone]!.position.clone() };
    begin();
  };
  const objectChanged = () => {
    const start = drag.current; if (!start) return;
    const rig = rigs[control.selection.who], bone = control.selection.bone;
    if (control.mode === 'rotate') {
      const rotation = start.baseRotation.clone().invert().multiply(start.parent.clone().invert().multiply(proxy.quaternion)).normalize().toArray() as Rotation;
      edit(patch => { if (bone === 'Root') (patch.root ??= {}).rotation = rotation; else (patch.bones ??= {})[bone] = rotation; });
    } else if (bone === 'Root') {
      const position = proxy.position.clone().sub(start.baseHip).applyAxisAngle(new Vector3(0, 1, 0), -start.heading).toArray() as Triple;
      edit(patch => { (patch.root ??= {}).position = position; });
    } else {
      const local = rig.root.worldToLocal(proxy.position.clone());
      if (isEffector(bone)) {
        const target = local.sub(start.baseJoint).toArray() as Triple;
        // Preserve a natural bend when the limb begins straight; the user can then move its elbow/knee handle.
        const lowerName = bone.replace('Hand', 'LowerArm').replace('Foot', 'LowerLeg') as EditableBone;
        const pole = rig.root.worldToLocal(rig.editableBone(lowerName)!.getWorldPosition(new Vector3())).toArray() as Triple;
        edit(patch => { const ik = (patch.ik ??= {})[bone] ??= {}; ik.target = target; ik.pole ??= pole; if (control.pose === 'tumbar') ik.weight = 1; });
      } else {
        const effector = poleFor(bone)!;
        edit(patch => { const ik = (patch.ik ??= {})[effector] ??= {}; ik.pole = local.toArray() as Triple; ik.target ??= [0, 0, 0]; if (control.pose === 'tumbar') ik.weight = 1; });
      }
    }
  };
  bridge.current.cancel = () => { transform.current?.reset(); drag.current = null; };

  const sample = (t: number, dt: number) => {
    const together = togetherFor(control.pose);
    rigs.forEach((rig, i) => {
      rig.root.position.set(i ? 1.7 : -1.7, 0, .45);
      rig.root.rotation.set(0, i ? Math.PI / 2 : -Math.PI / 2, 0);
      rig.previewTime = t;
    });
    if (together) {
      if (!['cama', 'picnic', 'manos', 'beso'].includes(together.kind)) rigs.forEach(rig => rig.animate({ mode: 'walk', speed: 0 }, dt));
      anim.current.apply(rigs, together, t, 0, dt);
      anim.current.arms(rigs);
    } else {
      const phase = dancePhase(dancers, pulseTime(FABLE, 3) + t % 2);
      const figure = figureAt(DEFAULT_STYLE, { center: { x: 0, z: 0 }, heading: 0 }, phase);
      const poses = partnerPoses(figure.formation, figure.gap);
      rigs.forEach((rig, i) => {
        rig.root.position.set(poses[i].pos.x, 0, poses[i].pos.z); rig.root.rotation.set(0, poses[i].yaw + (i ? figure.spin : 0), 0);
        rig.animate({ mode: 'dance', barU: phase.barU, pulse: phase.pulse, stepping: phase.stepping, stepIndex: phase.stepIndex, body: danceBody(figure, i) }, dt);
        rig.setPoseCorrection(authoredPoses.poses.vals?.[i], 1, figure.formation.heading);
      });
      updateDanceArmGoals(rigs, 0, figure);
    }
    rigs.forEach(rig => rig.applyArmIK(dt));
  };
  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, .05);
    const poseChanged = anim.pose !== control.pose;
    const changed = poseChanged || anim.seek !== control.seek;
    if (changed) {
      anim.pose = control.pose; anim.seek = control.seek; anim.t = control.time; anim.current = new TogetherAnimator();
      for (let i = 0; i < 75; i++) sample(anim.t, 1 / 30);
    }
    if (control.playing && !drag.current) {
      anim.t += dt; if (anim.t > 8) { anim.t = 0; anim.current = new TogetherAnimator(); }
      anim.tick += dt; if (anim.tick > .08) { anim.tick = 0; clockChanged(anim.t); }
    }
    sample(anim.t, control.playing ? dt : 0);
    sofa.visible = control.pose === 'regazo' || control.pose === 'sentados' || control.pose === 'sentados:hombro';
    bed.visible = control.pose.startsWith('cama:'); blanket.visible = control.pose.startsWith('picnic'); blanket.scale.setScalar(1); blanket.position.y = .01;
    rigs.forEach((rig, i) => {
      let count = 0;
      for (const [name, marker] of Object.entries(markers[i])) {
        if (name === 'Root') { marker.position.copy(rig.boneWorld('Hips', new Vector3())).add(new Vector3(0, .06, 0)); continue; }
        const bone = rig.editableBone(name as EditableBone)!;
        bone.getWorldPosition(marker.position);
        let parent = bone.parent;
        while (parent && !EDITABLE_BONES.some(n => rig.editableBone(n) === parent)) parent = parent.parent;
        if (parent) {
          const point = parent.getWorldPosition(new Vector3());
          const attr = lines[i].getAttribute('position'); attr.setXYZ(count++, point.x, point.y, point.z); attr.setXYZ(count++, marker.position.x, marker.position.y, marker.position.z);
        }
      }
      lines[i].setDrawRange(0, count); lines[i].getAttribute('position').needsUpdate = true;
    });
    if (!drag.current) {
      const object = selectedObject();
      if (control.selection.bone === 'Root') rigs[control.selection.who].boneWorld('Hips', proxy.position);
      else object.getWorldPosition(proxy.position);
      object.getWorldQuaternion(proxy.quaternion); proxy.updateMatrixWorld(true);
    }
    if (anim.frame !== control.frame || anim.width !== size.width || anim.height !== size.height || poseChanged) {
      anim.frame = control.frame; anim.width = size.width; anim.height = size.height;
      const orbit = controls as OrbitImpl | null;
      const bounds = new Box3(); rigs.forEach(rig => EDITABLE_BONES.forEach(name => { const b = rig.editableBone(name); if (b) bounds.expandByPoint(b.getWorldPosition(new Vector3())); })); bounds.expandByScalar(.18);
      const target = bounds.getCenter(new Vector3());
      const together = togetherFor(control.pose);
      if (control.view === 'juego' && together) togetherShot(together, anim.t, 0, camera.position, target, OPEN_WORLD);
      else {
        const direction = ({ perspectiva: [1.1, .8, 1.7], frente: [0, .12, 1], lado: [1, .12, 0], arriba: [0, 1, .001], juego: [1.1, .8, 1.7] } as const)[control.view];
        const radius = bounds.getSize(new Vector3()).length() / 2;
        const fov = 45 * Math.PI / 180;
        const angle = Math.min(fov, 2 * Math.atan(Math.tan(fov / 2) * size.width / size.height));
        camera.position.copy(target).add(new Vector3(...direction).normalize().multiplyScalar(radius / Math.sin(angle / 2) * 1.04));
      }
      camera.lookAt(target); if (orbit) { orbit.target.copy(target); orbit.update(); }
    }
  });
  return <>
    <color attach="background" args={['#161e29']} /><hemisphereLight args={['#fff0dc', '#506078', 2.1]} /><directionalLight position={[3, 6, 5]} intensity={2.4} />
    <mesh rotation-x={-Math.PI / 2} position-y={-.025}><planeGeometry args={[100, 100]} /><meshLambertMaterial color="#242d3b" /></mesh>
    <gridHelper args={[20, 40, '#4d6074', '#323f50']} position-y={-.02} />
    {rigs.map((rig, i) => <primitive object={rig.root} key={i} />)}<primitive object={bed} /><primitive object={blanket} /><primitive object={sofa} />
    {control.bones && !control.phone && rigs.map((_, i) => <group key={i}>
      <lineSegments geometry={lines[i]} renderOrder={10} frustumCulled={false}><lineBasicMaterial color={i ? '#f7a5bd' : '#9edbd6'} depthTest={false} transparent opacity={.65} /></lineSegments>
      {Object.entries(markers[i]).map(([name, marker]) => {
        const selected = control.selection.who === i && control.selection.bone === name;
        return <primitive object={marker} key={name}><mesh renderOrder={20} onPointerDown={event => { event.stopPropagation(); if (!drag.current) select({ who: i as 0 | 1, bone: name as Selection['bone'] }); }}>
          {name === 'Root' ? <octahedronGeometry args={[.065]} /> : <sphereGeometry args={[selected ? .035 : .024, 10, 8]} />}
          <meshBasicMaterial color={selected ? '#ffcb83' : i ? '#f7a5bd' : '#9edbd6'} depthTest={false} transparent opacity={selected ? 1 : .82} />
        </mesh></primitive>;
      })}
    </group>)}
    <primitive object={proxy} />
    <OrbitControls makeDefault minDistance={.3} maxDistance={16} />
    {!control.phone && !control.playing && (control.pose === 'tumbar' || control.pose === 'vals' || (control.time >= 4 && control.time <= 6)) && <TransformControls ref={transform} object={proxy} mode={control.mode} space={control.space} size={.85} rotationSnap={control.snap ? Math.PI / 36 : null} translationSnap={control.snap ? .01 : null} onMouseDown={mouseDown} onMouseUp={() => { if (drag.current) { drag.current = null; end(); } }} onObjectChange={objectChanged} />}
  </>;
}

export function BonePoseEditor() {
  const [doc, setDoc] = useState(initialLibrary);
  const docRef = useRef(doc), saved = useRef(clone(savedAuthoredPoses));
  const [control, setControl] = useState<Control>({ pose: 'cama:0', time: 5, seek: 0, playing: false, selection: { who: 1, bone: 'Head' }, mode: 'rotate', space: 'local', bones: true, phone: false, view: 'perspectiva', frame: 0, snap: false });
  const state = useRef(control); state.current = control;
  const bridge = useRef<SceneBridge>({ rigs: null, cancel: null });
  const history = useRef<{ past: PoseLibrary[]; future: PoseLibrary[]; gesture: PoseLibrary | null }>({ past: [], future: [], gesture: null });
  const savePending = useRef(false);
  const [, setHistoryTick] = useState(0), [status, setStatus] = useState(''), [saving, setSaving] = useState(false);
  const input = useRef<HTMLInputElement>(null);
  const dirty = JSON.stringify(doc) !== JSON.stringify(saved.current);
  useEffect(() => {
    replacePoseLibrary(docRef.current);
    let live = true;
    const initial = docRef.current;
    // Read the saved source after HMR as well as a fresh visit; a recovered draft remains untouched.
    if (import.meta.env.DEV) void fetch('/__pose-library', { cache: 'no-store' }).then(async response => {
      if (!response.ok) throw new Error('No se pudieron leer las poses guardadas');
      const file = validatePoseLibrary(await response.json());
      if (!live) return;
      saved.current = clone(file); copyPoseLibrary(savedAuthoredPoses, file);
      if (!localStorage.getItem(DRAFT) && docRef.current === initial) { docRef.current = clone(file); replacePoseLibrary(file); }
      setDoc(clone(docRef.current));
    }).catch(() => { if (live) setStatus('No se pudo leer el archivo del proyecto. El borrador local sigue disponible.'); });
    return () => { live = false; replacePoseLibrary(saved.current); };
  }, []);
  const update = (next: PoseLibrary) => {
    docRef.current = next; replacePoseLibrary(next); setDoc(next); setStatus('');
    try { localStorage.setItem(DRAFT, JSON.stringify(next)); } catch { setStatus('Sin espacio para el borrador local. Guarda o exporta tus cambios.'); }
  };
  const commit = (before: PoseLibrary) => {
    if (JSON.stringify(before) === JSON.stringify(docRef.current)) return;
    history.current.past = [...history.current.past.slice(-79), before]; history.current.future = []; setHistoryTick(n => n + 1);
  };
  const change = (mutate: (next: PoseLibrary) => void) => { const before = clone(docRef.current), next = clone(before); mutate(next); update(next); commit(before); };
  const edit = (mutate: (patch: RigCorrection) => void) => { const next = clone(docRef.current); mutate(patchFor(next, state.current.pose, state.current.selection.who, state.current.time)); update(next); };
  const undo = () => {
    if (history.current.gesture) { cancel(); return; }
    const previous = history.current.past.pop(); if (!previous) return;
    history.current.future.push(clone(docRef.current)); update(previous); setHistoryTick(n => n + 1);
  };
  const redo = () => {
    if (history.current.gesture) { cancel(); return; }
    const next = history.current.future.pop(); if (!next) return;
    history.current.past.push(clone(docRef.current)); update(next); setHistoryTick(n => n + 1);
  };
  const cancel = () => { bridge.current.cancel?.(); if (history.current.gesture) update(history.current.gesture); history.current.gesture = null; };
  const select = (selection: Selection) => setControl(c => {
    const jump = c.pose !== 'vals' && c.pose !== 'tumbar' && (c.time < 4 || c.time > 6);
    return { ...c, selection, playing: false, time: jump ? 5 : c.time, seek: c.seek + (jump || c.playing ? 1 : 0), mode: canMove(selection.bone) ? c.mode : 'rotate' };
  });
  const save = async () => {
    if (savePending.current) return;
    savePending.current = true;
    setSaving(true); const snapshot = clone(docRef.current);
    try {
      validatePoseLibrary(snapshot);
      const response = await fetch('/__pose-library', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(snapshot) });
      if (!response.ok) throw new Error((await response.json()).error ?? `HTTP ${response.status}`);
      saved.current = snapshot; copyPoseLibrary(savedAuthoredPoses, snapshot); setStatus('Guardado en el proyecto. Recarga la vista de desarrollo para verlas en el juego.');
      if (JSON.stringify(docRef.current) === JSON.stringify(snapshot)) localStorage.removeItem(DRAFT);
    } catch (error) { setStatus(`No se pudo guardar: ${error instanceof Error ? error.message : String(error)}. El borrador sigue disponible; también puedes exportarlo.`); }
    finally { savePending.current = false; setSaving(false); }
  };
  const actions = useRef({ undo, redo, save, cancel }); actions.current = { undo, redo, save, cancel };
  useEffect(() => {
    const key = (event: KeyboardEvent) => {
      if ((event.target as HTMLElement).matches('input,select,textarea')) return;
      if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 'z') { event.preventDefault(); if (event.shiftKey) actions.current.redo(); else actions.current.undo(); }
      else if ((event.ctrlKey || event.metaKey) && event.key.toLowerCase() === 's') { event.preventDefault(); void actions.current.save(); }
      else if (event.key === 'Escape') actions.current.cancel();
      else if (event.key.toLowerCase() === 'r') setControl(c => ({ ...c, mode: 'rotate' }));
      else if (event.key.toLowerCase() === 'g') setControl(c => ({ ...c, mode: canMove(c.selection.bone) ? 'translate' : 'rotate' }));
      else if (event.key.toLowerCase() === 'f') setControl(c => ({ ...c, frame: c.frame + 1 }));
      else if (event.code === 'Space') { event.preventDefault(); setControl(c => ({ ...c, playing: !c.playing })); }
    };
    window.addEventListener('keydown', key); return () => window.removeEventListener('keydown', key);
  }, []);
  useEffect(() => { const leave = (e: BeforeUnloadEvent) => { if (dirty) { e.preventDefault(); e.returnValue = ''; } }; window.addEventListener('beforeunload', leave); return () => window.removeEventListener('beforeunload', leave); }, [dirty]);
  const resetSelected = () => change(next => {
    const patch = control.pose === 'tumbar' ? patchFor(next, control.pose, control.selection.who, control.time) : next.poses[control.pose]?.[control.selection.who]; if (!patch) return;
    const bone = control.selection.bone;
    if (bone === 'Root') delete patch.root;
    else { delete patch.bones?.[bone]; const effector = isEffector(bone) ? bone : poleFor(bone); if (effector) delete patch.ik?.[effector]; }
  });
  const exportDoc = () => { const url = URL.createObjectURL(new Blob([JSON.stringify(docRef.current, null, 2) + '\n'], { type: 'application/json' })); const a = document.createElement('a'); a.href = url; a.download = 'casita-poses.json'; a.click(); URL.revokeObjectURL(url); };
  const importDoc = async (file: File | undefined) => {
    if (!file) return;
    try { if (file.size > 262144) throw new Error('Archivo demasiado grande'); const next = validatePoseLibrary(JSON.parse(await file.text())); change(doc => { copyPoseLibrary(doc, next); }); setStatus('Poses importadas. Puedes deshacer o guardar en el proyecto.'); }
    catch (error) { setStatus(`No se pudo importar: ${String(error)}`); }
    if (input.current) input.current.value = '';
  };
  const patch = (samplePoseTimeline(doc, control.pose, control.time) ?? doc.poses[control.pose])?.[control.selection.who];
  const timed = control.pose === 'tumbar';
  const keys = timed ? doc.timelines?.tumbar ?? [] : [];
  const currentKey = keys.find(key => Math.abs(key.time - control.time) < .0005);
  const seek = (time: number) => setControl(c => ({ ...c, time: Math.max(0, Math.min(8, time)), seek: c.seek + 1, playing: false }));
  const count = new Set([...Object.keys(doc.poses), ...Object.keys(doc.timelines ?? {})]).size;
  const setPose = (pose: PoseId) => { if (history.current.gesture) cancel(); setControl(c => ({ ...c, pose, time: pose === 'tumbar' ? 0 : pose === 'vals' ? .5 : 5, seek: c.seek + 1, playing: false, frame: c.frame + 1 })); };
  return <main className="pose-studio">
    <header className="studio-header"><div><span className="studio-kicker">NUESTRA CASITA / HERRAMIENTAS</span><h1>Estudio de poses <span className={dirty ? 'studio-dirty' : 'studio-clean'}>{dirty ? 'Borrador' : 'Guardado'}</span></h1></div><div className="studio-actions"><button onClick={undo} disabled={!history.current.past.length} title="Ctrl Z">↶ <span>Deshacer</span></button><button onClick={redo} disabled={!history.current.future.length} title="Ctrl Shift Z">↷ <span>Rehacer</span></button><button className="studio-primary" onClick={() => void save()} disabled={saving}>{saving ? 'Guardando…' : 'Guardar poses'}</button></div></header>
    <div className="studio-workspace">
      <section className={`studio-left ${control.phone ? 'has-phone' : ''} ${timed ? 'has-keyframes' : ''}`}>
        <div className="studio-viewport-toolbar"><div><button className={control.mode === 'rotate' ? 'active' : ''} onClick={() => setControl(c => ({ ...c, mode: 'rotate' }))}>◎ Rotar <kbd>R</kbd></button><button className={control.mode === 'translate' ? 'active' : ''} disabled={!canMove(control.selection.bone)} onClick={() => setControl(c => ({ ...c, mode: 'translate' }))}>✥ Mover <kbd>G</kbd></button><button onClick={() => setControl(c => ({ ...c, space: c.space === 'local' ? 'world' : 'local' }))}>{control.space === 'local' ? 'Ejes locales' : 'Ejes del mundo'}</button><button aria-pressed={control.snap} onClick={() => setControl(c => ({ ...c, snap: !c.snap }))}>Ajuste {control.snap ? '✓' : '—'}</button></div><button className={control.phone ? 'active' : ''} aria-pressed={control.phone} onClick={() => setControl(c => ({ ...c, phone: !c.phone, view: !c.phone ? 'juego' : 'perspectiva', frame: c.frame + 1 }))}>▯ iPhone 7</button></div>
        <div className={`studio-stage ${control.phone ? 'phone-mode' : ''}`}><div className="studio-canvas-frame">
          <Canvas dpr={[1, 1.5]} camera={{ fov: 45, position: [3, 2, 4], near: .02 }}><Suspense fallback={null}><StudioScene control={control} bridge={bridge} select={select} begin={() => { history.current.gesture = clone(docRef.current); setControl(c => ({ ...c, playing: false })); }} edit={edit} end={() => { if (history.current.gesture) commit(history.current.gesture); history.current.gesture = null; }} clockChanged={time => setControl(c => ({ ...c, time }))} /></Suspense></Canvas>
          <div className="studio-scene-label"><span>{POSE_LABELS[control.pose]}</span><small>{control.phone ? 'iPhone 7 · Proporción 375 × 667' : `${control.selection.who ? 'Ella' : 'Él'} · ${BONE_LABELS[control.selection.bone]}`}</small></div>
        </div></div>
        <div className="studio-timeline">
          <div className="studio-play-row"><button onClick={() => setControl(c => ({ ...c, playing: !c.playing }))}>{control.playing ? '❚❚ Pausar' : '▶ Reproducir'}</button><strong>{control.time.toFixed(2)} <small>s</small></strong><span>{timed ? 'Edita cualquier instante · Los huesos crean una clave al moverlos' : 'Revisar la transición · Los cambios corrigen la pose final'}</span><button onClick={() => setControl(c => ({ ...c, time: 5, seek: c.seek + 1, playing: false }))}>Pose final</button></div>
          <input aria-label="Momento de la animación" type="range" min="0" max="8" step=".01" value={control.time} onChange={e => setControl(c => ({ ...c, time: Number(e.target.value), seek: c.seek + 1, playing: false }))} />
          {timed && <div className="studio-key-markers" aria-label="Claves de la animación">{keys.map(key => <button key={key.time} title={`Clave ${key.time.toFixed(2)} s`} aria-label={`Ir a clave ${key.time.toFixed(2)} segundos`} aria-pressed={key === currentKey} style={{ left: `${key.time / 8 * 100}%` }} onClick={() => seek(key.time)}>◆</button>)}</div>}
          <div className="studio-time-marks"><span>0 s · Entrada</span><span>2 s</span><span>4 s · Descanso</span><span>6 s</span><span>8 s</span></div>
          {timed && <div className="studio-key-tools">
            <div><button aria-label="Retroceder un fotograma" onClick={() => seek(Math.round((Math.round(control.time * 30) - 1) / 30 * 1000) / 1000)}>−1 frame</button><button aria-label="Avanzar un fotograma" onClick={() => seek(Math.round((Math.round(control.time * 30) + 1) / 30 * 1000) / 1000)}>+1 frame</button><button onClick={() => seek(.3)}>Salto</button><button onClick={() => seek(.7)}>Caída</button><button onClick={() => seek(1.15)}>Suelo</button></div>
            <div><button disabled={!!currentKey} onClick={() => change(next => { ensurePoseKeyframe(next, control.time); })}>{currentKey ? 'Clave en este instante' : 'Añadir clave aquí'}</button><button disabled={!currentKey} onClick={() => change(next => { const remaining = next.timelines!.tumbar!.filter(key => Math.abs(key.time - control.time) >= .0005); if (remaining.length) next.timelines!.tumbar = remaining; else delete next.timelines!.tumbar; })}>Eliminar clave</button></div>
          </div>}
        </div>
      </section>
      <aside className="studio-sidebar">
        <section><label className="studio-label" htmlFor="studio-pose">MOMENTO</label><select id="studio-pose" value={control.pose} onChange={e => setPose(e.target.value as PoseId)}>{POSE_IDS.map(id => <option value={id} key={id}>{POSE_LABELS[id]}</option>)}</select><p>Selecciona un hueso en la escena y arrastra los aros. Usa Mover para el cuerpo, manos, pies, codos o rodillas.</p></section>
        <section><div className="studio-section-title"><span>PERSONAJE</span><button aria-pressed={control.bones} onClick={() => setControl(c => ({ ...c, bones: !c.bones }))}>{control.bones ? 'Ocultar huesos' : 'Ver huesos'}</button></div><div className="studio-character-tabs">{([0, 1] as const).map(who => <button key={who} className={control.selection.who === who ? 'active' : ''} onClick={() => select({ ...control.selection, who })}><i className={who ? 'ella' : 'el'} />{who ? 'Ella' : 'Él'}</button>)}</div><div className="studio-bones" role="group" aria-label="Huesos del personaje">{(['Root', ...EDITABLE_BONES] as const).filter(bone => bone !== 'Hair' || control.selection.who === 1).map(bone => <button key={bone} aria-pressed={control.selection.bone === bone} className={control.selection.bone === bone ? 'selected' : ''} onClick={() => select({ ...control.selection, bone })}><span>{BONE_LABELS[bone]}</span><small>{(bone === 'Root' ? patch?.root : patch?.bones?.[bone] || patch?.ik?.[bone as Effector]) ? '●' : ''}</small></button>)}</div><button className="studio-reset" onClick={resetSelected}>Restablecer {BONE_LABELS[control.selection.bone].toLowerCase()}</button></section>
        <section><span className="studio-label">CÁMARA</span><div className="studio-camera-buttons">{(['perspectiva', 'frente', 'lado', 'arriba', 'juego'] as CameraView[]).map(view => <button className={control.view === view ? 'active' : ''} key={view} onClick={() => setControl(c => ({ ...c, view, frame: c.frame + 1 }))}>{view === 'juego' ? 'Juego' : view.charAt(0).toUpperCase() + view.slice(1)}</button>)}<button onClick={() => setControl(c => ({ ...c, frame: c.frame + 1 }))}>Encuadrar <kbd>F</kbd></button></div></section>
        <section className="studio-files"><span className="studio-label">TUS POSES · {count} MOMENTOS EDITADOS</span><div><button onClick={exportDoc}>Exportar JSON</button><button onClick={() => input.current?.click()}>Importar</button><input type="file" ref={input} accept="application/json,.json" hidden onChange={e => void importDoc(e.target.files?.[0])} /></div><button onClick={() => change(next => { delete next.poses[control.pose]; if (control.pose === 'tumbar') delete next.timelines?.tumbar; })}>Restablecer este momento</button><a href="/?modelos=pose-numeros" target="_blank" rel="noreferrer">Abrir el editor numérico anterior ↗</a><p>El borrador se conserva en este navegador. Guardar escribe las poses del proyecto. Para el juego compilado, vuelve a compilar y reiniciar el servidor. El encuadre de iPhone comprueba tamaño, no rendimiento ni Safari.</p></section>
      </aside>
    </div>
    <footer className="studio-footer" role="status"><span>{status || (dirty ? 'Cambios sin guardar · Borrador local recuperable' : 'Elige un hueso para comenzar')}</span><span>Arrastrar: cámara · R: rotar · G: mover · Esc: cancelar · Ctrl S: guardar</span></footer>
  </main>;
}
