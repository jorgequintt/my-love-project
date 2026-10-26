import type { Vec2 } from './simulation.ts';

export type Player = 0 | 1;

export type DanceConfig = {
  // Pasos solos, sin tocar nada: los dos se mecen abrazados mientras miran y leen (la canción del claro).
  automatic?: boolean;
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

/**
 * «Fable» (Øneheart, reidenshi & Antent): 86,45 pulsos por minuto en 4/4, con la grilla desde el segundo 0
 * (medido sobre el audio). Un paso por compás (2,78 s). Los pasos terminan cuando se acaba el piano (2:05) y
 * empieza el final de la canción: eso lo escuchan quietos, tomados de las manos, y ahí viene el beso. Dura 2:29.
 */
export const FABLE: DanceConfig = {
  automatic: true,
  bpm: 86.45,
  beatsPerBar: 4,
  beatsPerPress: 4,
  firstDownbeat: 2.766,
  countInPulses: 1,
  durationSeconds: 125,
  hitWindow: 0.22,
};
export const FABLE_SECONDS = 149;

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
// Al terminar los pasos se sueltan del vals y quedan de frente, tomados de las dos manos: un poco más separados
// (lo justo que la simulación deja entre los dos, así al volver a caminar nadie empuja a nadie). Para el beso se acercan.
export const HOLD_GAP = 0.44;
// La distancia del beso la ajusta Jorge en el editor de poses (client/src/couple/dancePose.json).
// Cuánto tardan en pasar del vals a quedarse así, tomados de las manos, y cuánto se quedan así antes de que
// aparezca el botón del beso.
export const HOLD_SECONDS = 4;
const HOLD_BEFORE_KISS = 2;
const HOLD_EARLY = 2;

export const pulseDuration = (c: DanceConfig) => (60 / c.bpm) * c.beatsPerPress;
export const pulseTime = (c: DanceConfig, n: number) => c.firstDownbeat + n * pulseDuration(c);
export const totalPulses = (c: DanceConfig) => Math.floor((c.durationSeconds - c.firstDownbeat) / pulseDuration(c));
// Cuándo termina el último paso.
export const stepsEndTime = (c: DanceConfig) => pulseTime(c, totalPulses(c));
// Desde cuándo (segundo de la canción) se puede pedir el beso.
export const kissReadyTime = (c: DanceConfig) => holdStartTime(c) + HOLD_SECONDS + HOLD_BEFORE_KISS;
// Cuándo empiezan a soltarse del vals para tomarse de las manos: un poco antes de que termine el último paso,
// que se funde con eso.
export const holdStartTime = (c: DanceConfig) => stepsEndTime(c) - HOLD_EARLY;
// Dónde quedan cuando terminan los pasos.
export const finalFormation = (start: Formation, c: DanceConfig, style: DanceStyle = DEFAULT_STYLE) =>
  figureAt(style, start, { progress: Math.max(0, totalPulses(c) - c.countInPulses), stepIndex: Math.max(0, totalPulses(c) - c.countInPulses), barU: 0, stepping: false }).formation;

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
  const last = totalPulses(c);
  const stepsBefore = c.automatic
    ? Math.max(0, Math.min(pulse, last) - c.countInPulses)
    : state.successes.filter((n) => n < pulse).length;
  const stepping = c.automatic ? pulse >= c.countInPulses && pulse < last : state.pulses.get(pulse)?.success === true;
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

export function partnerPoses(f: Formation, gap = DANCE_GAP): [{ pos: Vec2; yaw: number }, { pos: Vec2; yaw: number }] {
  const fx = Math.sin(f.heading) * (gap / 2);
  const fz = Math.cos(f.heading) * (gap / 2);
  return [
    { pos: { x: f.center.x - fx, z: f.center.z - fz }, yaw: f.heading },
    { pos: { x: f.center.x + fx, z: f.center.z + fz }, yaw: f.heading + Math.PI },
  ];
}

/**
 * Variantes del vals del claro, para que Jorge elija una (se comparan en ?modelos=baile). Todas son el mismo vals,
 * un paso por compás de «Fable» (4/4), con la misma toma; cambian cuánto giran, cómo se desplazan, cuánto suben y
 * bajan, y cuánto se inclinan. Las que tienen giros: en ciertos compases ella da una vuelta lenta bajo el brazo de él.
 */
export type DanceStyle = 'actual' | 'suave' | 'girando' | 'mecido';
type Variant = {
  name: string;
  // 'side': de un costado al otro (el de siempre). 'circle': la pareja recorre una ronda pequeña, girando sin parar.
  path: 'side' | 'circle';
  turnPerBar: number;
  // Cuánto se cruzan de un costado al otro (side) o el radio de la ronda (circle), en metros.
  step: number;
  // Subida y bajada de todo el cuerpo (m), y cuántas veces por compás.
  rise: number;
  // Inclinación del torso hacia donde van (grados), y cuántas veces por compás se mecen.
  sway: number;
  swaysPerBar: 1 | 2;
  // Ella echa el torso un poco hacia atrás, como en el vals de salón (grados).
  arch: number;
  gap: number;
  // En qué pasos (contando desde 0) empieza cada giro de ella; cada uno dura dos compases.
  spinAt: number[];
};
export const DANCE_VARIANTS: Record<DanceStyle, Variant> = {
  actual: { name: 'El de ahora', path: 'side', turnPerBar: Math.PI / 4, step: 0.46, rise: 0, sway: 0, swaysPerBar: 1, arch: 0, gap: 0.34, spinAt: [] },
  // La elegida, sin giros.
  suave: { name: 'Suave', path: 'side', turnPerBar: Math.PI / 8, step: 0.3, rise: 0.025, sway: 3, swaysPerBar: 1, arch: 2, gap: 0.34, spinAt: [] },
  girando: { name: 'Girando en ronda, con giros', path: 'circle', turnPerBar: Math.PI / 3, step: 0.22, rise: 0.035, sway: 4, swaysPerBar: 1, arch: 6, gap: 0.34, spinAt: [14, 29] },
  mecido: { name: 'Mecido y cerca, con giros', path: 'side', turnPerBar: Math.PI / 12, step: 0.12, rise: 0.015, sway: 4, swaysPerBar: 2, arch: 0, gap: 0.3, spinAt: [14, 29] },
};
export const DANCE_STYLES = (Object.keys(DANCE_VARIANTS) as DanceStyle[]).map((id) => ({ id, name: DANCE_VARIANTS[id].name }));
export const DEFAULT_STYLE: DanceStyle = 'suave';
export const isDanceStyle = (value: unknown): value is DanceStyle => typeof value === 'string' && value in DANCE_VARIANTS;

/**
 * Un momento del baile: dónde están, a qué distancia, cuánto lleva ella girada (`spin`, radianes extra), cuánto del
 * giro bajo el brazo va (`turn`, 0–1, para los brazos) y lo que el cuerpo agrega a la animación: cuánto sube en puntas
 * de pie (`lift`, m),
 * cuánto se inclina hacia la izquierda de él (`tilt`, radianes) y cuánto se arquea ella (`arch`, radianes).
 */
export type Figure = { formation: Formation; gap: number; spin: number; turn: number; lift: number; tilt: number; arch: number };
type FigurePhase = Pick<DancePhase, 'progress' | 'stepIndex' | 'barU' | 'stepping'>;

const SPIN_GAP = 0.55;
const SPIN_BARS = 2;
const DEG_TO_RAD = Math.PI / 180;
const smooth = (t: number) => t * t * (3 - 2 * t);

export function figureAt(style: DanceStyle, start: Formation, phase: FigurePhase): Figure {
  const v = DANCE_VARIANTS[style] ?? DANCE_VARIANTS[DEFAULT_STYLE];
  const heading = start.heading - phase.progress * v.turnPerBar;
  let formation: Formation;
  if (v.path === 'circle') {
    // La ronda avanza con los pasos (cada compás, un octavo de vuelta).
    const angle = phase.progress * (Math.PI / 4);
    formation = { center: { x: start.center.x + Math.sin(angle) * v.step, z: start.center.z + (Math.cos(angle) - 1) * v.step }, heading };
  } else {
    const step = Math.floor(phase.progress);
    const from = step % 2 === 0 ? -1 : 1;
    const side = from * (1 - 2 * (phase.progress - step)) * (v.step / 2);
    formation = { center: { x: start.center.x + Math.cos(heading) * side, z: start.center.z - Math.sin(heading) * side }, heading };
  }
  // Mientras dan los pasos: en el uno apoyan los pies enteros y hacia la mitad del compás suben en puntas de pie (subir,
  // no bajar: bajando, los pies se hundían en el piso); se inclinan hacia donde van.
  const moving = phase.stepping ? 1 : 0;
  const u = phase.barU * v.swaysPerBar;
  const alternate = phase.stepIndex % 2 === 0 ? 1 : -1;
  const lift = moving * v.rise * (1 - Math.cos(2 * Math.PI * u)) * 0.5;
  const tilt = moving * alternate * v.sway * DEG_TO_RAD * Math.sin(Math.PI * u);
  const arch = moving * v.arch * DEG_TO_RAD;

  let spin = 0;
  let turn = 0;
  let gap = v.gap;
  // El giro dura dos compases desde su paso.
  const spinStart = phase.stepping ? v.spinAt.find((at) => phase.stepIndex >= at && phase.stepIndex < at + SPIN_BARS) : undefined;
  if (spinStart !== undefined) {
    const t = (phase.stepIndex - spinStart + phase.barU) / SPIN_BARS;
    turn = smooth(Math.min(1, t * 5)) * smooth(Math.min(1, (1 - t) * 5));
    spin = Math.PI * 2 * smooth(Math.min(1, Math.max(0, (t - 0.12) / 0.76)));
    gap = v.gap + (SPIN_GAP - v.gap) * turn;
  }
  return { formation, gap, spin, turn, lift, tilt: tilt * (1 - turn), arch: arch * (1 - turn) };
}
