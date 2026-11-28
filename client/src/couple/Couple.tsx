import { SeatedPoseAnimator } from './seatedArms';
import { seatingExit } from '@shared/seating.ts';
import { authoredPoses, blendCorrection } from './poseLibrary';
import { danceKissNear } from '@shared/danceEnding.ts';
import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties, type RefObject } from 'react';
import { BED, bedExit, insideRoom, type Room } from '@shared/world/cottage.ts';
import { critterView } from '../experience/critterView';
import { TogetherAnimator, togetherShot } from './together';
import { PicnicBlanket } from './PicnicBlanket';
import { PicnicFood } from './PicnicFood';
import { Campfire } from './Campfire';
import { emitCall } from '../experience/calls';
import { emitForest } from '../finds/events';
import { useFrame, useThree } from '@react-three/fiber';
import { Html, useGLTF } from '@react-three/drei';
import { PointLight, Vector3 } from 'three';
import { CharacterRig, HIS_SIT_SPREAD } from '../characters/CharacterRig';
import {
  autoPress,
  createDance,
  dancePhase,
  expirePulses,
  DEFAULT_STYLE,
  figureAt,
  finalFormation,
  type Figure,
  HOLD_GAP,
  HOLD_SECONDS,
  partnerPoses,
  holdStartTime,
  pulseDuration,
  pulseTime,
  registerPress,
  totalPulses,
  type DanceConfig,
  type DanceState,
  type DanceStyle,
  type Formation,
} from '@shared/dance.ts';
import type { InputState } from './input';
import {
  createCouple,
  shortestAngle,
  stepCouple,
  type BodyInput,
  type BodyState,
  type CoupleState,
} from '@shared/simulation.ts';
import type { SongPlayer } from './SongPlayer';
import type { WorldDoc } from '@shared/world/types.ts';
import { floorHeightAt, floorsOf, spawnOf, worldCollision, type Floor } from '@shared/world/world.ts';
import { terrainHeight } from '@shared/world/terrain.ts';
import { nearestFreeSpot, neighborSpot, type BenchSpot } from '@shared/benches.ts';
import { IDLE_INPUT } from '@shared/protocol.ts';
import { carryDrop, lapExit, tackleExit } from '@shared/together.ts';
import { goldenBoost } from '@shared/critters.ts';
import type { Connection } from '../net/Connection';
import { applyPulse, isPartnerStale, mergeInputs, reconcile } from '../net/netCouple';
import { danceBody, updateDanceArmGoals } from './danceArms';
import { orbitEndAngle } from '@shared/orbit.ts';
import { occluderFade } from '../world/WorldScene';
import { dancePose } from './dancePose';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { TypingDots } from '../ui/TypingDots';

const WALK_SPEED = 1.25;
// Caminando antes del baile: un poco más arriba y mirando hacia el camino, con menos cielo y más jardín.
const CAMERA_OFFSET_WALK = new Vector3(0, 2.5, 6.3);
const CAMERA_LOOK_WALK = 1.1;
// Después del baile, de noche: a la altura de los ojos y mirando apenas hacia arriba, para ver las estrellas.
const CAMERA_OFFSET_NIGHT = new Vector3(0, 1.7, 6.5);
const CAMERA_LOOK_NIGHT = 2.0;
// La de ahora, entre las dos según cuánto anocheció después del baile (0–1).
const CAMERA_OFFSET = new Vector3();
const lieShift = new Vector3();
// Adentro de la casita: más cerca y más bajo; la cámara queda a este margen (m) de las paredes.
const CAMERA_OFFSET_INDOOR = new Vector3(0, 1.8, 3.4);
const CAMERA_LOOK_INDOOR = 1.05;
// Acostados: más arriba, a los pies de la cama.
const CAMERA_OFFSET_LYING = new Vector3(0, 2.4, 2.6);
const INDOOR_RATE = 3;
let CAMERA_LOOK_HEIGHT = CAMERA_LOOK_WALK;
function blendCamera(night: number) {
  CAMERA_OFFSET.lerpVectors(CAMERA_OFFSET_WALK, CAMERA_OFFSET_NIGHT, night);
  CAMERA_LOOK_HEIGHT = CAMERA_LOOK_WALK + (CAMERA_LOOK_NIGHT - CAMERA_LOOK_WALK) * night;
}
blendCamera(0);
const CAMERA_FOLLOW_RATE = 3;
// Con el joystick más inclinado que esto (0–1), ya se está moviendo: se sueltan las manos del final del baile.
const AFTERGLOW_MOVE = 0.2;
const DANCE_POSE_RATE = 8;
const GHOST_RATE = 4;
// Saltar: cuánto (m) y cuánto dura (s); girar: una vuelta en este tiempo.
// Donde queda el cuerpo del que no está: fuera del mapa.
const AWAY = { x: 5000, z: 5000 };
// Después de avisar dónde quedó, cuánto se espera antes de volver a aceptar correcciones del servidor.
const PLACE_HOLD_MS = 700;
// Acostado, la espalda queda sobre el colchón (se gira desde los pies).
const LIE_LIFT = 0.13;
const JUMP_HEIGHT = 0.4;
const JUMP_SECONDS = 0.55;
// Al llamar: un saltito chico, como quien se pone en puntas de pie.
const CALL_SECONDS = 0.4;
const CALL_HEIGHT = 0.07;
const WORLD_GRAY = 0.75;
const MAX_STEP = 1 / 20;
// Al terminar el baile del claro, cuánto tardan la cámara, los cuerpos y los brazos en volver a lo de siempre.
const SETTLE_MS = 5000;
// El beso (ms): empieza a acercarse un poco antes de la hora del beso y tarda esto en llegar; al final, esto en separarse.
// Cuánto se queda a la vista una burbuja de chat sobre la cabeza (aparece, se lee y se desvanece sola).
const BUBBLE_MS = 9000;
// Cuántas se apilan por persona; la más nueva queda pegada a la cabeza y las viejas suben y se achican.
const BUBBLE_STACK = 4;
// Sobre la cabeza; se suma a la altura del modelo, que es la del personaje que la lleva.
const BUBBLE_HEIGHT = 0.12;
// Más cerca que esto (m), las burbujas de los dos se pisarían: cada una se corre hacia su lado.
const BUBBLE_APART = 2.5;
const screenA = new Vector3();
const screenB = new Vector3();

type Rigs = readonly [CharacterRig, CharacterRig];

// Dónde se ve a cada uno ahora (no donde dice la simulación): para lo que va con ellos, como un animalito en brazos.
export const coupleView = { x: [0, 0], z: [0, 0], yaw: [0, 0], height: [1.7, 1.6], seat: [null, null] as (number | null)[], hands: [new Vector3(), new Vector3()] };
type Bubble = { id: number; text: string };
const noSubscribe = () => () => {};

