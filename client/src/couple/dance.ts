import type { Vec2 } from './simulation';

export type Player = 0 | 1;

export type DanceConfig = {
  bpm: number;
  beatsPerBar: number;
  beatsPerPress: number;
  firstDownbeat: number;
  countInPulses: number;
  durationSeconds: number;
  hitWindow: number;
};

// Stand-in until the real song is in: set these from Fable's actual tempo and first downbeat.
export const PLACEHOLDER_SONG: DanceConfig = {
  bpm: 84,
  beatsPerBar: 3,
  beatsPerPress: 3,
  firstDownbeat: 0.5,
  countInPulses: 1,
  durationSeconds: 60,
  hitWindow: 0.22,
};

type Pulse = { offsets: [number | null, number | null]; resolved: boolean; success: boolean };

export type PressFeedback = { pulse: number; offset: number; hit: boolean };

export type DanceState = {
  config: DanceConfig;
  pulses: Map<number, Pulse>;
  successes: number[];
  nextToExpire: number;
};

export type DancePhase = {
  pulse: number;
  barU: number;
  stepping: boolean;
  progress: number;
  finished: boolean;
};

export type Formation = { center: Vec2; heading: number };

const TURN_PER_BAR = Math.PI / 2;
const TRAVEL_PER_BAR = 0.35;
const TRAVEL_RADIUS = 2.4;
export const DANCE_GAP = 0.36;

export const pulseDuration = (c: DanceConfig) => (60 / c.bpm) * c.beatsPerPress;
export const pulseTime = (c: DanceConfig, n: number) => c.firstDownbeat + n * pulseDuration(c);
export const totalPulses = (c: DanceConfig) => Math.floor((c.durationSeconds - c.firstDownbeat) / pulseDuration(c));

export function createDance(config: DanceConfig): DanceState {
  return { config, pulses: new Map(), successes: [], nextToExpire: config.countInPulses };
}

export function registerPress(state: DanceState, player: Player, songTime: number): PressFeedback | null {
  const c = state.config;
  const n = Math.round((songTime - c.firstDownbeat) / pulseDuration(c));
  if (n < c.countInPulses || n >= totalPulses(c)) return null;

  const offset = songTime - pulseTime(c, n);
  if (Math.abs(offset) > c.hitWindow) return { pulse: n, offset, hit: false };

  let pulse = state.pulses.get(n);
  if (!pulse) {
    pulse = { offsets: [null, null], resolved: false, success: false };
    state.pulses.set(n, pulse);
  }
  if (pulse.resolved || pulse.offsets[player] !== null) return null;

  pulse.offsets[player] = offset;
  if (pulse.offsets[0] !== null && pulse.offsets[1] !== null) {
    pulse.resolved = true;
    pulse.success = true;
    state.successes.push(n);
  }
  return { pulse: n, offset, hit: true };
}

export function autoPress(state: DanceState, player: Player, songTime: number) {
  const c = state.config;
  const n = Math.floor((songTime - c.firstDownbeat) / pulseDuration(c));
  if (n < c.countInPulses || songTime - pulseTime(c, n) > c.hitWindow) return null;
  return registerPress(state, player, pulseTime(c, n));
}

export function expirePulses(state: DanceState, songTime: number) {
  const c = state.config;
  const last = totalPulses(c);
  while (state.nextToExpire < last && pulseTime(c, state.nextToExpire) + c.hitWindow < songTime) {
    const pulse = state.pulses.get(state.nextToExpire);
    if (pulse) pulse.resolved = true;
    state.nextToExpire++;
  }
}

export function dancePhase(state: DanceState, songTime: number): DancePhase {
  const c = state.config;
  const beats = (songTime - c.firstDownbeat) / pulseDuration(c);
  const pulse = Math.floor(beats);
  const barU = beats - pulse;
  const stepsBefore = state.successes.filter((n) => n < pulse).length;
  const stepping = state.pulses.get(pulse)?.success === true;
  // Most of a waltz step's travel happens on beats one and two; three is the close.
  const eased = 1 - (1 - barU) ** 2;
  return {
    pulse,
    barU: songTime < c.firstDownbeat ? 0 : barU,
    stepping,
    progress: stepsBefore + (stepping ? eased : 0),
    finished: songTime >= c.durationSeconds,
  };
}

// The couple turns a quarter per bar while their center drifts around a large circle, like a waltz line of dance.
export function formationAt(start: Formation, steps: number, c: DanceConfig): Formation {
  const bars = (steps * c.beatsPerPress) / c.beatsPerBar;
  const leftX = Math.cos(start.heading);
  const leftZ = -Math.sin(start.heading);
  const pivotX = start.center.x + leftX * TRAVEL_RADIUS;
  const pivotZ = start.center.z + leftZ * TRAVEL_RADIUS;
  const angle = -(bars * TRAVEL_PER_BAR) / TRAVEL_RADIUS;
  const dx = start.center.x - pivotX;
  const dz = start.center.z - pivotZ;
  return {
    center: {
      x: pivotX + dx * Math.cos(angle) + dz * Math.sin(angle),
      z: pivotZ - dx * Math.sin(angle) + dz * Math.cos(angle),
    },
    heading: start.heading - bars * TURN_PER_BAR,
  };
}

export function partnerPoses(f: Formation): [{ pos: Vec2; yaw: number }, { pos: Vec2; yaw: number }] {
  const fx = Math.sin(f.heading) * (DANCE_GAP / 2);
  const fz = Math.cos(f.heading) * (DANCE_GAP / 2);
  return [
    { pos: { x: f.center.x - fx, z: f.center.z - fz }, yaw: f.heading },
    { pos: { x: f.center.x + fx, z: f.center.z + fz }, yaw: f.heading + Math.PI },
  ];
}
