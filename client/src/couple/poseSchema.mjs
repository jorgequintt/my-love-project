// Shared by the browser and Vite's fixed-path save endpoint. No filesystem or Three dependency.
export const POSE_IDS = ['vals', 'manos', 'beso', 'abrazo', 'picnic', 'cargar', 'tumbar', 'cama:0', 'cama:1', 'cama:2', 'fogata', 'farolitos', 'regazo', 'sentados', 'sentados:hombro', 'picnic:sentados', 'picnic:comer'];
export const EDITABLE_BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Hair', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightUpperArm', 'RightLowerArm', 'RightHand', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot'];
export const EFFECTORS = ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed) { if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) throw new Error('Campos de pose desconocidos'); }
function vector(value, size, max) { if (!Array.isArray(value) || value.length !== size || value.some(n => !Number.isFinite(n) || Math.abs(n) > max)) throw new Error('Transformación inválida'); }
function quaternion(value) { vector(value, 4, 1.001); if (Math.abs(Math.hypot(...value) - 1) > .01) throw new Error('Rotación sin normalizar'); }
export function validatePoseLibrary(value) {
  keys(value, ['version', 'poses', 'timelines']);
  if (value.version !== 1) throw new Error('Versión de poses incompatible');
  keys(value.poses, POSE_IDS);
  for (const pair of Object.values(value.poses)) validatePair(pair, false);
  if (value.timelines !== undefined) {
    keys(value.timelines, ['tumbar']);
    for (const timeline of Object.values(value.timelines)) {
      if (!Array.isArray(timeline) || !timeline.length || timeline.length > 300) throw new Error('Claves de tiempo inválidas');
      let previous = -1;
      for (const frame of timeline) {
        keys(frame, ['time', 'pair']);
        if (!Number.isFinite(frame.time) || frame.time < 0 || frame.time > 8 || frame.time - previous < .0005) throw new Error('Las claves deben estar ordenadas entre 0 y 8 segundos');
        previous = frame.time;
        validatePair(frame.pair, true);
      }
    }
  }
  return value;
}
function validatePair(pair, timed) {
    if (!Array.isArray(pair) || pair.length !== 2) throw new Error('Faltan los dos personajes');
    for (const patch of pair) {
      keys(patch, ['root', 'bones', 'ik']);
      if (patch.root !== undefined) {
        keys(patch.root, ['position', 'rotation']);
        if (patch.root.position !== undefined) vector(patch.root.position, 3, 5);
        if (patch.root.rotation !== undefined) quaternion(patch.root.rotation);
      }
      if (patch.bones !== undefined) { keys(patch.bones, EDITABLE_BONES); Object.values(patch.bones).forEach(quaternion); }
      if (patch.ik !== undefined) {
        keys(patch.ik, EFFECTORS);
        for (const effector of Object.values(patch.ik)) {
          keys(effector, timed ? ['target', 'pole', 'weight'] : ['target', 'pole']);
          if (effector.weight !== undefined && (!Number.isFinite(effector.weight) || effector.weight < 0 || effector.weight > 1)) throw new Error('Peso IK inválido');
          if (effector.target !== undefined) vector(effector.target, 3, 5);
          if (effector.pole !== undefined) vector(effector.pole, 3, 5);
        }
      }
    }
}
