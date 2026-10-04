import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Al nenúfar! (Hexagon Heat): siete nenúfares hexagonales en un estanque (filas de 2, 3 y 2), cada uno con
// una flor distinta. La rana levanta una bandera con una flor: hay que pararse en ese nenúfar antes de que
// los demás se hundan; quien queda sobre uno que se hunde (o se cae por el borde) va al agua. Se pueden
// empujar y aplastarse saltándose encima. Cada vez hay menos tiempo. Gana quien cae último.
//
// Red (tipo D): cada teléfono manda sobre su propio chibi y decide sus caídas. El otro se ve como un
// fantasma que llega por red (un poco en el pasado). El contacto lo decide quien lo recibe: si en tu pantalla
// el otro te pisa o se te viene encima, te aplasta o te empuja. Nada te pasa que no hayas visto venir.

export const FLOWERS = ['mariposa', 'girasol', 'rosa', 'loto', 'violeta', 'nomeolvides', 'calendula'] as const;
export type Flower = (typeof FLOWERS)[number];

// Para calibrar el juego, todo acá. Tiempos en segundos, distancias en metros.
export const POND = {
  rounds: 24,
  firstAt: 0.4,
  // El redoble antes de la bandera; desde la bandera hasta que se hunden (cada ronda un poco menos).
  drum: 0.85,
  window: [2.6, 1.0] as const,
  shrink: 0.13,
  // Cuánto tiemblan antes de hundirse, cuánto quedan abajo y el respiro antes de la ronda siguiente.
  wobble: 0.7,
  sunk: 1.3,
  rest: 0.4,
  // Desde esta ronda, las flores de los que se hundieron cambian de lugar bajo el agua.
  shuffleFrom: 3,
  // El nenúfar (radio hasta la punta del hexágono) y la ranura entre dos.
  radius: 0.85,
  gap: 0.08,
  // El cuerpo.
  speed: 2.1,
  accel: 16,
  airControl: 0.45,
  jump: 5.2,
  gravity: 18,
  bodyRadius: 0.26,
  height: 0.95,
  // Aplastado: cuánto dura, qué tan lento anda, cuánto rebota el que pisa y cuánto dura la inmunidad después.
  squash: 1.4,
  squashSpeed: 0.4,
  bounce: 4.4,
  immune: 0.6,
  // El empujón: base, cuánto pesa la velocidad del otro, tope, cuánto se frena solo y cuánto más si se
  // hace fuerza en contra con el joystick (plantarse); y cada cuánto puede volver a empujar.
  pushBase: 0.6,
  push: 0.9,
  pushMax: 2.6,
  pushDecay: 4.5,
  brace: 5,
  pushCooldown: 0.45,
} as const;

// Centros de los nenúfares: arriba 2, en el medio 3, abajo 2. Hexágonos con punta arriba (hacia -z).
const CELL = POND.radius + POND.gap / 2;
const WIDTH = Math.sqrt(3) * CELL;
export const PADS: readonly { x: number; z: number }[] = [
  { x: -WIDTH / 2, z: -1.5 * CELL },
  { x: WIDTH / 2, z: -1.5 * CELL },
  { x: -WIDTH, z: 0 },
  { x: 0, z: 0 },
  { x: WIDTH, z: 0 },
  { x: -WIDTH / 2, z: 1.5 * CELL },
  { x: WIDTH / 2, z: 1.5 * CELL },
];
// Donde empieza cada uno: Él a la izquierda, Ella a la derecha.
export const SPAWN: readonly [number, number] = [2, 4];

export type PondRound = {
  index: number;
  startAt: number;
  // La bandera sube; los que no son la flor pedida se hunden en `sinkAt` y vuelven a estar firmes en `riseAt`.
  callAt: number;
  sinkAt: number;
  riseAt: number;
  end: number;
  safe: Flower;
  // Qué flor tiene cada nenúfar en esta ronda (por índice de PADS).
  layout: Flower[];
};

