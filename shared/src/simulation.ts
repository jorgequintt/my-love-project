import { movementScale } from './locomotion.ts';
export { RUN_THRESHOLD, RUN_FACTOR } from './locomotion.ts';
import { neighborSpot, SIT_REACH, standingSpot, type BenchSpot } from './benches.ts';
import type { Room } from './world/cottage.ts';
import { carried, stepTogether, type Together } from './together.ts';

export type Side = 'Left' | 'Right';
export type Vec2 = { x: number; z: number };

export type BodyParams = {
  maxSpeed: number;
  shoulderOffset: number;
  reach: number;
};

export type BodyInput = {
  move: Vec2;
  offerHand: boolean;
  // El lugar de banco donde quiere estar sentado (ver benches.ts), o null para estar de pie.
  seat?: number | null;
  // Sentados juntos: ella se recuesta en el hombro de él y él la abraza.
  cuddle?: boolean;
  // Saltar o girar (SV-35): cuenta que sube con cada toque; el par es saltar y el impar girar. Al cambiar, el otro
  // teléfono también lo hace.
  emote?: number;
};

export type BodyState = {
  pos: Vec2;
  vel: Vec2;
  yaw: number;
  speed: number;
  offering: boolean;
  handSide: Side;
  seat: number | null;
  cuddling: boolean;
};

export type CoupleState = {
  bodies: [BodyState, BodyState];
  holding: boolean;
  // Una interacción de los dos en curso (besarse, abrazarse… ver together.ts), o null.
  together?: Together | null;
  // Cuánto más rápido va cada uno (con el conejito dorado en brazos, ver critters.ts); sin nada, 1.
  boost?: [number, number];
};

export const LEADER = 0;
export const FOLLOWER = 1;

const ACCELERATION = 8;
// Correr: desde qué inclinación del joystick (0–1) y cuánto más rápido que caminar.
const TURN_RATE = 7;
const SPEED_SMOOTHING = 10;
const BODY_RADIUS = 0.22;
// Share of an over-stretched hold absorbed by the follower; the leader feels the rest as drag.
const FOLLOWER_PULL_SHARE = 0.85;
// Below full extension so arms still hang at an angle when the hold is fully stretched.
const HOLD_REACH_FACTOR = 0.75;
// Caminar de la mano como pareja: mientras él camina, ella tiende a ponerse a su lado, a esta distancia
// entre centros (hombro con hombro, con las manos juntas colgando entre los dos).
const SIDE_BY_SIDE_DISTANCE = 0.55;
// Qué tan rápido llega a su lado, a la velocidad máxima de él. Con él más lento, lo acompaña con más calma;
// con él quieto, no hay tirón y ella se mueve libre dentro del alcance de la mano.
const SIDE_BY_SIDE_RATE = 8;

// Cada uno ofrece siempre la misma mano: Él la derecha, Ella la izquierda. No depende de dónde
// esté parado el otro ni cambia mientras juegan — es quién es cada uno, no una postura del momento.
export function createCouple(leaderPos: Vec2, followerPos: Vec2, yaw: number): CoupleState {
  const body = (pos: Vec2, handSide: Side): BodyState => ({
    pos: { ...pos },
    vel: { x: 0, z: 0 },
    yaw,
    speed: 0,
    offering: false,
    handSide,
    seat: null,
    cuddling: false,
  });
  return { bodies: [body(leaderPos, 'Right'), body(followerPos, 'Left')], holding: false };
}

export function maxHoldDistance(params: readonly [BodyParams, BodyParams]) {
  return (params[0].reach + params[1].reach) * HOLD_REACH_FACTOR;
}

// Character faces (sin yaw, cos yaw); its left points to (cos yaw, -sin yaw).
export function shoulderPosition(body: BodyState, params: BodyParams, side: Side): Vec2 {
  const offset = side === 'Left' ? params.shoulderOffset : -params.shoulderOffset;
  return {
    x: body.pos.x + Math.cos(body.yaw) * offset,
    z: body.pos.z - Math.sin(body.yaw) * offset,
  };
}

export function holdDistance(state: CoupleState, params: readonly [BodyParams, BodyParams]) {
  const [a, b] = state.bodies;
  const sa = shoulderPosition(a, params[0], a.handSide);
  const sb = shoulderPosition(b, params[1], b.handSide);
  return Math.hypot(sa.x - sb.x, sa.z - sb.z);
}

// `angle` sigue la convención de rotation.y de three.js para la caja.
export type Obstacle =
  | { kind: 'circle'; x: number; z: number; radius: number }
  | { kind: 'box'; x: number; z: number; halfWidth: number; halfDepth: number; angle: number };

