import { useEffect, useMemo, useRef, useState, type CSSProperties, type RefObject } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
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
  type DanceState,
  type Formation,
} from '@shared/dance.ts';
import type { InputState } from './input';
import {
  createCouple,
  shortestAngle,
  stepCouple,
  type BodyInput,
  type CoupleState,
} from '@shared/simulation.ts';
import type { SongPlayer } from './SongPlayer';
import type { WorldDoc } from '@shared/world/types.ts';
import { spawnOf, worldCollision } from '@shared/world/world.ts';
import { IDLE_INPUT } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import { applyPulse, isPartnerStale, mergeInputs, reconcile } from '../net/netCouple';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';

const WALK_SPEED = 1.25;
// A la altura de los ojos y mirando apenas hacia arriba: los personajes abajo, el horizonte y el cielo encima.
const CAMERA_OFFSET = new Vector3(0, 1.7, 6.5);
const CAMERA_LOOK_HEIGHT = 2.0;
const CAMERA_FOLLOW_RATE = 3;
const DANCE_POSE_RATE = 8;
const GHOST_RATE = 4;
const WORLD_GRAY = 0.75;
const MAX_STEP = 1 / 20;
// Cuánto se queda a la vista una burbuja de chat sobre la cabeza de un personaje.
const BUBBLE_MS = 6000;
// Sobre la cabeza; se suma a la altura del modelo, que es la del personaje que la lleva.
const BUBBLE_HEIGHT = 0.3;

type Rigs = readonly [CharacterRig, CharacterRig];
type Bubble = { id: number; text: string } | null;

