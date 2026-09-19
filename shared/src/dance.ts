import type { Vec2 } from './simulation.ts';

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
  stepIndex: number;
  progress: number;
  finished: boolean;
};

export type Formation = { center: Vec2; heading: number };

// Cuánto giran y cuánto se cruzan en cada compás. Ocho compases completan una vuelta entera.
const TURN_PER_BAR = Math.PI / 4;
const SIDE_STEP = 0.46;
export const DANCE_GAP = 0.34;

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

/**
 * @param arrivalGrace segundos extra antes de cerrar un compás. En el servidor cubre lo que tarda en llegar
 *   un toque por la red: el toque se juzga por su tiempo de canción, no por cuándo llegó.
 */
export function expirePulses(state: DanceState, songTime: number, arrivalGrace = 0) {
  const c = state.config;
  const last = totalPulses(c);
  while (state.nextToExpire < last && pulseTime(c, state.nextToExpire) + c.hitWindow + arrivalGrace < songTime) {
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
  // El grueso del paso ocurre en los tiempos uno y dos; el tres solo cierra.
  const eased = 1 - (1 - barU) ** 2;
  return {
    pulse,
    barU: songTime < c.firstDownbeat ? 0 : barU,
    stepping,
    stepIndex: stepsBefore,
    progress: stepsBefore + (stepping ? eased : 0),
    finished: songTime >= c.durationSeconds,
  };
}

/**
 * Vals de lado a lado: cada compás cruza a la pareja de un costado al otro y la hace girar un poco.
 * Como el costado se alterna, bailan alrededor de un mismo punto en vez de recorrer la pista: nunca
 * se alejan más de medio paso del centro del claro.
 */
export function formationAt(start: Formation, progress: number): Formation {
  const heading = start.heading - progress * TURN_PER_BAR;
  const step = Math.floor(progress);
  const from = step % 2 === 0 ? -1 : 1;
  const side = from * (1 - 2 * (progress - step)) * (SIDE_STEP / 2);
  return {
    center: {
      x: start.center.x + Math.cos(heading) * side,
      z: start.center.z - Math.sin(heading) * side,
    },
    heading,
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
