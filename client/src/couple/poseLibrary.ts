import { Quaternion, Vector3 } from 'three';
import saved from './authoredPoses.json';
import type { HumanoidBoneName } from '../characters/bones';
import type { Together } from '@shared/together.ts';

export type PoseId = 'vals' | 'manos' | 'beso' | 'abrazo' | 'picnic' | 'cargar' | 'tumbar' | 'cama:0' | 'cama:1' | 'cama:2' | 'fogata' | 'farolitos' | 'regazo' | 'picnic:sentados' | 'picnic:comer' | 'sentados' | 'sentados:hombro';
export type EditableBone = HumanoidBoneName | 'Hair';
export type Effector = 'LeftHand' | 'RightHand' | 'LeftFoot' | 'RightFoot';
export type Triple = [number, number, number];
export type Rotation = [number, number, number, number];
export type RigCorrection = {
  root?: { position?: Triple; rotation?: Rotation };
  bones?: Partial<Record<EditableBone, Rotation>>;
  // Target: offset from the unedited end joint in character space. Pole: an absolute point in character space.
  ik?: Partial<Record<Effector, { target?: Triple; pole?: Triple; weight?: number }>>;
};
export type PairCorrection = [RigCorrection, RigCorrection];
export type PoseKeyframe = { time: number; pair: PairCorrection };
export type PoseLibrary = { version: 1; poses: Partial<Record<PoseId, PairCorrection>>; timelines?: { tumbar?: PoseKeyframe[] } };
export const authoredPoses: PoseLibrary = structuredClone(saved) as PoseLibrary;
export const savedAuthoredPoses: PoseLibrary = structuredClone(saved) as PoseLibrary;
export const poseId = (t: Pick<Together, 'kind' | 'variant'>): PoseId => t.kind === 'cama' ? `cama:${Math.max(0, Math.min(2, t.variant)) as 0 | 1 | 2}` : t.kind === 'picnic' && t.variant === 0 ? 'picnic:sentados' : t.kind === 'picnic' && t.variant === 1 ? 'picnic:comer' : t.kind === 'sentados' && t.variant === 1 ? 'sentados:hombro' : t.kind;
export function copyPoseLibrary(target: PoseLibrary, next: PoseLibrary) {
  target.poses = structuredClone(next.poses);
  if (next.timelines) target.timelines = structuredClone(next.timelines); else delete target.timelines;
}
export function replacePoseLibrary(next: PoseLibrary) { copyPoseLibrary(authoredPoses, next); }

/** Timed deltas still follow the procedural animation; they do not freeze the skeleton. */
export function samplePoseTimeline(doc: PoseLibrary, pose: PoseId, time: number): PairCorrection | undefined {
  const keys = pose === 'tumbar' ? doc.timelines?.tumbar : undefined;
  if (!keys?.length) return undefined;
  if (time <= keys[0].time) return structuredClone(keys[0].pair);
  const next = keys.findIndex(key => key.time > time);
  if (next < 0) return structuredClone(keys[keys.length - 1].pair);
  const a = keys[next - 1], b = keys[next], t = (time - a.time) / (b.time - a.time);
  const u = t * t * (3 - 2 * t);
  return [blendCorrection(a.pair[0], b.pair[0], u), blendCorrection(a.pair[1], b.pair[1], u)];
}

/** Seed the old correction's entry envelope before the first edit, preserving saved final poses. */
export function ensurePoseKeyframe(doc: PoseLibrary, time: number): PoseKeyframe {
  const keys = (doc.timelines ??= {}).tumbar ??= [0, .45, 1.15, 2, 8].map(time => ({
    time, pair: ([0, 1] as const).map(i => blendCorrection({}, doc.poses.tumbar?.[i], time === 0 ? 0 : 1)) as PairCorrection,
  }));
  const rounded = Math.max(0, Math.min(8, Math.round(time * 1000) / 1000));
  const existing = keys.find(key => Math.abs(key.time - rounded) < .0005);
  if (existing) return existing;
  const key = { time: rounded, pair: samplePoseTimeline(doc, 'tumbar', rounded)! };
  keys.push(key); keys.sort((a, b) => a.time - b.time);
  return key;
}

/** Blend corrections when changing bed positions; missing edits mean the original animation. */
export function blendCorrection(from: RigCorrection = {}, to: RigCorrection = {}, u: number): RigCorrection {
  const v = (a: Triple = [0, 0, 0], b: Triple = [0, 0, 0]) => new Vector3(...a).lerp(new Vector3(...b), u).toArray() as Triple;
  const q = (a: Rotation = [0, 0, 0, 1], b: Rotation = [0, 0, 0, 1]) => new Quaternion(...a).slerp(new Quaternion(...b), u).toArray() as Rotation;
  const result: RigCorrection = { bones: {}, ik: {} };
  if (from.root || to.root) result.root = { position: v(from.root?.position, to.root?.position), rotation: q(from.root?.rotation, to.root?.rotation) };
  for (const name of new Set([...Object.keys(from.bones ?? {}), ...Object.keys(to.bones ?? {})]) as Set<EditableBone>) result.bones![name] = q(from.bones?.[name], to.bones?.[name]);
  for (const name of new Set([...Object.keys(from.ik ?? {}), ...Object.keys(to.ik ?? {})]) as Set<Effector>) {
    const a = from.ik?.[name], b = to.ik?.[name];
    // A fading pin retains its pole direction; target offsets blend back to zero.
    result.ik![name] = { target: v(a?.target, b?.target), pole: a?.pole && b?.pole ? v(a.pole, b.pole) : b?.pole ?? a?.pole, weight: (a ? a.weight ?? 1 : 0) * (1 - u) + (b ? b.weight ?? 1 : 0) * u };
  }
  return result;
}

export const POSE_LABELS: Record<PoseId, string> = { vals: 'Vals', manos: 'Tomarnos de las manos', beso: 'Beso', abrazo: 'Abrazo', picnic: 'Picnic · Acostados', cargar: 'Cargarla', tumbar: 'Ella lo tumba', 'cama:0': 'Cama · En tu pecho', 'cama:1': 'Cama · Cucharita', 'cama:2': 'Cama · Frente a frente', fogata: 'Fogata', farolitos: 'Farolitos (desactivados)', regazo: 'En sus piernas', sentados: 'Sentados juntos', 'sentados:hombro': 'Sentados · Ella en mi hombro', 'picnic:sentados': 'Picnic · Sentados', 'picnic:comer': 'Picnic · Comiendo sándwiches' };
export const BONE_LABELS: Record<EditableBone | 'Root', string> = { Root: 'Cuerpo completo', Hips: 'Cadera', Spine: 'Espalda', Chest: 'Pecho', Neck: 'Cuello', Head: 'Cabeza', Hair: 'Pelo', LeftUpperArm: 'Brazo izquierdo', LeftLowerArm: 'Codo izquierdo', LeftHand: 'Mano izquierda', RightUpperArm: 'Brazo derecho', RightLowerArm: 'Codo derecho', RightHand: 'Mano derecha', LeftUpperLeg: 'Muslo izquierdo', LeftLowerLeg: 'Rodilla izquierda', LeftFoot: 'Pie izquierdo', RightUpperLeg: 'Muslo derecho', RightLowerLeg: 'Rodilla derecha', RightFoot: 'Pie derecho' };
