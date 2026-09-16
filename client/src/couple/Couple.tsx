import { useEffect, useMemo, useRef, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { useGLTF } from '@react-three/drei';
import { Vector3 } from 'three';
import { CharacterRig } from '../characters/CharacterRig';
import {
  autoPress,
  createDance,
  dancePhase,
  expirePulses,
  formationAt,
  partnerPoses,
  pulseDuration,
  pulseTime,
  registerPress,
  totalPulses,
  type DanceConfig,
  type DancePhase,
  type DanceState,
  type Formation,
  type PressFeedback,
} from './dance';
import type { InputState } from './input';
import {
  createCouple,
  holdDistance,
  maxHoldDistance,
  shortestAngle,
  stepCouple,
  type BodyParams,
  type CoupleState,
} from './simulation';
import type { SongPlayer } from './SongPlayer';

const EL_URL = '/models/placeholder-el.glb';
const ELLA_URL = '/models/placeholder-ella.glb';
const WALK_SPEED = 1.25;
const CAMERA_OFFSET = new Vector3(0, 3.2, 5);
const CAMERA_FOLLOW_RATE = 3;
const DANCE_POSE_RATE = 8;
const MAX_STEP = 1 / 20;

type Rigs = readonly [CharacterRig, CharacterRig];

type DanceSession = {
  dance: DanceState;
  start: Formation;
  feedback: [PressFeedback | null, PressFeedback | null];
  finishedNotified: boolean;
};

const shoulderA = new Vector3();
const shoulderB = new Vector3();
const hold = new Vector3();
const target = new Vector3();
const toward = new Vector3();
const elForward = new Vector3();
const elLeft = new Vector3();
const ellaForward = new Vector3();
const ellaLeft = new Vector3();
const focus = new Vector3();
const cameraGoal = new Vector3();
const cameraLook = new Vector3(0, 0.9, 0);

type Props = {
  input: InputState;
  song: SongPlayer;
  danceConfig: DanceConfig;
  danceActive: boolean;
  onDanceFinished: () => void;
  showSkeleton: boolean;
  statusRef: RefObject<HTMLDivElement | null>;
  beatRingRef: RefObject<HTMLDivElement | null>;
};

export function Couple({ input, song, danceConfig, danceActive, onDanceFinished, showSkeleton, statusRef, beatRingRef }: Props) {
  const el = useGLTF(EL_URL);
  const ella = useGLTF(ELLA_URL);
  const rigs = useMemo<Rigs>(() => [new CharacterRig(el), new CharacterRig(ella)], [el, ella]);
  const params = useMemo(() => [rigs[0].bodyParams(WALK_SPEED), rigs[1].bodyParams(WALK_SPEED)] as const, [rigs]);
  const state = useMemo(() => createCouple({ x: -0.4, z: 0 }, { x: 0.4, z: 0 }, Math.PI), []);
  const session = useRef<DanceSession | null>(null);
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
    const presses = input.drainPresses();

    const dancing = danceActive && song.playing;
    if (dancing && !session.current) session.current = beginDance(state, danceConfig);
    if (!dancing && session.current) {
      session.current = null;
      state.holding = false;
    }

    const current = session.current;
    if (current) {
      const now = song.songTimeAt(performance.now());
      for (const press of presses) {
        const feedback = registerPress(current.dance, press.player, song.songTimeAt(press.timeStamp));
        if (feedback) current.feedback[press.player] = feedback;
      }
      for (const player of [0, 1] as const) {
        if (!input.devHands[player]) continue;
        const feedback = autoPress(current.dance, player, now);
        if (feedback) current.feedback[player] = feedback;
      }
      expirePulses(current.dance, now);

      const phase = dancePhase(current.dance, now);
      const poses = partnerPoses(formationAt(current.start, phase.progress, current.dance.config));
      const blend = 1 - Math.exp(-DANCE_POSE_RATE * dt);
      state.bodies.forEach((body, i) => {
        body.pos.x += (poses[i].pos.x - body.pos.x) * blend;
        body.pos.z += (poses[i].pos.z - body.pos.z) * blend;
        body.yaw += shortestAngle(poses[i].yaw - body.yaw) * blend;
        body.vel.x = body.vel.z = body.speed = 0;
      });
      rigs.forEach((rig, i) => {
        placeRig(rig, state, i);
        rig.animate({ mode: 'dance', barU: phase.barU, stepping: phase.stepping && !phase.finished }, dt);
      });
      updateDanceArmGoals(rigs);

      if (phase.finished && !current.finishedNotified) {
        current.finishedNotified = true;
        onDanceFinished();
      }
      writeDanceStatus(statusRef, current, phase);
      updateBeatRing(beatRingRef, current.dance.config, now);
    } else {
      stepCouple(state, params, [input.read(0), input.read(1)], dt);
      rigs.forEach((rig, i) => {
        placeRig(rig, state, i);
        rig.animate({ mode: 'walk', speed: state.bodies[i].speed }, dt);
      });
      updateWalkArmGoals(rigs, state);
      writeWalkStatus(statusRef, state, params);
      if (beatRingRef.current) beatRingRef.current.style.opacity = '0';
    }
    rigs.forEach((rig) => rig.applyArmIK(dt));

    const [a, b] = state.bodies;
    focus.set((a.pos.x + b.pos.x) / 2, 0, (a.pos.z + b.pos.z) / 2);
    const follow = 1 - Math.exp(-CAMERA_FOLLOW_RATE * dt);
    camera.position.lerp(cameraGoal.copy(focus).add(CAMERA_OFFSET), follow);
    cameraLook.lerp(focus.setY(0.9), follow);
    camera.lookAt(cameraLook);
  });

  return (
    <>
      <primitive object={rigs[0].root} />
      <primitive object={rigs[1].root} />
    </>
  );
}

