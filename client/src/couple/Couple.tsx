import { useEffect, useMemo, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Vector3 } from 'three';
import { CharacterRig } from '../characters/CharacterRig';
import type { InputState } from './input';
import {
  createCouple,
  holdDistance,
  maxHoldDistance,
  stepCouple,
  type BodyParams,
  type CoupleState,
} from './simulation';

const EL_URL = '/models/placeholder-el.glb';
const ELLA_URL = '/models/placeholder-ella.glb';
const WALK_SPEED = 1.25;
const CAMERA_OFFSET = new Vector3(0, 3.2, 5);
const CAMERA_FOLLOW_RATE = 3;
const MAX_STEP = 1 / 20;

type Rigs = readonly [CharacterRig, CharacterRig];

const shoulderA = new Vector3();
const shoulderB = new Vector3();
const hold = new Vector3();
const target = new Vector3();
const toward = new Vector3();
const focus = new Vector3();
const cameraGoal = new Vector3();
const cameraLook = new Vector3(0, 0.9, 0);

type Props = {
  input: InputState;
  showSkeleton: boolean;
  statusRef: RefObject<HTMLDivElement | null>;
};

export function Couple({ input, showSkeleton, statusRef }: Props) {
  const el = useGLTF(EL_URL);
  const ella = useGLTF(ELLA_URL);
  const rigs = useMemo<Rigs>(() => [new CharacterRig(el), new CharacterRig(ella)], [el, ella]);
  const params = useMemo(() => [rigs[0].bodyParams(WALK_SPEED), rigs[1].bodyParams(WALK_SPEED)] as const, [rigs]);
  const state = useMemo(() => createCouple({ x: -0.4, z: 0 }, { x: 0.4, z: 0 }, Math.PI), []);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);

  useEffect(() => {
    if (!showSkeleton) return;
    rigs.forEach((rig) => scene.add(rig.skeletonHelper));
    return () => rigs.forEach((rig) => scene.remove(rig.skeletonHelper));
  }, [rigs, scene, showSkeleton]);

  useEffect(() => {
    camera.position.copy(CAMERA_OFFSET);
    camera.lookAt(cameraLook);
  }, [camera]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, MAX_STEP);
    stepCouple(state, params, [input.read(0), input.read(1)], dt);

    rigs.forEach((rig, i) => {
      const body = state.bodies[i];
      rig.root.position.set(body.pos.x, 0, body.pos.z);
      rig.root.rotation.y = body.yaw;
      rig.animate(body.speed, dt);
    });
    updateArmGoals(rigs, state);
    rigs.forEach((rig) => rig.applyArmIK(dt));

    const [a, b] = state.bodies;
    focus.set((a.pos.x + b.pos.x) / 2, 0, (a.pos.z + b.pos.z) / 2);
    const follow = 1 - Math.exp(-CAMERA_FOLLOW_RATE * dt);
    camera.position.lerp(cameraGoal.copy(focus).add(CAMERA_OFFSET), follow);
    cameraLook.lerp(focus.setY(0.9), follow);
    camera.lookAt(cameraLook);

    writeStatus(statusRef, state, params);
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
    </>
  );
}

function updateArmGoals(rigs: Rigs, state: CoupleState) {
  const [rigA, rigB] = rigs;
  const [a, b] = state.bodies;

  for (const rig of rigs) {
    rig.setArmGoal('Left', null, 0);
    rig.setArmGoal('Right', null, 0);
  }

  if (state.holding) {
    rigA.shoulderWorld(a.handSide, shoulderA);
    rigB.shoulderWorld(b.handSide, shoulderB);
    // Split the gap by reach so the shorter arm is never asked to stretch further than the longer one.
    hold.lerpVectors(shoulderA, shoulderB, rigA.reach / (rigA.reach + rigB.reach));
    // Hands hang as low as both arms allow, so they rise naturally as the two drift apart.
    const lowest = (s: Vector3, reach: number) =>
      s.y - Math.sqrt(Math.max(0, (0.95 * reach) ** 2 - (s.x - hold.x) ** 2 - (s.z - hold.z) ** 2));
    hold.y = Math.max(lowest(shoulderA, rigA.reach), lowest(shoulderB, rigB.reach)) + 0.02;

    for (const [rig, body, shoulder] of [
      [rigA, a, shoulderA],
      [rigB, b, shoulderB],
    ] as const) {
      toward.set(shoulder.x - hold.x, 0, shoulder.z - hold.z);
      if (toward.lengthSq() > 1e-8) toward.normalize();
      target.copy(hold).addScaledVector(toward, 0.03);
      rig.setArmGoal(body.handSide, target, 1);
    }
    return;
  }

  rigs.forEach((rig, i) => {
    const body = state.bodies[i];
    if (!body.offering) return;
    const other = state.bodies[1 - i];
    rig.shoulderWorld(body.handSide, shoulderA);
    rigs[1 - i].shoulderWorld(other.handSide, shoulderB);
    toward.set(shoulderB.x - shoulderA.x, 0, shoulderB.z - shoulderA.z);
    if (toward.lengthSq() > 1e-8) toward.normalize();
    target.copy(shoulderA).addScaledVector(toward, rig.reach * 0.55);
    target.y = shoulderA.y - rig.reach * 0.55;
    rig.setArmGoal(body.handSide, target, 0.85);
  });
}

function writeStatus(
  statusRef: RefObject<HTMLDivElement | null>,
  state: CoupleState,
  params: readonly [BodyParams, BodyParams],
) {
  const node = statusRef.current;
  if (!node) return;
  const [a, b] = state.bodies;
  const text = [
    `Él: ${a.offering ? 'ofrece la mano' : '—'}`,
    `Ella: ${b.offering ? 'ofrece la mano' : '—'}`,
    state.holding ? 'Tomados de la mano' : 'Separados',
    `${holdDistance(state, params).toFixed(2)} / ${maxHoldDistance(params).toFixed(2)} m`,
  ].join('  ·  ');
  if (node.textContent !== text) node.textContent = text;
}