export type World = {
  obstacles: readonly Obstacle[];
  boundsRadius: number | null;
  seats?: readonly BenchSpot[];
  // Los cuartos donde se entra (la casita): ahí la cámara se acerca y no sale de las paredes (SC-29a).
  rooms?: readonly Room[];
  // Más lugares por donde se camina, además del círculo de `boundsRadius` (el mapa grande, JU-50: las faldas y la
  // montaña). Se camina por la unión de todos.
  extraBounds?: readonly { x: number; z: number; r: number }[];
};

/** Si un punto queda adentro de lo caminable, con `margin` m de borde. */
export function insideBounds(world: World, x: number, z: number, margin = 0) {
  if (world.boundsRadius === null) return true;
  if (Math.hypot(x, z) <= world.boundsRadius - margin) return true;
  return (world.extraBounds ?? []).some((c) => Math.hypot(x - c.x, z - c.z) <= c.r - margin);
}

/** Lleva un punto de afuera al borde más cercano de lo caminable (con `margin` m de borde). */
export function clampToBounds(world: World, pos: Vec2, margin = 0): Vec2 {
  if (insideBounds(world, pos.x, pos.z, margin)) return pos;
  const circles = [{ x: 0, z: 0, r: world.boundsRadius! }, ...(world.extraBounds ?? [])];
  let best = pos;
  let bestDistance = Infinity;
  for (const c of circles) {
    const dx = pos.x - c.x;
    const dz = pos.z - c.z;
    const d = Math.hypot(dx, dz) || 1;
    const r = Math.max(0, c.r - margin);
    if (d - r < bestDistance) {
      bestDistance = d - r;
      best = { x: c.x + (dx / d) * r, z: c.z + (dz / d) * r };
    }
  }
  return best;
}

export const OPEN_WORLD: World = { obstacles: [], boundsRadius: null };

// Los obstáculos cerca de un punto (SC-101: el bosque grande tiene miles). Una cuadrícula de GRID m por mundo, armada la
// primera vez que se pregunta; cada obstáculo queda en todas las celdas que toca (más un margen para el que pregunta).
const GRID = 8;
const GRID_MARGIN = 1.5;
const grids = new WeakMap<World, Map<string, Obstacle[]>>();
function gridOf(world: World) {
  let grid = grids.get(world);
  if (grid) return grid;
  grid = new Map();
  for (const obstacle of world.obstacles) {
    const reach = (obstacle.kind === 'circle' ? obstacle.radius : Math.hypot(obstacle.halfWidth, obstacle.halfDepth)) + GRID_MARGIN;
    for (let cx = Math.floor((obstacle.x - reach) / GRID); cx <= Math.floor((obstacle.x + reach) / GRID); cx++) {
      for (let cz = Math.floor((obstacle.z - reach) / GRID); cz <= Math.floor((obstacle.z + reach) / GRID); cz++) {
        const key = `${cx},${cz}`;
        let cell = grid.get(key);
        if (!cell) grid.set(key, (cell = []));
        cell.push(obstacle);
      }
    }
  }
  grids.set(world, grid);
  return grid;
}
const NONE: Obstacle[] = [];
/** Los obstáculos que pueden tocar a algo de hasta 1,5 m de radio en (x, z). */
export function obstaclesNear(world: World, x: number, z: number): readonly Obstacle[] {
  if (world.obstacles.length < 64) return world.obstacles;
  return gridOf(world).get(`${Math.floor(x / GRID)},${Math.floor(z / GRID)}`) ?? NONE;
}

/**
 * Sentarse y levantarse según lo que pida cada uno. Un lugar ocupado o lejano no se toma; al levantarse se sale
 * por delante del banco. Mientras está sentado, el cuerpo queda clavado en su lugar mirando al frente del banco.
 */
function updateSeats(bodies: [BodyState, BodyState], inputs: readonly [BodyInput, BodyInput], seats: readonly BenchSpot[]) {
  bodies.forEach((body, i) => {
    const other = bodies[1 - i];
    const wanted = inputs[i].seat ?? null;
    if (body.seat !== null && wanted !== body.seat) {
      const spot = seats[body.seat];
      if (spot) body.pos = standingSpot(spot);
      body.seat = null;
    }
    const spot = wanted === null ? undefined : seats[wanted];
    if (body.seat === null && spot && other.seat !== wanted && Math.hypot(spot.x - body.pos.x, spot.z - body.pos.z) <= SIT_REACH) {
      body.seat = wanted;
    }
  });
  bodies.forEach((body, i) => {
    const other = bodies[1 - i];
    body.cuddling = inputs[i].cuddle === true && body.seat !== null && other.seat === neighborSpot(body.seat);
    pinSeated(body, seats);
  });
}

function pinSeated(body: BodyState, seats: readonly BenchSpot[] = []) {
  const spot = body.seat === null ? undefined : seats[body.seat];
  if (!spot) return;
  body.pos.x = spot.x;
  body.pos.z = spot.z;
  body.yaw = spot.yaw;
  body.vel.x = body.vel.z = 0;
}