type DanceSession = {
  dance: DanceState;
  start: Formation;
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
const cameraLook = new Vector3(0, CAMERA_LOOK_HEIGHT, 0);

type Props = {
  input: InputState;
  song: SongPlayer;
  danceConfig: DanceConfig;
  danceActive: boolean;
  // Direcciones de los modelos ya descargados en la sala de espera.
  models: { el: string; ella: string };
  world: WorldDoc;
  // Cada cuadro, después de mover a la pareja: para detectar zonas sin servidor.
  onFrame?: (state: CoupleState) => void;
  net: Connection | null;
  // Aquí se engancharán las últimas palabras.
  onDanceFinished?: () => void;
  showSkeleton: boolean;
  beatRingRef: RefObject<HTMLDivElement | null>;
};

export function Couple({ input, song, danceConfig, danceActive, models, net, onDanceFinished, showSkeleton, beatRingRef, world: doc, onFrame }: Props) {
  const el = useGLTF(models.el);
  const ella = useGLTF(models.ella);
  const rigs = useMemo<Rigs>(() => [new CharacterRig(el), new CharacterRig(ella)], [el, ella]);
  const params = useMemo(() => [rigs[0].bodyParams(WALK_SPEED), rigs[1].bodyParams(WALK_SPEED)] as const, [rigs]);
  const state = useMemo(() => {
    const spawn = spawnOf(doc);
    return createCouple(spawn.leader, spawn.follower, spawn.yaw);
  }, [doc]);
  const world = useMemo(() => worldCollision(doc), [doc]);
  const session = useRef<DanceSession | null>(null);
  const ghost = useRef(0);
  // Un snapshot de una visita anterior a la experiencia no dice nada de dónde están ahora: se ignora.
  const initialSnapshotAt = useRef(net?.snapshotReceivedAt ?? 0);
  const appliedSnapshotAt = useRef(initialSnapshotAt.current);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const [bubbles, setBubbles] = useState<[Bubble, Bubble]>([null, null]);

  useEffect(() => {
    if (!net) return;
    return net.onMessage((message) => {
      if (message.type !== 'chat') return;
      const { id, seat, text } = message.message;
      setBubbles((current) => (seat === 0 ? [{ id, text }, current[1]] : [current[0], { id, text }]));
      window.setTimeout(
        () => setBubbles((current) => (current[seat]?.id === id ? (seat === 0 ? [null, current[1]] : [current[0], null]) : current)),
        BUBBLE_MS,
      );
    });
  }, [net]);

  useEffect(() => {
    if (!showSkeleton) return;
    rigs.forEach((rig) => scene.add(rig.skeletonHelper));
    return () => rigs.forEach((rig) => scene.remove(rig.skeletonHelper));
  }, [rigs, scene, showSkeleton]);

  // La cámara arranca ya detrás de la pareja, sin viajar desde otro punto del mapa.
  useEffect(() => {
    const [a, b] = state.bodies;
    focus.set((a.pos.x + b.pos.x) / 2, 0, (a.pos.z + b.pos.z) / 2);
    camera.position.copy(focus).add(CAMERA_OFFSET);
    cameraLook.copy(focus).setY(CAMERA_LOOK_HEIGHT);
    camera.lookAt(cameraLook);
  }, [camera, state]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, MAX_STEP);
    const presses = input.drainPresses();
    // En red, cada teléfono controla solo su puesto; sin servidor, este cliente controla a los dos.
    const own = net?.seat ?? null;
    const partner = own === null ? null : own === 0 ? 1 : 0;
    const partnerStale = net !== null && isPartnerStale(net);

    const dancing = danceActive && song.playing;
    if (dancing && !session.current) session.current = beginDance(state, danceConfig, net?.dance?.start);
    if (!dancing && session.current) {
      session.current = null;
      state.holding = false;
    }

    const current = session.current;
    if (current) {
      const now = song.songTimeAt(performance.now());
      for (const press of presses) {
        const player = own ?? press.player;
        const songTime = song.songTimeAt(press.timeStamp);
        if (!registerPress(current.dance, player, songTime)) continue;
        net?.send({ type: 'press', songTime });
      }
      for (const player of own === null ? ([0, 1] as const) : [own]) {
        if (!input.devHands[player]) continue;
        const feedback = autoPress(current.dance, player, now);
        if (!feedback) continue;
        net?.send({ type: 'press', songTime: pulseTime(current.dance.config, feedback.pulse) });
      }
      if (net && partner !== null) {
        for (const pulse of net.pulses.splice(0)) applyPulse(current.dance, pulse);
      }
      expirePulses(current.dance, now);

      const phase = dancePhase(current.dance, now);
      const poses = partnerPoses(formationAt(current.start, phase.progress));
      const blend = 1 - Math.exp(-DANCE_POSE_RATE * dt);
      state.bodies.forEach((body, i) => {
        body.pos.x += (poses[i].pos.x - body.pos.x) * blend;
        body.pos.z += (poses[i].pos.z - body.pos.z) * blend;
        body.yaw += shortestAngle(poses[i].yaw - body.yaw) * blend;
        body.vel.x = body.vel.z = body.speed = 0;
      });
      rigs.forEach((rig, i) => {
        placeRig(rig, state, i);
        // Si se pierde la conexión, el paso se detiene: la canción sigue, pero no hay con quién darlo.
        const stepping = phase.stepping && !phase.finished && !partnerStale;
        rig.animate({ mode: 'dance', barU: phase.barU, pulse: phase.pulse, stepping, stepIndex: phase.stepIndex }, dt);
      });
      updateDanceArmGoals(rigs);

      if (phase.finished && !current.finishedNotified) {
        current.finishedNotified = true;
        onDanceFinished?.();
      }
      updateBeatRing(beatRingRef, current.dance.config, now);
    } else {
      let inputs: [BodyInput, BodyInput] = [input.read(0), input.read(1)];
      if (net && own !== null && partner !== null) {
        const mine = mergeInputs(inputs[0], inputs[1]);
        net.sendInput(mine);
        const theirs = partnerStale || !net.snapshot ? IDLE_INPUT : net.snapshot.inputs[partner];
        inputs = own === 0 ? [mine, theirs] : [theirs, mine];
      }
      stepCouple(state, params, inputs, dt, world);
      if (net && own !== null && net.snapshot && net.snapshotReceivedAt !== appliedSnapshotAt.current) {
        appliedSnapshotAt.current = net.snapshotReceivedAt;
        reconcile(state, net.snapshot, own, net.serverNow());
      }
      rigs.forEach((rig, i) => {
        placeRig(rig, state, i);
        rig.animate({ mode: 'walk', speed: state.bodies[i].speed }, dt);
      });
      updateWalkArmGoals(rigs, state);
      if (beatRingRef.current) beatRingRef.current.style.opacity = '0';
    }
    rigs.forEach((rig) => rig.applyArmIK(dt));
    onFrame?.(state);

    // Sin noticias del otro: se vuelve fantasma y el mundo pierde color.
    // Antes del primer snapshot todavía no hay noticias que perder; solo cuenta si el otro está desconectado.
    if (net && appliedSnapshotAt.current === initialSnapshotAt.current) {
      ghost.current = partner !== null && !net.connected[partner] ? 1 : 0;
    } else {
      ghost.current += ((partnerStale ? 1 : 0) - ghost.current) * (1 - Math.exp(-GHOST_RATE * dt));
    }
    rigs.forEach((rig, i) => rig.setGhost(i === partner ? ghost.current : 0));
    const filter = ghost.current > 0.01 ? `grayscale(${(WORLD_GRAY * ghost.current).toFixed(2)})` : '';
    if (canvas.style.filter !== filter) canvas.style.filter = filter;

    const [a, b] = state.bodies;
    focus.set((a.pos.x + b.pos.x) / 2, 0, (a.pos.z + b.pos.z) / 2);
    const follow = 1 - Math.exp(-CAMERA_FOLLOW_RATE * dt);
    camera.position.lerp(cameraGoal.copy(focus).add(CAMERA_OFFSET), follow);
    cameraLook.lerp(focus.setY(CAMERA_LOOK_HEIGHT), follow);
    camera.lookAt(cameraLook);
  });

  return (
    <>
      <primitive object={rigs[0].root}>{bubbles[0] && <ChatBubble text={bubbles[0].text} height={rigs[0].height + BUBBLE_HEIGHT} />}</primitive>
      <primitive object={rigs[1].root}>{bubbles[1] && <ChatBubble text={bubbles[1].text} height={rigs[1].height + BUBBLE_HEIGHT} />}</primitive>
    </>
  );
}