export function pondRounds(seed: string): PondRound[] {
  const random = createRandom(`pond:${seed}`);
  const shuffle = <T>(list: T[]) => {
    for (let i = list.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [list[i], list[j]] = [list[j], list[i]];
    }
    return list;
  };
  let layout = shuffle([...FLOWERS]);
  const rounds: PondRound[] = [];
  let t: number = POND.firstAt;
  let previous: Flower | null = null;
  for (let index = 0; index < POND.rounds; index++) {
    // Nunca la misma flor dos veces seguidas: siempre hay que moverse.
    const options = FLOWERS.filter((f) => f !== previous);
    const safe = options[Math.floor(random() * options.length)];
    const window = Math.max(POND.window[1], POND.window[0] - POND.shrink * index);
    const callAt = t + POND.drum;
    const sinkAt = callAt + window;
    const riseAt = sinkAt + POND.sunk;
    const end = riseAt + POND.rest;
    rounds.push({ index, startAt: t, callAt, sinkAt, riseAt, end, safe, layout });
    // Bajo el agua, las flores de los que se hundieron se mezclan entre ellos.
    if (index + 1 >= POND.shuffleFrom) {
      const sunk = layout.map((flower, pad) => (flower === safe ? -1 : pad)).filter((pad) => pad >= 0);
      const flowers = shuffle(sunk.map((pad) => layout[pad]));
      layout = [...layout];
      sunk.forEach((pad, i) => (layout[pad] = flowers[i]));
    }
    previous = safe;
    t = end;
  }
  return rounds;
}

export const pondLength = (rounds: PondRound[]) => rounds[rounds.length - 1].end;

export function pondRoundAt(rounds: PondRound[], t: number) {
  return rounds.find((round) => t < round.end) ?? rounds[rounds.length - 1];
}

// Las flores cambian de lugar mientras están bajo el agua: a mitad de la hundida de la ronda anterior.
export function layoutAt(rounds: PondRound[], t: number) {
  const round = pondRoundAt(rounds, t);
  const next = rounds[round.index + 1];
  return next && t >= round.sinkAt + POND.sunk / 2 ? next.layout : round.layout;
}

// Qué tan hundido está un nenúfar: 0 arriba, 1 del todo abajo.
export function sunkAmount(rounds: PondRound[], pad: number, t: number) {
  const round = pondRoundAt(rounds, t);
  if (round.layout[pad] === round.safe) return 0;
  const down = (t - round.sinkAt) / 0.35;
  const up = (round.riseAt - 0.15 - t) / 0.4;
  return Math.max(0, Math.min(1, down, up));
}

// Firme para pararse: arriba, o todavía no hundido del todo.
export function padSolid(rounds: PondRound[], pad: number, t: number) {
  const round = pondRoundAt(rounds, t);
  return round.layout[pad] === round.safe || t < round.sinkAt || t >= round.riseAt - 0.15;
}

// Sobre qué nenúfar está un punto (o -1: agua). Las ranuras entre dos cuentan como pisables.
export function padAt(x: number, z: number) {
  const r = CELL + 0.02;
  for (let i = 0; i < PADS.length; i++) {
    const ax = Math.abs(x - PADS[i].x);
    const az = Math.abs(z - PADS[i].z);
    if (ax <= (r * Math.sqrt(3)) / 2 && az + ax / Math.sqrt(3) <= r) return i;
  }
  return -1;
}

export type PondBody = {
  x: number;
  z: number;
  // Altura de los pies sobre el nenúfar.
  y: number;
  vx: number;
  vz: number;
  vy: number;
  // El empujón que lleva encima (se suma a lo que camina y se va frenando).
  kx: number;
  kz: number;
  yaw: number;
  squashedAt: number;
  immuneUntil: number;
  lastPushAt: number;
  jumpedAt: number;
  // Tiempo de juego en que cayó al agua; null mientras sigue en pie.
  fallAt: number | null;
};

export function pondBody(seat: 0 | 1): PondBody {
  const pad = PADS[SPAWN[seat]];
  return { x: pad.x, z: pad.z, y: 0, vx: 0, vz: 0, vy: 0, kx: 0, kz: 0, yaw: 0, squashedAt: -1e9, immuneUntil: -1e9, lastPushAt: -1e9, jumpedAt: -1e9, fallAt: null };
}

// Lo que se toca: hacia dónde (joystick, largo hasta 1) y cuándo se tocó saltar por última vez.
export type PondInput = { x: number; z: number; jumpAt: number };

export const squashed = (body: { squashedAt: number }, t: number) => t - body.squashedAt < POND.squash;