type DanceSession = {
  dance: DanceState;
  // Cuál baile del servidor es (por su hora de inicio): si empieza otro enseguida, se vuelve a empezar.
  serverStartsAt: number | null;
  style: DanceStyle;
  start: Formation;
  // Dónde quedan al terminar los pasos (para que la cámara termine de perfil).
  end: Formation;
  finishedNotified: boolean;
};
// Dónde se dibuja a cada uno: igual a la simulación, salvo al volver del claro, que se acomodan despacio.
type Display = { x: number; z: number; yaw: number };

const shoulderA = new Vector3();
const shoulderB = new Vector3();
const hold = new Vector3();
const target = new Vector3();
const toward = new Vector3();
const focus = new Vector3();
// Adónde mira la cámara al caminar: el propio personaje, o el medio de los dos si van de la mano.
const aim = new Vector3();
const turnedOffset = new Vector3();
const CAMERA_UP = new Vector3(0, 1, 0);
// Cuánto gira la cámara por cada píxel que se desliza el dedo (todo el ancho del teléfono: media vuelta).
const CAMERA_DRAG = 0.008;
const cameraGoal = new Vector3();
const cameraLook = new Vector3(0, CAMERA_LOOK_HEIGHT, 0);
// Dónde estaba la cámara cuando terminó el baile del claro: desde ahí vuelve, acelerando y frenando suave.
const settleFrom = { position: new Vector3(), look: new Vector3() };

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
  // El baile del claro, en el reloj de este teléfono (performance.now()): cuándo empezó la canción y cuándo el beso.
  scene?: { startsAt: number; kissAt: number | null } | null;
  // Cuánto anocheció después del baile (0–1): la cámara pasa de mirar el camino a mirar el cielo.
  afterDance?: () => number;
};