export function stepCouple(
  state: CoupleState,
  params: readonly [BodyParams, BodyParams],
  inputs: readonly [BodyInput, BodyInput],
  dt: number,
  world: World = OPEN_WORLD,
  now = performance.now(),
) {
  // El primer cuadro de un Canvas recién montado puede llegar con dt = 0: la velocidad se calcula
  // dividiendo por dt, y un 0/0 dejaría NaN para siempre (y a los personajes en pose T).
  if (!(dt > 0)) return;
  const { bodies } = state;
  if (state.together) {
    state.holding = false;
    const el = bodies[0];
    const from = { ...el.pos };
    stepTogether(state.together, bodies, inputs, params[0].maxSpeed * (state.boost?.[0] ?? 1), dt, now);
    if (state.together.kind === 'cargar') {
      // Cargándola, él camina (sin atravesar nada) y ella va en sus brazos.
      resolveWorld(el, world);
      carried(el, bodies[1]);
      const vx = (el.pos.x - from.x) / dt;
      const vz = (el.pos.z - from.z) / dt;
      const speed = Math.hypot(vx, vz);
      el.speed += (speed - el.speed) * (1 - Math.exp(-SPEED_SMOOTHING * dt));
      if (speed > 0.08) el.yaw += shortestAngle(Math.atan2(vx, vz) - el.yaw) * (1 - Math.exp(-TURN_RATE * dt));
      bodies[1].yaw = el.yaw;
    }
    return;
  }
  const seats = world.seats ?? [];
  updateSeats(bodies, inputs, seats);
  const previous = bodies.map((b) => ({ ...b.pos }));
  const blend = 1 - Math.exp(-ACCELERATION * dt);

  bodies.forEach((body, i) => {
    const { move, offerHand } = inputs[i];
    body.offering = offerHand;
    if (body.seat !== null) return;
    const scale = movementScale(move, params[i].maxSpeed * (state.boost?.[i] ?? 1));
    body.vel.x += (move.x * scale - body.vel.x) * blend;
    body.vel.z += (move.z * scale - body.vel.z) * blend;
    body.pos.x += body.vel.x * dt;
    body.pos.z += body.vel.z * dt;
  });

  if (state.holding && bodies[0].seat === null && bodies[1].seat === null) walkSideBySide(state, params, dt);

  const [leader, follower] = bodies;
  const maxDistance = maxHoldDistance(params);
  if (state.holding) {
    if (!leader.offering || !follower.offering) state.holding = false;
  } else if (leader.offering && follower.offering && holdDistance(state, params) <= maxDistance) {
    state.holding = true;
  }

  for (let iteration = 0; iteration < 2; iteration++) {
    separateBodies(leader, follower);
    if (state.holding) enforceReach(state, params, maxDistance);
    bodies.forEach((body) => resolveWorld(body, world));
    bodies.forEach((body) => pinSeated(body, seats));
  }

  const speedBlend = 1 - Math.exp(-SPEED_SMOOTHING * dt);
  const turnBlend = 1 - Math.exp(-TURN_RATE * dt);
  bodies.forEach((body, i) => {
    const vx = (body.pos.x - previous[i].x) / dt;
    const vz = (body.pos.z - previous[i].z) / dt;
    const speed = body.seat === null ? Math.hypot(vx, vz) : 0;
    body.speed += (speed - body.speed) * speedBlend;
    if (speed > 0.08) {
      body.yaw += shortestAngle(Math.atan2(vx, vz) - body.yaw) * turnBlend;
    }
  });

  // Turning swings the shoulders, which can stretch the hold past its limit again.
  if (state.holding) enforceReach(state, params, maxDistance);
  // Los obstáculos tienen la última palabra: nadie atraviesa un seto, ni siquiera arrastrado.
  bodies.forEach((body) => resolveWorld(body, world));
  bodies.forEach((body) => pinSeated(body, seats));
}