/** Un paso de la física del propio chibi. */
export function stepBody(body: PondBody, input: PondInput, rounds: PondRound[], t: number, dt: number) {
  if (body.fallAt !== null) return;
  const flat = squashed(body, t);
  const length = Math.hypot(input.x, input.z);
  const scale = (length > 1 ? 1 / length : 1) * POND.speed * (flat ? POND.squashSpeed : 1);
  const grounded = body.y <= 0 && body.vy <= 0;
  const control = Math.min(1, POND.accel * (grounded ? 1 : POND.airControl) * dt);
  body.vx += (input.x * scale - body.vx) * control;
  body.vz += (input.z * scale - body.vz) * control;
  // Saltar: al tocar, o si se tocó justo antes de aterrizar.
  if (grounded && !flat && input.jumpAt > body.jumpedAt && t - input.jumpAt < 0.15) {
    body.jumpedAt = input.jumpAt;
    body.vy = POND.jump;
  }
  const kick = Math.hypot(body.kx, body.kz);
  const brace = kick > 0.01 && length > 0.01 ? Math.max(0, -(input.x * body.kx + input.z * body.kz) / (kick * Math.max(1, length))) : 0;
  const decay = Math.exp(-(POND.pushDecay + POND.brace * brace) * dt);
  body.kx *= decay;
  body.kz *= decay;
  body.x += (body.vx + body.kx) * dt;
  body.z += (body.vz + body.kz) * dt;
  if (body.vy > 0 || body.y > 0) {
    body.vy -= POND.gravity * dt;
    body.y += body.vy * dt;
    if (body.y <= 0) {
      body.y = 0;
      body.vy = 0;
    }
  }
  if (Math.hypot(body.vx, body.vz) > 0.2) body.yaw = Math.atan2(body.vx, body.vz);

  if (body.y > 0) return;
  const pad = padAt(body.x, body.z);
  if (pad === -1) {
    body.fallAt = t;
  } else if (!padSolid(rounds, pad, t)) {
    // Se hundió con él encima: la caída cuenta desde que se hundió (así, si caen los dos juntos, es empate).
    const round = pondRoundAt(rounds, t);
    body.fallAt = t - round.sinkAt < 0.3 ? round.sinkAt : t;
  }
}

// El otro, tal como se ve en este teléfono.
export type PondView = { t: number; x: number; z: number; y: number; vx: number; vz: number; vy: number; yaw: number; squashedAt: number; fallAt: number | null };

export type ContactEvent = 'stomped' | 'bounced' | 'bumped' | null;

const STOMP_REACH = 0.42;
const stompHeight = (y: number) => y > POND.height * 0.5 && y < POND.height + 0.25;

/**
 * El contacto con el otro, decidido del lado propio (solo mueve al propio): si el otro cae encima, aplasta;
 * si uno cae encima del otro, rebota (el aplastado lo decide el otro teléfono); si se chocan, el propio se
 * separa, y si el otro venía hacia acá, sale empujado.
 */
export function contact(me: PondBody, other: PondView, t: number, dt: number): ContactEvent {
  if (me.fallAt !== null || (other.fallAt !== null && other.t >= other.fallAt)) return null;
  const dx = me.x - other.x;
  const dz = me.z - other.z;
  const distance = Math.hypot(dx, dz);

  if (distance < STOMP_REACH && other.vy < 0 && stompHeight(other.y) && me.y < 0.2 && t >= me.immuneUntil) {
    me.squashedAt = t;
    me.immuneUntil = t + POND.squash + POND.immune;
    me.vx = me.vz = 0;
    return 'stomped';
  }
  if (distance < STOMP_REACH && me.vy < 0 && stompHeight(me.y) && other.y < 0.2) {
    me.vy = POND.bounce;
    return 'bounced';
  }
  if (distance >= POND.bodyRadius * 2 || Math.abs(me.y - other.y) > 0.5) return null;
  const nx = distance > 1e-3 ? dx / distance : 1;
  const nz = distance > 1e-3 ? dz / distance : 0;
  const overlap = POND.bodyRadius * 2 - distance;
  // Cada teléfono corre al propio la mitad del encime: el otro teléfono corre la otra mitad.
  const k = Math.min(1, 14 * dt) * 0.5;
  me.x += nx * overlap * k;
  me.z += nz * overlap * k;
  const approach = other.vx * nx + other.vz * nz;
  if (approach < 0.3 || t - me.lastPushAt < POND.pushCooldown) return null;
  const impulse = Math.min(POND.pushMax, POND.pushBase + POND.push * approach);
  me.kx += nx * impulse;
  me.kz += nz * impulse;
  me.lastPushAt = t;
  return 'bumped';
}

const round3 = (v: number) => Math.round(v * 1000) / 1000;

// Lo que se manda al otro teléfono (20 veces por segundo).
export const pondProgress = (body: PondBody, t: number) =>
  [t, body.x, body.z, body.y, body.vx + body.kx, body.vz + body.kz, body.vy, body.yaw, body.squashedAt, body.fallAt ?? -1].map(round3);