function placeRig(rig: CharacterRig, state: CoupleState, index: number) {
  const body = state.bodies[index];
  rig.root.position.set(body.pos.x, 0, body.pos.z);
  rig.root.rotation.y = body.yaw;
}

// The couple waltzes from where they stand, with him facing her.
function beginDance(state: CoupleState, config: DanceConfig): DanceSession {
  const [a, b] = state.bodies;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  return {
    dance: createDance(config),
    start: {
      center: { x: (a.pos.x + b.pos.x) / 2, z: (a.pos.z + b.pos.z) / 2 },
      heading: Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : a.yaw,
    },
    feedback: [null, null],
    finishedNotified: false,
  };
}

function updateWalkArmGoals(rigs: Rigs, state: CoupleState) {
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

// Closed waltz hold: his right hand on her left shoulder blade, her left hand on his right shoulder,
// and his left hand joined with her right, extended to his left.
function updateDanceArmGoals([el, ella]: Rigs) {
  el.basis(elForward, elLeft);
  ella.basis(ellaForward, ellaLeft);

  ella.boneWorld('Chest', target);
  target
    .addScaledVector(ellaLeft, 0.05 * ella.height)
    .addScaledVector(ellaForward, -0.075 * ella.height);
  target.y += 0.07 * ella.height;
  el.setArmGoal('Right', target, 1, 'frame');

  el.boneWorld('RightUpperArm', target);
  target
    .addScaledVector(elLeft, -0.02 * el.height)
    .addScaledVector(elForward, 0.02 * el.height);
  target.y += 0.015 * el.height;
  ella.setArmGoal('Left', target, 1, 'frame');

  el.shoulderWorld('Left', shoulderA);
  ella.shoulderWorld('Right', shoulderB);
  hold.lerpVectors(shoulderA, shoulderB, 0.5).addScaledVector(elLeft, 0.16 * el.height);
  hold.y = Math.min(shoulderA.y, shoulderB.y) - 0.02 * el.height;
  for (const [rig, side, shoulder] of [
    [el, 'Left', shoulderA],
    [ella, 'Right', shoulderB],
  ] as const) {
    toward.set(shoulder.x - hold.x, 0, shoulder.z - hold.z);
    if (toward.lengthSq() > 1e-8) toward.normalize();
    target.copy(hold).addScaledVector(toward, 0.03);
    rig.setArmGoal(side, target, 1, 'frame');
  }
}

function updateBeatRing(ring: RefObject<HTMLDivElement | null>, c: DanceConfig, now: number) {
  const node = ring.current;
  if (!node) return;
  const duration = pulseDuration(c);
  const next = Math.max(c.countInPulses, Math.ceil((now - c.firstDownbeat) / duration));
  const remaining = pulseTime(c, next) - now;
  const approach = 1 - Math.min(Math.max(remaining / duration, 0), 1);
  node.style.opacity = next >= totalPulses(c) ? '0' : String(0.15 + 0.85 * approach * approach);
  node.style.transform = `scale(${1 + (1 - approach) * 0.8})`;
}

function writeText(statusRef: RefObject<HTMLDivElement | null>, parts: string[]) {
  const node = statusRef.current;
  const text = parts.join('  ·  ');
  if (node && node.textContent !== text) node.textContent = text;
}

function writeWalkStatus(statusRef: RefObject<HTMLDivElement | null>, state: CoupleState, params: readonly [BodyParams, BodyParams]) {
  const [a, b] = state.bodies;
  writeText(statusRef, [
    `Él: ${a.offering ? 'ofrece la mano' : '—'}`,
    `Ella: ${b.offering ? 'ofrece la mano' : '—'}`,
    state.holding ? 'Tomados de la mano' : 'Separados',
    `${holdDistance(state, params).toFixed(2)} / ${maxHoldDistance(params).toFixed(2)} m`,
  ]);
}

function writeDanceStatus(statusRef: RefObject<HTMLDivElement | null>, session: DanceSession, phase: DancePhase) {
  const c = session.dance.config;
  const total = totalPulses(c);
  const describe = (feedback: PressFeedback | null) => {
    if (!feedback) return '—';
    const ms = Math.round(feedback.offset * 1000);
    return `${feedback.hit ? '' : 'fuera '}${ms >= 0 ? '+' : ''}${ms} ms`;
  };
  writeText(statusRef, [
    phase.finished ? 'Fin de la canción' : phase.pulse < c.countInPulses ? 'Escucha el compás…' : `Compás ${Math.min(phase.pulse + 1, total)} / ${total}`,
    `Pasos juntos: ${session.dance.successes.length}`,
    `Él ${describe(session.feedback[0])}`,
    `Ella ${describe(session.feedback[1])}`,
  ]);
}