function resolveWorld(body: BodyState, world: World) {
  // Sentado está dentro de la caja del banco a propósito.
  if (body.seat !== null) return;
  for (const obstacle of obstaclesNear(world, body.pos.x, body.pos.z)) {
    if (obstacle.kind === 'circle') {
      const dx = body.pos.x - obstacle.x;
      const dz = body.pos.z - obstacle.z;
      const distance = Math.hypot(dx, dz);
      const minimum = obstacle.radius + BODY_RADIUS;
      if (distance < minimum && distance > 1e-6) {
        body.pos.x = obstacle.x + (dx / distance) * minimum;
        body.pos.z = obstacle.z + (dz / distance) * minimum;
      }
      continue;
    }

    // Se trabaja en el espacio local de la caja: ahí es un rectángulo alineado a los ejes.
    const cos = Math.cos(obstacle.angle);
    const sin = Math.sin(obstacle.angle);
    const wx = body.pos.x - obstacle.x;
    const wz = body.pos.z - obstacle.z;
    const lx = wx * cos - wz * sin;
    const lz = wx * sin + wz * cos;
    const cx = Math.min(Math.max(lx, -obstacle.halfWidth), obstacle.halfWidth);
    const cz = Math.min(Math.max(lz, -obstacle.halfDepth), obstacle.halfDepth);
    let px = lx - cx;
    let pz = lz - cz;
    const distance = Math.hypot(px, pz);
    if (distance >= BODY_RADIUS) continue;

    if (distance > 1e-6) {
      const push = (BODY_RADIUS - distance) / distance;
      px *= push;
      pz *= push;
    } else {
      // El centro quedó dentro de la caja: sale por el lado más cercano.
      const outX = obstacle.halfWidth - Math.abs(lx) + BODY_RADIUS;
      const outZ = obstacle.halfDepth - Math.abs(lz) + BODY_RADIUS;
      px = outX < outZ ? Math.sign(lx || 1) * outX : 0;
      pz = outX < outZ ? 0 : Math.sign(lz || 1) * outZ;
    }
    body.pos.x += px * cos + pz * sin;
    body.pos.z += -px * sin + pz * cos;
  }

  if (world.boundsRadius !== null && !insideBounds(world, body.pos.x, body.pos.z)) {
    const inside = clampToBounds(world, body.pos);
    body.pos.x = inside.x;
    body.pos.z = inside.z;
  }
}

// Tomados de la mano, él lleva y ella va a su lado, en vez de quedar arrastrada detrás como en Ico.
// Solo se suma a lo que ella misma hace con su control: puede adelantarse, frenar o alejarse hasta donde llegue la mano.
function walkSideBySide(state: CoupleState, params: readonly [BodyParams, BodyParams], dt: number) {
  const [leader, follower] = state.bodies;
  const leading = Math.min(Math.hypot(leader.vel.x, leader.vel.z) / params[LEADER].maxSpeed, 1);
  if (leading < 0.02) return;
  // Del lado de la mano que la toma. Con la orientación de él, que gira suave, no con su dirección instantánea:
  // si él da media vuelta, ella lo rodea en vez de saltar al otro lado.
  const side = leader.handSide === 'Left' ? 1 : -1;
  const slotX = leader.pos.x + Math.cos(leader.yaw) * side * SIDE_BY_SIDE_DISTANCE;
  const slotZ = leader.pos.z - Math.sin(leader.yaw) * side * SIDE_BY_SIDE_DISTANCE;
  const pull = 1 - Math.exp(-SIDE_BY_SIDE_RATE * leading * dt);
  follower.pos.x += (slotX - follower.pos.x) * pull;
  follower.pos.z += (slotZ - follower.pos.z) * pull;
}

function separateBodies(a: BodyState, b: BodyState) {
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const distance = Math.hypot(dx, dz);
  const minimum = BODY_RADIUS * 2;
  if (distance >= minimum || distance < 1e-6) return;
  // Quien está sentado no se mueve: el otro se corre todo.
  const shareA = a.seat !== null ? 0 : b.seat !== null ? 1 : 0.5;
  const shareB = b.seat !== null ? 0 : a.seat !== null ? 1 : 0.5;
  const push = (minimum - distance) / distance;
  a.pos.x -= dx * push * shareA;
  a.pos.z -= dz * push * shareA;
  b.pos.x += dx * push * shareB;
  b.pos.z += dz * push * shareB;
}

function enforceReach(state: CoupleState, params: readonly [BodyParams, BodyParams], maxDistance: number) {
  const [leader, follower] = state.bodies;
  const sl = shoulderPosition(leader, params[LEADER], leader.handSide);
  const sf = shoulderPosition(follower, params[FOLLOWER], follower.handSide);
  const dx = sl.x - sf.x;
  const dz = sl.z - sf.z;
  const distance = Math.hypot(dx, dz);
  if (distance <= maxDistance) return;
  const excess = (distance - maxDistance) / distance;
  // Tomados de la mano, a quien está sentado no se lo levanta tirando: camina el otro.
  const followerShare = follower.seat !== null ? 0 : leader.seat !== null ? 1 : FOLLOWER_PULL_SHARE;
  const leaderShare = leader.seat !== null ? 0 : follower.seat !== null ? 1 : 1 - FOLLOWER_PULL_SHARE;
  follower.pos.x += dx * excess * followerShare;
  follower.pos.z += dz * excess * followerShare;
  leader.pos.x -= dx * excess * leaderShare;
  leader.pos.z -= dz * excess * leaderShare;
}

export function shortestAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
