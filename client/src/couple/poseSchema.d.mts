import type { PoseLibrary } from './poseLibrary';
export const POSE_IDS: readonly import('./poseLibrary').PoseId[];
export const EDITABLE_BONES: readonly import('./poseLibrary').EditableBone[];
export const EFFECTORS: readonly import('./poseLibrary').Effector[];
export function validatePoseLibrary(value: unknown): PoseLibrary;