export function readPond(data: number[]): PondView {
  const [t, x, z, y, vx, vz, vy, yaw, squashedAt, fallAt] = data;
  return { t, x, z, y, vx, vz, vy, yaw, squashedAt, fallAt: fallAt >= 0 ? fallAt : null };
}

// Volvió a entrar a mitad de partida: sigue desde lo último que había mandado.
export function resumeBody(body: PondBody, data: number[]) {
  const view = readPond(data);
  Object.assign(body, { x: view.x, z: view.z, squashedAt: view.squashedAt, fallAt: view.fallAt });
}

// Cuánto en el pasado se muestra al otro (para tener dos muestras entre las que moverlo suave) y hasta cuánto
// se lo adelanta con su velocidad cuando lo último que llegó es más viejo que eso.
const BUFFER = 0.12;
const MAX_AHEAD = 0.7;
const SMOOTH = 14;

/**
 * El otro, tal como se lo ve acá. Lo que llega por red tiene más de medio segundo en Cuba: mostrarlo así
 * lo pondría parado sobre nenúfares que acá ya se hundieron. Entonces se lo adelanta al presente con su
 * velocidad (sin sacarlo al agua por adivinar) y las correcciones se funden suave. Si deja de llegar, se
 * queda quieto donde se lo vio por última vez.
 */
export class GhostTrack {
  private readonly samples: PondView[] = [];
  private shown: PondView | null = null;
  private shownAt = 0;

  push(data: number[]) {
    const sample = readPond(data);
    const last = this.samples[this.samples.length - 1];
    if (last && sample.t <= last.t) return;
    this.samples.push(sample);
    if (this.samples.length > 60) this.samples.shift();
  }

  get latest() {
    return this.samples[this.samples.length - 1] ?? null;
  }

  private target(now: number): PondView | null {
    const list = this.samples;
    if (!list.length) return null;
    const at = now - BUFFER;
    let i = list.length - 1;
    while (i > 0 && list[i - 1].t > at) i--;
    const b = list[i];
    const a = list[i - 1];
    if (at >= b.t || !a) {
      const ahead = Math.min(MAX_AHEAD, Math.max(0, at - b.t));
      const x = b.x + b.vx * ahead;
      const z = b.z + b.vz * ahead;
      const dry = padAt(x, z) !== -1 || padAt(b.x, b.z) === -1;
      const y = Math.max(0, b.y + b.vy * ahead - (POND.gravity / 2) * ahead * ahead);
      return { ...b, t: at, x: dry ? x : b.x, z: dry ? z : b.z, y, vy: y > 0 ? b.vy - POND.gravity * ahead : 0 };
    }
    const k = (at - a.t) / (b.t - a.t);
    const mix = (p: number, q: number) => p + (q - p) * k;
    let yaw = b.yaw - a.yaw;
    yaw -= Math.round(yaw / (2 * Math.PI)) * 2 * Math.PI;
    return {
      t: at,
      x: mix(a.x, b.x),
      z: mix(a.z, b.z),
      y: mix(a.y, b.y),
      vx: mix(a.vx, b.vx),
      vz: mix(a.vz, b.vz),
      vy: mix(a.vy, b.vy),
      yaw: a.yaw + yaw * k,
      squashedAt: b.squashedAt <= at ? b.squashedAt : a.squashedAt,
      fallAt: b.fallAt,
    };
  }

  view(now: number): PondView | null {
    const target = this.target(now);
    if (!target) return null;
    const dt = Math.min(0.1, Math.max(0, now - this.shownAt));
    this.shownAt = now;
    if (!this.shown || Math.hypot(target.x - this.shown.x, target.z - this.shown.z) > 1.5) {
      this.shown = { ...target };
      return { ...this.shown };
    }
    // Las correcciones se funden (la altura del salto, no: ahí manda la muestra).
    const k = 1 - Math.exp(-SMOOTH * dt);
    const shown = this.shown;
    Object.assign(shown, target, { x: shown.x + (target.x - shown.x) * k, z: shown.z + (target.z - shown.z) * k });
    return { ...shown };
  }
}

/**
 * El resultado: gana quien cae más tarde. Quien sigue en pie cuando el otro ya cayó (o al llegar al tope)
 * termina con la hora a la que se enteró, que siempre es después.
 */
export function pondFinish(rounds: PondRound[], fallAt: number | null, now: number): MinigameFinish {
  if (fallAt !== null) return { score: fallAt, label: `Cayó en la ronda ${pondRoundAt(rounds, fallAt).index + 1}`, completed: false };
  return { score: now, label: 'Quedó en pie', completed: true };
}

export const POND_LIMIT = Math.ceil(pondLength(pondRounds(''))) + 1;
