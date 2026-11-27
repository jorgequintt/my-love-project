// Shared by the browser and Vite's fixed-path save endpoint. No filesystem or Three dependency.
export const POSE_IDS = ['vals', 'manos', 'beso', 'abrazo', 'picnic', 'cargar', 'tumbar', 'cama:0', 'cama:1', 'cama:2', 'fogata', 'farolitos', 'regazo'];
export const EDITABLE_BONES = ['Hips', 'Spine', 'Chest', 'Neck', 'Head', 'Hair', 'LeftUpperArm', 'LeftLowerArm', 'LeftHand', 'RightUpperArm', 'RightLowerArm', 'RightHand', 'LeftUpperLeg', 'LeftLowerLeg', 'LeftFoot', 'RightUpperLeg', 'RightLowerLeg', 'RightFoot'];
export const EFFECTORS = ['LeftHand', 'RightHand', 'LeftFoot', 'RightFoot'];
const object = value => value !== null && typeof value === 'object' && !Array.isArray(value);
function keys(value, allowed) { if (!object(value) || Object.keys(value).some(key => !allowed.includes(key))) throw new Error('Campos de pose desconocidos'); }
function vector(value, size, max) { if (!Array.isArray(value) || value.length !== size || value.some(n => !Number.isFinite(n) || Math.abs(n) > max)) throw new Error('Transformación inválida'); }
function quaternion(value) { vector(value, 4, 1.001); if (Math.abs(Math.hypot(...value) - 1) > .01) throw new Error('Rotación sin normalizar'); }
export function validatePoseLibrary(value) {
  keys(value, ['version', 'poses']);
  if (value.version !== 1) throw new Error('Versión de poses incompatible');
  keys(value.poses, POSE_IDS);
  for (const pair of Object.values(value.poses)) {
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
          keys(effector, ['target', 'pole']);
          if (effector.target !== undefined) vector(effector.target, 3, 5);
          if (effector.pole !== undefined) vector(effector.pole, 3, 5);
        }
      }
    }
  }
  return value;
}