function ChatBubble({ text, height }: { text: string; height: number }) {
  return (
    <Html center position={[0, height, 0]} style={bubbleStyle} zIndexRange={[2, 0]}>
      {text}
    </Html>
  );
}

const bubbleStyle: CSSProperties = {
  width: 'max-content',
  maxWidth: 180,
  padding: '6px 10px',
  borderRadius: 14,
  background: alpha(PALETTE.dusk, 0.85),
  border: `1px solid ${COLORS.overlayLine}`,
  color: COLORS.overlayText,
  font: `13px ${SANS}`,
  lineHeight: 1.3,
  textAlign: 'center',
  overflowWrap: 'anywhere',
  whiteSpace: 'pre-wrap',
  pointerEvents: 'none',
};

function placeRig(rig: CharacterRig, state: CoupleState, index: number) {
  const body = state.bodies[index];
  rig.root.position.set(body.pos.x, 0, body.pos.z);
  rig.root.rotation.y = body.yaw;
}

// The couple dances from where they stand, with him facing her. En red, la formación inicial la fija el servidor.
function beginDance(state: CoupleState, config: DanceConfig, serverStart?: Formation): DanceSession {
  const [a, b] = state.bodies;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  return {
    dance: createDance(config),
    start: serverStart ?? {
      center: { x: (a.pos.x + b.pos.x) / 2, z: (a.pos.z + b.pos.z) / 2 },
      heading: Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : a.yaw,
    },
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

/**
 * Abrazo de vals. Él lleva la mano derecha a la espalda de ella, bajo el omóplato, y ella apoya la
 * izquierda en el brazo de él; las otras dos se toman y se sostienen afuera, a la altura del hombro
 * de él. Eso es el «marco» del vals, y lo que lo distingue del slow dance —donde las cuatro manos se
 * quedaban sobre el cuerpo del otro— es que los codos van abiertos, no colgando.
 */
function updateDanceArmGoals([el, ella]: Rigs) {
  el.basis(elForward, elLeft);
  ella.basis(ellaForward, ellaLeft);

  // Mirándose de frente, el lado izquierdo de él coincide con el derecho de ella: ahí van las manos
  // tomadas, afuera del hombro y un poco por encima de él.
  el.shoulderWorld('Left', shoulderA);
  ella.shoulderWorld('Right', shoulderB);
  hold.lerpVectors(shoulderA, shoulderB, 0.5).addScaledVector(elLeft, 0.16 * el.height);
  hold.y += 0.05 * el.height;
  // Cada mano se corre un poco hacia su propio hombro, para que no queden una dentro de la otra.
  for (const [rig, side, shoulder] of [
    [el, 'Left', shoulderA],
    [ella, 'Right', shoulderB],
  ] as const) {
    toward.set(shoulder.x - hold.x, 0, shoulder.z - hold.z);
    if (toward.lengthSq() > 1e-8) toward.normalize();
    target.copy(hold).addScaledVector(toward, 0.025);
    rig.setArmGoal(side, target, 1, 'frame');
  }

  // Su mano derecha, abierta sobre la espalda de ella.
  ella.boneWorld('Chest', target);
  target.addScaledVector(ellaLeft, 0.06 * ella.height).addScaledVector(ellaForward, -0.055 * ella.height);
  target.y += 0.045 * ella.height;
  el.setArmGoal('Right', target, 1, 'embrace');

  // Su mano izquierda, apoyada en el brazo de él, justo debajo del hombro.
  el.boneWorld('RightUpperArm', target);
  target.addScaledVector(elForward, -0.025 * el.height).addScaledVector(elLeft, -0.015 * el.height);
  target.y -= 0.01 * el.height;
  ella.setArmGoal('Left', target, 1, 'frame');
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
