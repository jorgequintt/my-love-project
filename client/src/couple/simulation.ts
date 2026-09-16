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
};

export type BodyState = {
  pos: Vec2;
  vel: Vec2;
  yaw: number;
  speed: number;
  offering: boolean;
  handSide: Side;
};

export type CoupleState = {
  bodies: [BodyState, BodyState];
  holding: boolean;
};

export const LEADER = 0;
export const FOLLOWER = 1;

const ACCELERATION = 8;
const TURN_RATE = 7;
const SPEED_SMOOTHING = 10;
const BODY_RADIUS = 0.22;
// Share of an over-stretched hold absorbed by the follower; the leader feels the rest as drag.
const FOLLOWER_PULL_SHARE = 0.85;
// Below full extension so arms still hang at an angle when the hold is fully stretched.
const HOLD_REACH_FACTOR = 0.75;
const SIDE_HYSTERESIS = 0.05;

export function createCouple(leaderPos: Vec2, followerPos: Vec2, yaw: number): CoupleState {
  const body = (pos: Vec2): BodyState => ({ pos: { ...pos }, vel: { x: 0, z: 0 }, yaw, speed: 0, offering: false, handSide: 'Left' });
  const state: CoupleState = { bodies: [body(leaderPos), body(followerPos)], holding: false };
  chooseHandSides(state, 0);
  return state;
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

export function stepCouple(
  state: CoupleState,
  params: readonly [BodyParams, BodyParams],
  inputs: readonly [BodyInput, BodyInput],
  dt: number,
) {
  const { bodies } = state;
  const previous = bodies.map((b) => ({ ...b.pos }));
  const blend = 1 - Math.exp(-ACCELERATION * dt);

  bodies.forEach((body, i) => {
    const { move, offerHand } = inputs[i];
    const length = Math.hypot(move.x, move.z);
    const scale = (length > 1 ? 1 / length : 1) * params[i].maxSpeed;
    body.vel.x += (move.x * scale - body.vel.x) * blend;
    body.vel.z += (move.z * scale - body.vel.z) * blend;
    body.pos.x += body.vel.x * dt;
    body.pos.z += body.vel.z * dt;
    body.offering = offerHand;
  });

  if (!state.holding) chooseHandSides(state, SIDE_HYSTERESIS);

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
  }

  const speedBlend = 1 - Math.exp(-SPEED_SMOOTHING * dt);
  const turnBlend = 1 - Math.exp(-TURN_RATE * dt);
  bodies.forEach((body, i) => {
    const vx = (body.pos.x - previous[i].x) / dt;
    const vz = (body.pos.z - previous[i].z) / dt;
    const speed = Math.hypot(vx, vz);
    body.speed += (speed - body.speed) * speedBlend;
    if (speed > 0.08) {
      body.yaw += shortestAngle(Math.atan2(vx, vz) - body.yaw) * turnBlend;
    }
  });

  // Turning swings the shoulders, which can stretch the hold past its limit again.
  if (state.holding) enforceReach(state, params, maxDistance);
}

function chooseHandSides(state: CoupleState, hysteresis: number) {
  state.bodies.forEach((body, i) => {
    const other = state.bodies[1 - i];
    const dx = other.pos.x - body.pos.x;
    const dz = other.pos.z - body.pos.z;
    const lateral = dx * Math.cos(body.yaw) - dz * Math.sin(body.yaw);
    if (Math.abs(lateral) > hysteresis) body.handSide = lateral > 0 ? 'Left' : 'Right';
  });
}

function separateBodies(a: BodyState, b: BodyState) {
  const dx = b.pos.x - a.pos.x;
  const dz = b.pos.z - a.pos.z;
  const distance = Math.hypot(dx, dz);
  const minimum = BODY_RADIUS * 2;
  if (distance >= minimum || distance < 1e-6) return;
  const push = (minimum - distance) / 2 / distance;
  a.pos.x -= dx * push;
  a.pos.z -= dz * push;
  b.pos.x += dx * push;
  b.pos.z += dz * push;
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
  follower.pos.x += dx * excess * FOLLOWER_PULL_SHARE;
  follower.pos.z += dz * excess * FOLLOWER_PULL_SHARE;
  leader.pos.x -= dx * excess * (1 - FOLLOWER_PULL_SHARE);
  leader.pos.z -= dz * excess * (1 - FOLLOWER_PULL_SHARE);
}

export function shortestAngle(angle: number) {
  return Math.atan2(Math.sin(angle), Math.cos(angle));
}