export function Couple({ input, song, danceConfig, danceActive, models, net, onDanceFinished, showSkeleton, beatRingRef, world: doc, onFrame, scene: glade, afterDance }: Props) {
  const spot = useRef<PointLight>(null);
  const sceneRef = useRef(glade);
  sceneRef.current = glade;
  const el = useGLTF(models.el);
  const ella = useGLTF(models.ella);
  const rigs = useMemo<Rigs>(() => [Object.assign(new CharacterRig(el), { sitSpread: HIS_SIT_SPREAD }), new CharacterRig(ella)], [el, ella]);
  const params = useMemo(() => [rigs[0].bodyParams(WALK_SPEED), rigs[1].bodyParams(WALK_SPEED)] as const, [rigs]);
  const state = useMemo(() => {
    const spawn = spawnOf(doc);
    return createCouple(spawn.leader, spawn.follower, spawn.yaw);
  }, [doc]);
  const world = useMemo(() => worldCollision(doc), [doc]);
  const floors = useMemo(() => floorsOf(doc), [doc]);
  // Las interacciones de los dos (besarse, abrazarse…, docs/juntos.md): las poses encima de la simulación.
  const togetherAnim = useMemo(() => new TogetherAnimator(), []);
  const seatedAnim = useMemo(() => new SeatedPoseAnimator(), []);
  const restoredSeats = useRef<[number, number] | null>(null);
  const restoredPartnerSeat = useRef<{ index: number; until: number } | null>(null);
  useEffect(() => net?.onMessage(message => {
    if (message.type === 'together' && message.seated) restoredSeats.current = message.seated;
    if (message.type === 'seatedShoulder') input.cuddle = message.leaning;
  }), [net, input]);
  const groundAt = useMemo(() => (x: number, z: number) => floorHeightAt(floors, x, z), [floors]);
  const session = useRef<DanceSession | null>(null);
  const ghost = useRef(0);
  const indoor = useRef(0);
  const lying = useRef(0);
  const aimGround = useRef(0);
  const lastRoom = useRef<Room | null>(null);
  const wasSolo = useRef(false);
  const holdReconcileUntil = useRef(0);
  // Si iban de la mano en el cuadro anterior: al tomarse, los dos sonríen con los ojos.
  const wasHolding = useRef(false);
  // Saltar o girar (SV-35): la última cuenta vista de cada uno (null: todavía ninguna) y desde cuándo lo hace.
  const emoteSeen = useRef<[number | null, number | null]>([null, null]);
  const emoteAt = useRef<[{ kind: 'jump' | 'call'; at: number } | null, { kind: 'jump' | 'call'; at: number } | null]>([null, null]);
  const display = useRef<[Display, Display]>([
    { x: 0, z: 0, yaw: 0 },
    { x: 0, z: 0, yaw: 0 },
  ]);
  // Hasta cuándo dura el regreso lento (performance.now()).
  const settleUntil = useRef(0);
  // Al terminar el baile del claro siguen tomados de las dos manos, de frente, como quedaron, hasta que alguno se
  // mueve (camina, se sienta o da la mano para caminar). `lastFigure`: cómo estaban en el último cuadro del baile.
  const lastFigure = useRef<Figure | null>(null);
  const afterglow = useRef<Figure | null>(null);
  // Dónde y hacia dónde mira cada uno mientras están quietos después del baile: no los mueve nada más.
  const afterglowPoses = useRef<{ pos: { x: number; z: number }; yaw: number }[]>([]);
  // Un snapshot de una visita anterior a la experiencia no dice nada de dónde están ahora: se ignora.
  const initialSnapshotAt = useRef(net?.snapshotReceivedAt ?? 0);
  const appliedSnapshotAt = useRef(initialSnapshotAt.current);
  const scene = useThree((s) => s.scene);
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const [bubbles, setBubbles] = useState<[Bubble[], Bubble[]]>([[], []]);
  // Los puntitos sobre la cabeza del otro mientras escribe (los propios no: ya se ve el teclado).
  const typingBits = useSyncExternalStore(net?.subscribe ?? noSubscribe, () =>
    net && net.seat !== null ? (net.typing[0] && net.seat !== 0 ? 1 : 0) | (net.typing[1] && net.seat !== 1 ? 2 : 0) : 0,
  );
  const typing: [boolean, boolean] = [(typingBits & 1) !== 0, (typingBits & 2) !== 0];
  // Cerca el uno del otro, cada pila de burbujas se corre hacia su lado de la pantalla, para no pisarse (SV-18):
  // −1 hacia la izquierda, 1 hacia la derecha, 0 centrada sobre la cabeza.
  const [bubbleSides, setBubbleSides] = useState<[number, number]>([0, 0]);
  const bubbleSidesRef = useRef<[number, number]>([0, 0]);

  useEffect(() => {
    if (!net) return;
    const timers = new Set<number>();
    const update = (seat: 0 | 1, change: (stack: Bubble[]) => Bubble[]) =>
      setBubbles((current) => (seat === 0 ? [change(current[0]), current[1]] : [current[0], change(current[1])]));
    const unsubscribe = net.onMessage((message) => {
      if (message.type !== 'chat') return;
      const { id, seat, text } = message.message;
      update(seat, (stack) => [...stack, { id, text }].slice(-BUBBLE_STACK));
      const timer = window.setTimeout(() => {
        timers.delete(timer);
        update(seat, (stack) => stack.filter((bubble) => bubble.id !== id));
      }, BUBBLE_MS);
      timers.add(timer);
    });
    return () => {
      unsubscribe();
      timers.forEach((timer) => window.clearTimeout(timer));
    };
  }, [net]);

  useEffect(() => {
    if (!showSkeleton) return;
    rigs.forEach((rig) => scene.add(rig.skeletonHelper));
    return () => rigs.forEach((rig) => scene.remove(rig.skeletonHelper));
  }, [rigs, scene, showSkeleton]);

  // Hacia dónde mira la cámara (0: al norte). Ella la gira deslizando un dedo por la escena (fuera del joystick y los
  // botones, que están encima y se quedan con sus toques). SV-13
  const cameraYaw = useRef(0);
  // Cuánto se acercó la cámara con dos dedos o la rueda (1 = la distancia de la toma; solo en la cama).
  const cameraZoom = useRef(1);
  const bedOrbit = useRef({ startedAt: -1, yaw: 0 });
  useEffect(() => {
    let dragging: { id: number; x: number } | null = null;
    // Los dedos que están sobre la escena, para pellizcar.
    const touches = new Map<number, { x: number; y: number }>();
    let pinch = 0;
    const spread = () => {
      const [a, b] = [...touches.values()];
      return Math.hypot(a.x - b.x, a.y - b.y);
    };
    const zoom = (factor: number) => {
      cameraZoom.current = Math.min(Math.max(cameraZoom.current * factor, ZOOM_MIN), ZOOM_MAX);
    };
    const wheel = (e: WheelEvent) => zoom(Math.exp(e.deltaY * 0.0015));
    const down = (e: PointerEvent) => {
      touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2) {
        pinch = spread();
        dragging = null;
      }
      if (dragging || touches.size > 1) return;
      dragging = { id: e.pointerId, x: e.clientX };
    };
    const move = (e: PointerEvent) => {
      if (touches.has(e.pointerId)) touches.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (touches.size === 2 && pinch > 0) {
        const now = spread();
        if (now > 0) zoom(pinch / now);
        pinch = now;
        return;
      }
      if (!dragging || e.pointerId !== dragging.id) return;
      // Deslizar hacia la derecha mira hacia la derecha.
      cameraYaw.current -= (e.clientX - dragging.x) * CAMERA_DRAG;
      dragging.x = e.clientX;
    };
    const up = (e: PointerEvent) => {
      touches.delete(e.pointerId);
      if (touches.size < 2) pinch = 0;
      if (dragging && e.pointerId === dragging.id) dragging = null;
    };
    canvas.addEventListener('wheel', wheel, { passive: true });
    canvas.addEventListener('pointerdown', down);
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    return () => {
      canvas.removeEventListener('wheel', wheel);
      canvas.removeEventListener('pointerdown', down);
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
    };
  }, [canvas]);

  // La cámara arranca ya detrás de quien maneja este teléfono, sin viajar desde otro punto del mapa.
  useEffect(() => {
    blendCamera(afterDance?.() ?? 0);
    const mine = state.bodies[net?.seat ?? input.touchTarget];
    focus.set(mine.pos.x, 0, mine.pos.z);
    camera.position.copy(focus).add(turnedOffset.copy(CAMERA_OFFSET).applyAxisAngle(CAMERA_UP, cameraYaw.current));
    cameraLook.copy(focus).setY(CAMERA_LOOK_HEIGHT);
    camera.lookAt(cameraLook);
    // Solo al montar (o al cambiar de estado): no cada vez que cambia la conexión.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [camera, state]);

  useFrame((_, rawDt) => {
    if (import.meta.env.DEV) (window as unknown as { __couple: unknown }).__couple = { state, rigs, input, camera, scene, net, fade: occluderFade, look: cameraLook, emoteAt, emoteSeen };
    const dt = Math.min(rawDt, MAX_STEP);
    const presses = input.drainPresses();
    // En red, cada teléfono controla solo su puesto; sin servidor, este cliente controla a los dos.
    const own = net?.seat ?? null;
    const partner = own === null ? null : own === 0 ? 1 : 0;
    const partnerStale = net !== null && isPartnerStale(net);
    // El otro no está (sin conexión, o no entró): no se ve, y su cuerpo queda lejos para no estorbar (SC-4).
    const absent = net !== null && partner !== null && (net.solo || !net.connected[partner]);
    if (absent && partner !== null) {
      const body = state.bodies[partner];
      body.pos = { ...AWAY };
      body.vel = { x: 0, z: 0 };
      body.seat = null;
      state.holding = false;
    }
    // Volvió la conexión después de jugar sola: el servidor la deja donde quedó, y mientras tanto no la corrige.
    if (net?.solo) wasSolo.current = true;
    else if (net && wasSolo.current && own !== null && net.welcomed) {
      wasSolo.current = false;
      const body = state.bodies[own];
      net.send({ type: 'place', pos: { x: body.pos.x, z: body.pos.z }, yaw: body.yaw });
      holdReconcileUntil.current = performance.now() + PLACE_HOLD_MS;
    }

    const dancing = danceActive && song.playing;
    if (dancing && session.current && net?.dance && session.current.serverStartsAt !== net.dance.startsAt) session.current = null;
    if (dancing && !session.current) {
      session.current = { ...beginDance(state, danceConfig, net?.dance?.start, net?.dance?.style), serverStartsAt: net?.dance?.startsAt ?? null };
      // El baile los levanta del banco.
      input.sit(null);
      state.bodies.forEach((body) => {
        body.seat = null;
        body.cuddling = false;
      });
      rigs.forEach((rig) => {
        rig.setSitting(false);
        rig.setLean(0);
      });
    }
    if (!dancing && session.current) {
      // Del claro: la cámara, la luz y las manos se quedan como en el final del baile hasta que alguno se mueve; recién
      // entonces todo vuelve a la normalidad, despacio (ver más abajo).
      afterglow.current = session.current.dance.config.automatic ? lastFigure.current : null;
      if (afterglow.current) {
        // Donde los deja el servidor: de frente, a la distancia justa para tomarse de las dos manos. Si se quedaran a
        // la del beso, la simulación los separaría de un tirón (y eso contaría como moverse).
        const poses = partnerPoses(afterglow.current.formation, HOLD_GAP);
        // Hacia donde miraban al terminar la canción (no la cuenta de la figura: así no giran ni un poco).
        afterglowPoses.current = poses.map((pose, i) => ({ pos: { ...pose.pos }, yaw: state.bodies[i].yaw }));
        state.bodies.forEach((body, i) => {
          body.pos = { ...poses[i].pos };
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
        });
      }
      session.current = null;
      state.holding = false;
    }
    const settle = Math.max(0, (settleUntil.current - performance.now()) / SETTLE_MS);
    rigs.forEach((rig) => (rig.blendScale = 1 - 0.85 * settle));

    const current = session.current;
    if (current) {
      const now = song.songTimeAt(performance.now());
      // En el baile del claro los pasos salen solos: no hay nada que tocar.
      for (const press of current.dance.config.automatic ? [] : presses) {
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
      const config = current.dance.config;
      // En el claro, al terminar los pasos se sueltan del vals despacio y quedan de frente, tomados de las dos manos.
      const rest = config.automatic ? ease(Math.min(Math.max((now - holdStartTime(config)) / HOLD_SECONDS, 0), 1)) : 0;
      // El beso: desde que empieza hasta que pasan sus segundos. Se acercan un poco antes y se separan al final.
      const kissAt = sceneRef.current?.kissAt ?? null;
      const clock = performance.now();
      // Acercarse y besarse son un solo movimiento: se van acercando mientras inclinan las caras, y al final se
      // separan mientras se enderezan.
      const near =
        kissAt === null
          ? 0
          : danceKissNear((clock - kissAt) / 1000);
      const figure = figureAt(current.style, current.start, phase);
      lastFigure.current = figure;
      const gap = figure.gap + (HOLD_GAP - figure.gap) * rest + (dancePose.kiss.gap - HOLD_GAP) * near;
      const poses = partnerPoses(figure.formation, gap);
      // Para que los labios coincidan, ella se corre un poco hacia la izquierda de él al acercarse.
      const shift = dancePose.kiss.side * near;
      poses[1].pos.x += Math.cos(figure.formation.heading) * shift;
      poses[1].pos.z -= Math.sin(figure.formation.heading) * shift;
      // En los giros, ella da la vuelta sobre sí misma.
      poses[1].yaw += figure.spin;
      const blend = 1 - Math.exp(-DANCE_POSE_RATE * dt);
      state.bodies.forEach((body, i) => {
        body.pos.x += (poses[i].pos.x - body.pos.x) * blend;
        body.pos.z += (poses[i].pos.z - body.pos.z) * blend;
        body.yaw += shortestAngle(poses[i].yaw - body.yaw) * blend;
        body.vel.x = body.vel.z = body.speed = 0;
      });
      rigs.forEach((rig, i) => {
        placeRig(rig, showAt(display.current[i], state.bodies[i], 1), floors);
        // Si se pierde la conexión, el paso se detiene: la canción sigue, pero no hay con quién darlo.
        const stepping = phase.stepping && !phase.finished && !partnerStale;
        rig.animate({ mode: 'dance', barU: phase.barU, pulse: phase.pulse, stepping, stepIndex: phase.stepIndex, rest, body: danceBody(figure, i) }, dt);
      });
      updateDanceArmGoals(rigs, rest, figure);
      rigs[0].setKiss(near, dancePose.kiss.el);
      rigs[1].setKiss(near, dancePose.kiss.ella);
      rigs.forEach((rig, i) => {
        if (authoredPoses.poses.vals || authoredPoses.poses.manos || authoredPoses.poses.beso) {
          const held = blendCorrection(authoredPoses.poses.vals?.[i], authoredPoses.poses.manos?.[i], rest);
          rig.setPoseCorrection(blendCorrection(held, authoredPoses.poses.beso?.[i], near), 1, figure.formation.heading);
        }
      });

      if (phase.finished && !current.finishedNotified) {
        current.finishedNotified = true;
        onDanceFinished?.();
      }
      if (current.dance.config.automatic) {
        if (beatRingRef.current) beatRingRef.current.style.opacity = '0';
      } else {
        updateBeatRing(beatRingRef, current.dance.config, now);
      }
    } else {
      const restored = restoredSeats.current;
      if (restored) {
        restoredSeats.current = null;
        state.bodies.forEach((body, i) => {
          const spot = world.seats?.[restored[i]];
          if (!spot) return;
          body.pos = { x: spot.x, z: spot.z }; body.yaw = spot.yaw; body.seat = restored[i]; body.cuddling = false;
          body.vel = { x: 0, z: 0 }; body.speed = 0;
        });
        input.sit(restored[own ?? input.touchTarget]);
        holdReconcileUntil.current = performance.now() + 500;
        if (partner !== null) restoredPartnerSeat.current = { index: restored[partner], until: holdReconcileUntil.current };
      }
      let inputs: [BodyInput, BodyInput] = [input.read(0), input.read(1)];
      if (net && own !== null && partner !== null) {
        const mine = mergeInputs(inputs[0], inputs[1]);
        net.sendInput(mine);
        let theirs = partnerStale || !net.snapshot ? IDLE_INPUT : net.snapshot.inputs[partner];
        const restoredPartner = restoredPartnerSeat.current;
        if (restoredPartner) {
          if (theirs.seat === restoredPartner.index || performance.now() >= restoredPartner.until) restoredPartnerSeat.current = null;
          else theirs = { ...theirs, seat: restoredPartner.index, cuddle: false };
        }
        inputs = own === 0 ? [mine, theirs] : [theirs, mine];
      }
      // Lo que dice el servidor de la interacción en curso: la simulación local hace lo mismo (sin predecir pasos).
      const leavingBed = state.together;
      if (net?.together && !state.together) input.sit(null);
      if (leavingBed?.kind === 'cama' && leavingBed.gettingUpAt !== undefined && !net?.together) {
        // Match the room immediately; its next periodic snapshot can arrive a few frames later.
        const bed = { id: 'bed-exit', x: leavingBed.x, z: leavingBed.z, r: leavingBed.yaw, s: 1, v: 0 };
        state.bodies.forEach((body, i) => {
          body.pos = bedExit(bed, i as 0 | 1);
          body.yaw = bed.r + (i === 0 ? -1 : 1) * Math.PI / 2;
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
        });
      }
      if (leavingBed?.kind === 'tumbar' && !net?.together) {
        // Se levantan del pasto, como hace el servidor.
        state.bodies.forEach((body, i) => {
          const exit = tackleExit(leavingBed, i as 0 | 1);
          body.pos = exit.pos;
          body.yaw = exit.yaw;
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
        });
      }
      if (!restored && leavingBed && ['regazo', 'sentados'].includes(leavingBed.kind) && !net?.together && !(leavingBed.approach && net && net.serverNow() < leavingBed.startedAt)) {
        // Salen por el espacio libre del asiento, igual que en el servidor.
        state.bodies.forEach((body, i) => {
          const exit = leavingBed.seating ? seatingExit(leavingBed.seating, i as 0 | 1) : lapExit(leavingBed, i as 0 | 1);
          body.pos = exit.pos;
          body.yaw = exit.yaw;
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
        });
      }
      if (leavingBed?.kind === 'cargar' && !net?.together) {
        // Al bajarla: de pie delante de él, como hace el servidor (y ahí se queda aunque él siga caminando).
        const drop = carryDrop(state.bodies[0]);
        const ella = state.bodies[1];
        ella.pos = drop.pos;
        ella.yaw = drop.yaw;
        ella.vel = { x: 0, z: 0 };
        ella.speed = 0;
      }
      state.together = net?.together ?? null;
      state.boost = [goldenBoost(critterView.list ?? [], 0), goldenBoost(critterView.list ?? [], 1)];
      stepCouple(state, params, inputs, dt, world, net?.serverNow() ?? performance.now());
      if (net && own !== null && net.snapshot && net.snapshotReceivedAt !== appliedSnapshotAt.current && performance.now() > holdReconcileUntil.current) {
        appliedSnapshotAt.current = net.snapshotReceivedAt;
        reconcile(state, net.snapshot, own, net.serverNow(), input.seatRequest);
        // El servidor vio el pedido y no lo sentó (el lugar se ocupó, o quedó lejos): se olvida el pedido.
        const server = net.snapshot.bodies[own];
        if (input.seatRequest !== null && (net.snapshot.inputs[own].seat ?? null) === input.seatRequest && server.seat !== input.seatRequest) {
          input.sit(null);
        }
      }
      // Sin servidor, un pedido que la simulación no aceptó se olvida enseguida.
      const mine = own ?? input.touchTarget;
      if (!net && input.seatRequest !== null && state.bodies[mine].seat === null) input.sit(null);
      // Recién terminado el baile: de frente, tomados de las dos manos y mirándose, con la cámara del final, mientras
      // nadie se mueva. Moverse es que alguno use el joystick (o se siente, o den la mano para caminar): entonces todo
      // vuelve a la normalidad, despacio.
      const moving = inputs.some((one) => Math.hypot(one.move.x, one.move.z) > AFTERGLOW_MOVE);
      if (afterglow.current && (moving || state.holding || !!state.together || state.bodies.some((body) => body.seat !== null))) {
        afterglow.current = null;
        settleUntil.current = performance.now() + SETTLE_MS;
        settleFrom.position.copy(camera.position);
        settleFrom.look.copy(cameraLook);
      }
      const still = afterglow.current;
      // Quietos: ni la simulación (que separa a los que están muy juntos) ni las correcciones del servidor (que tiene
      // su propia cuenta de hacia dónde miran) los mueven o los giran.
      if (still) {
        state.bodies.forEach((body, i) => {
          const pose = afterglowPoses.current[i];
          if (!pose) return;
          body.pos = { ...pose.pos };
          body.yaw = pose.yaw;
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
        });
      }
      // Al volver del claro, se acomodan despacio a donde la simulación los puso (y, quietos después del baile,
      // se deslizan suave de la distancia del beso a la de tomarse de las manos).
      const follow = still ? 1 - Math.exp(-3 * dt) : settle > 0 ? 1 - Math.exp(-2 * (1 - settle) * dt - 0.4 * dt) : 1;
      rigs.forEach((rig, i) => {
        const body = state.bodies[i];
        placeRig(rig, showAt(display.current[i], body, follow), floors);
        // En la cama (SC-25): acostado boca arriba, con la cabeza hacia la cabecera; sin sentarse.
        const lying = body.seat !== null && world.seats?.[body.seat]?.lie === true;
        // (Durante una interacción, sentarse y recostarse lo decide ella: si no, se pararían antes de animar.)
        const posing = !!net?.together;
        if (!posing) rig.setSitting(body.seat !== null && !lying);
        rig.root.rotation.order = 'YXZ';
        rig.root.rotation.x = lying ? -Math.PI / 2 : 0;
        if (lying) rig.root.position.y = BED.mattress + LIE_LIFT;
        // Ella se recuesta en el hombro de él: hacia el lado donde él está.
        if (!posing) rig.setLean(i === 1 && body.cuddling ? sideToward(body, state.bodies[0]) : 0);
        rig.setPartner(rigs[1 - i].root.position, state.holding);
        if (state.holding && !wasHolding.current) rig.smile(1.4);
        // Quietos después del baile: la pose del final (ella mirándolo hacia arriba, el pelo como en el baile).
        if (still) rig.animate({ mode: 'dance', barU: 0, pulse: 0, stepping: false, stepIndex: 0, rest: 1, body: danceBody(still, i) }, dt);
        else if (!(net?.together?.approach && (net.serverNow() < net.together.startedAt || ['fogata', 'sentados'].includes(net.together.kind))) && !['cama', 'picnic', 'beso', 'manos', 'regazo', 'sentados'].includes(net?.together?.kind ?? '')) rig.animate({ mode: 'walk', speed: body.speed }, dt);
      });
      wasHolding.current = state.holding;
      // Las interacciones: las raíces y las poses encima de donde los puso la simulación.
      const together = net?.together ?? null;
      const togetherT = together && net ? (net.serverNow() - together.startedAt) / 1000 : 0;
      togetherAnim.apply(rigs, together, togetherT, together ? floorHeightAt(floors, together.x, together.z) : 0, dt);
      if (togetherAnim.busy) rigs.forEach((rig) => rig.root.updateMatrixWorld(true));
      // Saltos y llamados: los propios al tocar el botón; los del otro, cuando llegan sus controles.
      const now = performance.now();
      rigs.forEach((rig, i) => {
        const count = inputs[i].emote ?? 0;
        const seen = emoteSeen.current[i];
        // Solo cuando el contador sube (si el otro se queda sin señal un momento, sus controles vuelven a 0 y después a lo
        // de antes: eso no es un gesto nuevo).
        if (seen !== null && count > seen) {
          const kind = count % 2 === 0 ? 'jump' : 'call';
          emoteAt.current[i] = { kind, at: now };
          if (kind === 'call') emitCall(i as 0 | 1);
          else emitForest({ kind: 'jump', seat: i as 0 | 1 });
        }
        if (count > 0 || seen === null) emoteSeen.current[i] = count;
        const emote = emoteAt.current[i];
        if (!emote) return;
        const t = (now - emote.at) / 1000;
        if (emote.kind === 'jump' && t < JUMP_SECONDS) rig.root.position.y += JUMP_HEIGHT * Math.sin((Math.PI * t) / JUMP_SECONDS);
        else if (emote.kind === 'call' && t < CALL_SECONDS) rig.root.position.y += CALL_HEIGHT * Math.sin((Math.PI * t) / CALL_SECONDS);
        else emoteAt.current[i] = null;
      });
      // El beso termina de soltarse (el baile se corta un poco antes de que lo haga del todo).
      if (still) { updateDanceArmGoals(rigs, 1, still); rigs.forEach((rig, i) => rig.setPoseCorrection(authoredPoses.poses.manos?.[i], 1, still.formation.heading)); }
      else {
        updateWalkArmGoals(rigs, state);
        seatedAnim.apply(rigs, state, world.seats ?? [], dt, togetherAnim.busy);
        // Quien carga un animalito lo lleva en brazos, delante del pecho.
        for (const critter of critterView.list ?? []) {
          const holder = critter[7];
          if (holder === 0 || holder === 1) carryInArms(rigs[holder]);
        }
        // Abrazados (o cargándola…): las manos van sobre el otro.
        togetherAnim.arms(rigs);
      }
      // Juntos (abrazados, en la cama…) no se ofrece sentarse ni acostarse solo.
      publishSeatStatus(input, state, mine, state.together ? [] : (world.seats ?? []));
      if (beatRingRef.current) beatRingRef.current.style.opacity = '0';
    }
    rigs.forEach((rig) => rig.applyArmIK(dt));
    // Si el otro no está, su cuerpo vuelve lejos también después de las correcciones del servidor (que lo deja donde
    // estaba): si no, en los cuadros con corrección parecía estar en otro lado y el cielo parpadeaba (Jorge, 27 nov).
    if (absent && partner !== null) state.bodies[partner].pos = { ...AWAY };
    onFrame?.(state);

    // Sin noticias del otro: se vuelve fantasma y el mundo pierde color.
    // Antes del primer snapshot todavía no hay noticias que perder; solo cuenta si el otro está desconectado.
    if (net && appliedSnapshotAt.current === initialSnapshotAt.current) {
      ghost.current = partner !== null && !net.connected[partner] ? 1 : 0;
    } else {
      // Fantasma solo si está pero se cortó un momento; si no está, simplemente no se ve (y el mundo no pierde color).
      ghost.current += ((partnerStale && !absent ? 1 : 0) - ghost.current) * (1 - Math.exp(-GHOST_RATE * dt));
    }
    if (absent) ghost.current = 0;
    rigs.forEach((rig, i) => {
      rig.setGhost(i === partner ? ghost.current : 0);
      rig.root.visible = !(absent && i === partner);
    });
    const filter = ghost.current > 0.01 ? `grayscale(${(WORLD_GRAY * ghost.current).toFixed(2)})` : '';
    if (canvas.style.filter !== filter) canvas.style.filter = filter;

    const [a, b] = state.bodies;
    focus.set((a.pos.x + b.pos.x) / 2, 0, (a.pos.z + b.pos.z) / 2);
    const follow = 1 - Math.exp(-CAMERA_FOLLOW_RATE * dt);
    // El baile del claro: una luz cálida sobre ellos, y la cámara que los rodea y se acerca muy despacio
    // a lo largo de la canción; para el beso, de perfil y cerca.
    const light = spot.current;
    const shot = sceneRef.current && session.current ? sceneShot(session.current, sceneRef.current, performance.now()) : null;
    if (light) {
      // Siempre encendida (en 0 fuera del baile): prender o apagar una luz hace que el teléfono recompile los materiales.
      light.intensity += ((shot || afterglow.current ? 7 : 0) - light.intensity) * (1 - Math.exp(-0.5 * dt));
      light.position.set(focus.x, 3, focus.z);
    }
    // Solo en desarrollo: `window.__freeCam = [x, y, z]` deja la cámara ahí (relativa a la pareja) mirándolos, para
    // revisar poses; con seis números, [x, y, z, mirarX, mirarY, mirarZ] en coordenadas del mundo, para revisar el jardín.
    const freeCam = import.meta.env.DEV ? (window as unknown as { __freeCam?: number[] }).__freeCam : undefined;
    if (freeCam?.length === 6) {
      camera.position.set(freeCam[0], freeCam[1], freeCam[2]);
      camera.lookAt(freeCam[3], freeCam[4], freeCam[5]);
      return;
    }
    if (freeCam) {
      camera.position.set(focus.x + freeCam[0], freeCam[1], focus.z + freeCam[2]);
      camera.lookAt(focus.x, 0.8, focus.z);
      return;
    }
    // Después del baile, quietos: la cámara se queda donde terminó, mirándolos.
    if (!shot && afterglow.current) {
      camera.lookAt(cameraLook);
      return;
    }
    if (shot) {
      const glide = 1 - Math.exp(-0.8 * dt);
      camera.position.lerp(cameraGoal.copy(shot.position), glide);
      cameraLook.lerp(shot.look, glide);
      camera.lookAt(cameraLook);
      return;
    }
    // Abrazados, de picnic, tumbados: una toma para verlos a los dos (JU-14).
    const together = net?.together ?? null;
    if (together && togetherShot(together, (net!.serverNow() - together.startedAt) / 1000, floorHeightAt(floors, together.x, together.z), togetherCam, togetherLook, world)) {
      // En la cama (Jorge, 27 nov): la toma se gira deslizando el dedo y se acerca o aleja con dos dedos (o la rueda).
      if (together.kind === 'cama') {
        if (bedOrbit.current.startedAt !== together.startedAt) {
          bedOrbit.current = { startedAt: together.startedAt, yaw: cameraYaw.current };
          cameraZoom.current = 1;
        }
        togetherCam.sub(togetherLook).applyAxisAngle(CAMERA_UP, cameraYaw.current - bedOrbit.current.yaw).multiplyScalar(cameraZoom.current).add(togetherLook);
      }
      const glide = 1 - Math.exp(-1.6 * dt);
      camera.position.lerp(togetherCam, glide);
      cameraLook.lerp(togetherLook, glide);
      camera.lookAt(cameraLook);
      return;
    }
    blendCamera(afterDance?.() ?? 0);
    // Sigue al propio personaje; de la mano, al medio de los dos. SV-12
    const mine = state.bodies[net?.seat ?? input.touchTarget];
    if (state.holding) aim.copy(focus);
    else aim.set(mine.pos.x, 0, mine.pos.z);
    // Tumbado: la cámara de siempre, pero mirando al medio de los dos (él queda acostado detrás de sus pies).
    const tackled = net?.together?.kind === 'tumbar' ? net.together : null;
    if (tackled) aim.set(tackled.x - Math.sin(tackled.yaw) * 0.85, 0, tackled.z - Math.cos(tackled.yaw) * 0.85);
    // En la manta o sentados: la cámara libre sigue el lugar compartido.
    if (net?.together && ['picnic', 'sentados', 'regazo', 'fogata'].includes(net.together.kind) && net.serverNow() >= net.together.startedAt) aim.set(net.together.x, 0, net.together.z);
    // Acostado (SC-25): se mira el medio de la cama (el cuerpo va de los pies hacia la cabecera), desde los pies.
    const lyingNow = mine.seat !== null && world.seats?.[mine.seat]?.lie === true;
    lying.current += ((lyingNow ? 1 : 0) - lying.current) * (1 - Math.exp(-INDOOR_RATE * dt));
    if (lying.current > 0.01) aim.add(lieShift.set(-Math.sin(mine.yaw) * 0.8, 0, -Math.cos(mine.yaw) * 0.8).multiplyScalar(lying.current));
    input.cameraYaw = cameraYaw.current;
    const room = world.rooms?.find((r) => insideRoom(r, aim.x, aim.z));
    // La cámara ya no entra a la cabaña (Jorge, 27 nov): se queda a su distancia de siempre y lo que tapa se vuelve
    // transparente (house/Cabin.tsx).
    indoor.current += (0 - indoor.current) * (1 - Math.exp(-INDOOR_RATE * dt));
    if (room) lastRoom.current = room;
    turnedOffset.copy(CAMERA_OFFSET).lerp(CAMERA_OFFSET_INDOOR, indoor.current).lerp(CAMERA_OFFSET_LYING, lying.current).applyAxisAngle(CAMERA_UP, cameraYaw.current).multiplyScalar(cameraZoom.current);
    cameraGoal.copy(aim).add(turnedOffset);
    // Adentro, la cámara ya no queda encerrada: las paredes que tapan se cortan (CV-43, house/Cabin.tsx).
    // Subiendo la montaña (JU-52), la cámara sube con el suelo, suave.
    aimGround.current += (terrainHeight(aim.x, aim.z) - aimGround.current) * (1 - Math.exp(-6 * dt));
    cameraGoal.y += aimGround.current;
    // (Y nunca dentro de la ladera, si la cámara queda cuesta arriba.)
    cameraGoal.y = Math.max(cameraGoal.y, terrainHeight(cameraGoal.x, cameraGoal.z) + 1.6);
    aim.setY(CAMERA_LOOK_HEIGHT + (CAMERA_LOOK_INDOOR - CAMERA_LOOK_HEIGHT) * indoor.current + aimGround.current);
    if (settle > 0) {
      // Al volver del claro, la cámara regresa a su lugar de siempre sin apuro.
      const u = ease(1 - settle);
      camera.position.lerpVectors(settleFrom.position, cameraGoal, u);
      cameraLook.lerpVectors(settleFrom.look, aim, u);
    } else {
      camera.position.lerp(cameraGoal, follow);
      cameraLook.lerp(aim, follow);
    }
    camera.lookAt(cameraLook);
  });

  // Lo que tapa a quien se mira se desvanece (SV-15): de la cámara a donde mira, cada cuadro, después de moverla.
  useEffect(() => {
    occluderFade.on.value = 1;
    return () => {
      occluderFade.on.value = 0;
    };
  }, []);
  useFrame(() => {
    occluderFade.from.value.copy(camera.position);
    occluderFade.to.value.copy(cameraLook);
    occluderFade.near.value = world.rooms?.some((r) => insideRoom(r, cameraLook.x, cameraLook.z, -0.5)) ? INDOOR_CLEAR : 0;
    rigs.forEach((rig, i) => {
      coupleView.x[i] = rig.root.position.x;
      coupleView.z[i] = rig.root.position.z;
      coupleView.yaw[i] = rig.root.rotation.y;
      coupleView.height[i] = rig.height;
      coupleView.seat[i] = state.bodies[i].seat;
      // Las manos de verdad (después de la pose del cuadro): ahí va sentado el animalito que se carga.
      rig.handsMidpoint(coupleView.hands[i]);
    });
    // Quién queda a la izquierda en la pantalla (cambia al girar la cámara).
    const [a, b] = rigs;
    const near = a.root.position.distanceTo(b.root.position) < BUBBLE_APART;
    let sides: [number, number] = [0, 0];
    if (near) {
      const ax = screenA.copy(a.root.position).project(camera).x;
      const bx = screenB.copy(b.root.position).project(camera).x;
      sides = ax <= bx ? [-1, 1] : [1, -1];
    }
    if (sides[0] !== bubbleSidesRef.current[0] || sides[1] !== bubbleSidesRef.current[1]) {
      bubbleSidesRef.current = sides;
      setBubbleSides(sides);
    }
  });

  return (
    <>
      <PicnicBlanket net={net} groundAt={groundAt} />
      <PicnicFood net={net} />
      <Campfire net={net} />
      <pointLight ref={spot} color="#ffd9bd" intensity={0} distance={9} decay={1.4} />
      {([0, 1] as const).map((seat) => (
        <primitive key={seat} object={rigs[seat].root}>
          {(bubbles[seat].length > 0 || typing[seat]) && (
            <ChatBubbles stack={bubbles[seat]} typing={typing[seat]} height={rigs[seat].height + BUBBLE_HEIGHT} side={bubbleSides[seat]} />
          )}
        </primitive>
      ))}
    </>
  );
}

// Cada burbuja entra, se queda y se desvanece por su cuenta, sin depender de que React la quite a tiempo.
const BUBBLE_KEYFRAMES = `@keyframes mlp-bubble {
  0% { opacity: 0; transform: translateY(8px) scale(0.85); }
  5% { opacity: 1; transform: translateY(0) scale(1); }
  70% { opacity: 1; }
  100% { opacity: 0; transform: translateY(-4px); }
}`;

function ChatBubbles({ stack, typing, height, side }: { stack: Bubble[]; typing: boolean; height: number; side: number }) {
  // Centrada sobre la cabeza, o corrida hacia su lado (un poco pasada la cabeza) si el otro está cerca.
  const shift = side < 0 ? 'translateX(calc(-100% + 14px))' : side > 0 ? 'translateX(-14px)' : 'translateX(-50%)';
  return (
    <Html position={[0, height, 0]} zIndexRange={[2, 0]} style={{ pointerEvents: 'none' }}>
      <style>{BUBBLE_KEYFRAMES}</style>
      {/* El punto de anclaje es la base de la pila: crece hacia arriba desde la cabeza. */}
      <div style={{ ...bubbleStackStyle, transform: shift, alignItems: side < 0 ? 'flex-end' : side > 0 ? 'flex-start' : 'center' }}>
        {stack.map((bubble, index) => {
          const age = stack.length - 1 - index;
          return (
            <div key={bubble.id} style={{ transform: `scale(${1 - age * 0.08})`, opacity: 1 - age * 0.17, transformOrigin: 'bottom center' }}>
              <div style={bubbleStyle}>{bubble.text}</div>
            </div>
          );
        })}
        {/* Mientras escribe, los tres puntitos debajo de lo último que dijo (sin desvanecerse). */}
        {typing && (
          <div style={{ ...bubbleStyle, animation: undefined, padding: '8px 12px' }}>
            <TypingDots color={COLORS.overlayText} size={5} />
          </div>
        )}
      </div>
    </Html>
  );
}

const bubbleStackStyle: CSSProperties = {
  position: 'absolute',
  bottom: 0,
  left: 0,
  transform: 'translateX(-50%)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
};

const bubbleStyle: CSSProperties = {
  animation: `mlp-bubble ${BUBBLE_MS}ms ease-out forwards`,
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

const shotPosition = new Vector3();
// Adentro de la casa, lo que queda a menos de esto (m) de la cámara no se dibuja.
const INDOOR_CLEAR = 3.2;
// Hasta dónde se acerca o se aleja la cámara de la cama (veces la distancia de la toma).
const ZOOM_MIN = 0.35;
const ZOOM_MAX = 1.6;
const togetherCam = new Vector3();
const togetherLook = new Vector3();
const shotLook = new Vector3();
const ease = (t: number) => t * t * (3 - 2 * t);

/**
 * Dónde va la cámara en el baile del claro. Empieza detrás y arriba, los rodea y se acerca muy despacio a lo largo
 * de los pasos, y termina de perfil, cerca y a la altura de las caras, justo cuando quedan de frente tomados de
 * las manos: desde ahí se ve el beso, sin cortes.
 */
function sceneShot(session: DanceSession, scene: { startsAt: number; kissAt: number | null }, now: number) {
  const config = session.dance.config;
  const t = Math.max(0, (now - scene.startsAt) / 1000);
  const p = ease(Math.min(t / (holdStartTime(config) + HOLD_SECONDS), 1));
  const angle = orbitEndAngle(session.end.heading) * p;
  const kiss = scene.kissAt === null ? 0 : ease(Math.min(Math.max((now - scene.kissAt + 1000) / 2500, 0), 1));
  const radius = 6.5 + (2.7 - 6.5) * p - 0.4 * kiss;
  const x = session.start.center.x + (session.end.center.x - session.start.center.x) * p;
  const z = session.start.center.z + (session.end.center.z - session.start.center.z) * p;
  shotPosition.set(x + Math.sin(angle) * radius, 2.0 + (1.5 - 2.0) * p, z + Math.cos(angle) * radius);
  shotLook.set(x, 2.0 + (1.4 - 2.0) * p, z);
  return { position: shotPosition, look: shotLook };
}

// Lleva lo que se dibuja hacia el cuerpo simulado (`follow` 1 = de una vez).
function showAt(shown: Display, body: BodyState, follow: number) {
  shown.x += (body.pos.x - shown.x) * follow;
  shown.z += (body.pos.z - shown.z) * follow;
  shown.yaw += shortestAngle(body.yaw - shown.yaw) * follow;
  return shown;
}

function placeRig(rig: CharacterRig, shown: Display, floors: readonly Floor[]) {
  rig.root.position.set(shown.x, floorHeightAt(floors, shown.x, shown.z), shown.z);
  rig.root.rotation.set(0, shown.yaw, 0, 'YXZ');
}

// The couple dances from where they stand, with him facing her. En red, la formación inicial la fija el servidor.
function beginDance(state: CoupleState, config: DanceConfig, serverStart?: Formation, style: DanceStyle = DEFAULT_STYLE): DanceSession {
  const [a, b] = state.bodies;
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const start = serverStart ?? {
    center: { x: (a.pos.x + b.pos.x) / 2, z: (a.pos.z + b.pos.z) / 2 },
    heading: Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : a.yaw,
  };
  return { dance: createDance(config), serverStartsAt: null, style, start, end: finalFormation(start, config, style), finishedNotified: false };
}

const palmToward = new Vector3();
const carryForward = new Vector3();
const carryLeft = new Vector3();
const carryAt = new Vector3();
// Los dos brazos delante del pecho, las manos a cada lado del animalito.
// Cargando un animalito, como acunándolo: las manos juntas delante del pecho (lo bastante arriba para que los brazos
// se doblen y los codos se abran a los costados), cerca del cuerpo, con las palmas
// hacia arriba e inclinadas una hacia la otra (como un nido), los dedos hacia adelante y un poco curvados. El animalito
// va sentado encima (Critters lo pone a CARRY_HANDS de la altura).
export const CARRY_HANDS = 0.52;
export const CARRY_AHEAD_HANDS = 0.25;
// Qué tan separadas van las manos (m, desde el medio) y cuánto se inclinan las palmas hacia adentro (0 = arriba).
const CARRY_APART = 0.085;
const CARRY_CUP = 0.45;
// Hacia dónde van los codos (en alturas del cuerpo: abajo, atrás, afuera): bien hacia los costados, no pegados.
const CARRY_ELBOWS = [-0.35, -0.05, 0.85];
function carryInArms(rig: CharacterRig) {
  rig.basis(carryForward, carryLeft);
  carryAt.copy(rig.root.position).addScaledVector(carryForward, CARRY_AHEAD_HANDS);
  carryAt.y += rig.height * CARRY_HANDS;
  for (const [side, sign] of [
    ['Left', 1],
    ['Right', -1],
  ] as const) {
    target.copy(carryAt).addScaledVector(carryLeft, CARRY_APART * sign);
    // La palma: arriba, y hacia el medio (la izquierda mira a la derecha y al revés).
    carryPalm.set(0, 1, 0).addScaledVector(carryLeft, -CARRY_CUP * sign).normalize();
    // Los dedos: adelante y un poco hacia el medio.
    carryFingers.copy(carryForward).addScaledVector(carryLeft, -0.35 * sign).normalize();
    rig.setArmGoal(side, target, 1, 'relaxed', carryPalm, { fingers: carryFingers, curl: 28, bend: CARRY_ELBOWS });
  }
}
const carryPalm = new Vector3();
const carryFingers = new Vector3();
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
      // Como se toman de la mano de verdad: cada palma mira hacia uno mismo (como cuelga la mano) y las manos se
      // cruzan apenas —la de él pasa un poco hacia el lado de ella y la de ella hacia el de él—, así las palmas quedan
      // juntas, con los dedos hacia abajo y el pulgar hacia adelante.
      target.copy(hold).addScaledVector(toward, -0.02);
      palmToward.copy(toward);
      rig.setArmGoal(body.handSide, target, 1, 'relaxed', palmToward, { fingersDown: true });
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

// +1 si `other` queda a la izquierda de `body` (según hacia dónde mira), −1 si a la derecha.
function sideToward(body: BodyState, other: BodyState) {
  const leftX = Math.cos(body.yaw);
  const leftZ = -Math.sin(body.yaw);
  return (other.pos.x - body.pos.x) * leftX + (other.pos.z - body.pos.z) * leftZ >= 0 ? 1 : -1;
}

export function publishSeatStatus(input: InputState, state: CoupleState, own: 0 | 1, seats: readonly BenchSpot[]) {
  const body = state.bodies[own];
  const other = state.bodies[own === 0 ? 1 : 0];
  const seated = body.seat !== null;
  const canSit = seated ? null : nearestFreeSpot(seats, body.pos, other.seat);
  const beside = seated && !seats[body.seat!]?.lie && other.seat === neighborSpot(body.seat!);
  if (!beside) input.cuddle = false;
  input.setSeatStatus({
    canSit,
    seated,
    beside,
    cuddling: body.cuddling,
    lie: (seated ? seats[body.seat!]?.lie : canSit !== null ? seats[canSit]?.lie : false) === true,
  });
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
