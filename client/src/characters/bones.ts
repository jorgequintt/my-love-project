import type { Bone, Object3D } from 'three';

export const HUMANOID_BONES = [
  'Hips',
  'Spine',
  'Chest',
  'Neck',
  'Head',
  'LeftUpperArm',
  'LeftLowerArm',
  'LeftHand',
  'RightUpperArm',
  'RightLowerArm',
  'RightHand',
  'LeftUpperLeg',
  'LeftLowerLeg',
  'LeftFoot',
  'RightUpperLeg',
  'RightLowerLeg',
  'RightFoot',
] as const;

export type HumanoidBoneName = (typeof HUMANOID_BONES)[number];
export type HumanoidBones = Record<HumanoidBoneName, Bone>;

const MIXAMO_NAMES: Record<HumanoidBoneName, string> = {
  Hips: 'Hips',
  Spine: 'Spine',
  Chest: 'Spine2',
  Neck: 'Neck',
  Head: 'Head',
  LeftUpperArm: 'LeftArm',
  LeftLowerArm: 'LeftForeArm',
  LeftHand: 'LeftHand',
  RightUpperArm: 'RightArm',
  RightLowerArm: 'RightForeArm',
  RightHand: 'RightHand',
  LeftUpperLeg: 'LeftUpLeg',
  LeftLowerLeg: 'LeftLeg',
  LeftFoot: 'LeftFoot',
  RightUpperLeg: 'RightUpLeg',
  RightLowerLeg: 'RightLeg',
  RightFoot: 'RightFoot',
};

// GLTFLoader strips ':' from node names, so "mixamorig:LeftArm" arrives as "mixamorigLeftArm".
const normalize = (name: string) => name.replace(/^mixamorig\d*:?/i, '').toLowerCase();

export function resolveHumanoidBones(root: Object3D): HumanoidBones {
  const byName = new Map<string, Bone>();
  root.traverse((object) => {
    if ((object as Bone).isBone) byName.set(normalize(object.name), object as Bone);
  });

  const bones = {} as HumanoidBones;
  const missing: HumanoidBoneName[] = [];
  for (const name of HUMANOID_BONES) {
    const bone = byName.get(name.toLowerCase()) ?? byName.get(MIXAMO_NAMES[name].toLowerCase());
    if (bone) bones[name] = bone;
    else missing.push(name);
  }
  if (missing.length > 0) throw new Error(`Faltan huesos en el modelo: ${missing.join(', ')}`);
  return bones;
}
