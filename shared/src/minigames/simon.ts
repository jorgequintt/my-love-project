import { createRandom } from '../random.ts';
import type { Seat } from '../protocol.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Sigue el paso! (Clefairy Says): el profe muestra una secuencia de pasos, cada uno la repite de memoria
// con las flechas y después los dos la bailan a la vez con el profe: ahí se ve quién tropezó.
// Cada ronda es la misma secuencia de la anterior con un paso nuevo al final, así se va memorizando.
//
// Al marcar no se sabe si se acertó: los errores se descubren en el baile, tropezando en ese mismo paso
// (cada paso mal o sin marcar es un tropiezo). Al terminar el baile, el profe va hasta cada uno y le da un
// martillazo por tropiezo; cada martillazo cuesta una vida. Quien se queda sin vidas pierde y ahí termina.
//
// El horario sale de la semilla, del reloj del servidor y de los tropiezos de los dos (los martillazos
// duran lo que haga falta). Cada teléfono sabe los del otro por el progreso que se mandan, que llega
// mucho antes de que termine el baile; si llegara tarde, el horario se corrige solo al llegar.
export type Move = 'up' | 'down' | 'left' | 'right';
export const MOVES: readonly Move[] = ['up', 'down', 'left', 'right'];

// Para calibrar el ritmo del juego, todo acá.
export const SIMON = {
  // Nueve rondas: empieza con 4 pasos y cada ronda suma uno (4 → 12).
  rounds: 9,
  firstLength: 4,
  lives: 5,
  // El pulso de la música; el baile va a tiempo con él (un paso por pulso).
  beat: 0.45,
  // «Ronda 2 · 5 pasos».
  intro: 1.2,
  // Mientras el profe los muestra, un paso cada dos pulsos (a tiempo con la música, como el baile pero más lento).
  showBeats: 2,
  // «¡Tu turno!».
  turnGap: 0.8,
  // Tiempo para marcar: base + por paso (se estira hasta el próximo pulso, para que el baile entre a tiempo).
  inputBase: 1.2,
  inputPerStep: 0.7,
  // Los martillazos: el profe camina hasta cada uno, levanta el martillo y golpea una vez por tropiezo.
  walk: 0.5,
  cross: 0.75,
  windup: 0.35,
  hitStep: 0.6,
  recover: 0.35,
  hammerTail: 0.35,
  // Si nadie tropezó: un respiro corto para el «¡Perfecto!».
  perfect: 0.9,
} as const;

// Cómo se mueve el profe en los martillazos: dónde está (junto a quién) en cada momento.
export type CoachKey = { at: number; beside: Seat | null };

export type Round = {
  index: number;
  moves: Move[];
  showAt: number;
  showStep: number;
  inputAt: number;
  inputEnd: number;
  danceAt: number;
  hammerAt: number;
  // Martillazos de cada uno en esta ronda y cuándo cae cada uno.
  hits: [number, number];
  hitTimes: [number[], number[]];
  coach: CoachKey[];
  end: number;
};

export type Phase = 'intro' | 'show' | 'turn' | 'input' | 'dance' | 'hammer' | 'over';

export function simonSequence(seed: string): Move[] {
  const random = createRandom(`simon:${seed}`);
  const total = SIMON.firstLength + SIMON.rounds - 1;
  const sequence: Move[] = [];
  while (sequence.length < total) {
    const move = MOVES[Math.floor(random() * 4)];
    // Nunca tres iguales seguidos: aburre y confunde al contar.
    if (sequence.length >= 2 && sequence[sequence.length - 1] === move && sequence[sequence.length - 2] === move) continue;
    sequence.push(move);
  }
  return sequence;
}

/**
 * El horario de la partida. Depende de los tropiezos de cada uno por ronda (`null` mientras no se sabe:
 * se cuenta como cero hasta que llega). Se recalcula solo cuando cambia algo.
 */
export class SimonTimeline {
  private readonly sequence: Move[];
  private readonly stumbles: [(number | null)[], (number | null)[]];
  private cache: Round[] | null = null;

  constructor(seed: string) {
    this.sequence = simonSequence(seed);
    this.stumbles = [Array(SIMON.rounds).fill(null), Array(SIMON.rounds).fill(null)];
  }

  setStumbles(seat: Seat, round: number, count: number) {
    if (this.stumbles[seat][round] === count) return;
    this.stumbles[seat][round] = count;
    this.cache = null;
  }

  stumblesOf(seat: Seat, round: number) {
    return this.stumbles[seat][round];
  }

  get rounds(): Round[] {
    if (this.cache) return this.cache;
    const rounds: Round[] = [];
    const lives = [SIMON.lives, SIMON.lives];
    let t = 0;
    for (let index = 0; index < SIMON.rounds; index++) {
      const moves = this.sequence.slice(0, SIMON.firstLength + index);
      const length = moves.length;
      const showStep = SIMON.showBeats * SIMON.beat;
      // Empieza a mostrar en un pulso de la música.
      const showAt = Math.ceil((t + SIMON.intro) / SIMON.beat - 1e-6) * SIMON.beat;
      const inputAt = showAt + length * showStep + SIMON.turnGap;
      // El baile entra en el próximo pulso de la música; el turno de marcar dura hasta ahí.
      const danceAt = Math.ceil((inputAt + SIMON.inputBase + length * SIMON.inputPerStep) / SIMON.beat - 1e-6) * SIMON.beat;
      const inputEnd = danceAt;
      const hammerAt = danceAt + length * SIMON.beat;
      const hits = ([0, 1] as const).map((seat) => Math.min(this.stumbles[seat][index] ?? 0, lives[seat])) as [number, number];
      const hitTimes: [number[], number[]] = [[], []];
      const coach: CoachKey[] = [{ at: hammerAt, beside: null }];
      let cursor = hammerAt;
      let beside: Seat | null = null;
      for (const seat of [0, 1] as const) {
        if (hits[seat] === 0) continue;
        cursor += beside === null ? SIMON.walk : SIMON.cross;
        coach.push({ at: cursor, beside: seat });
        for (let i = 0; i < hits[seat]; i++) hitTimes[seat].push(cursor + SIMON.windup + i * SIMON.hitStep);
        cursor += SIMON.windup + (hits[seat] - 1) * SIMON.hitStep + SIMON.recover;
        coach.push({ at: cursor, beside: seat });
        beside = seat;
        lives[seat] -= hits[seat];
      }
      let end: number;
      if (beside === null) {
        end = hammerAt + SIMON.perfect;
      } else {
        cursor += SIMON.walk;
        coach.push({ at: cursor, beside: null });
        end = cursor + SIMON.hammerTail;
      }
      rounds.push({ index, moves, showAt, showStep, inputAt, inputEnd, danceAt, hammerAt, hits, hitTimes, coach, end });
      t = end;
    }
    this.cache = rounds;
    return rounds;
  }

  get length() {
    const rounds = this.rounds;
    return rounds[rounds.length - 1].end;
  }
}

// Tope de la partida (para el servidor): el horario sin tropiezos más de sobra para los martillazos.
export const SIMON_LIMIT = Math.ceil(new SimonTimeline('').length) + 15;

// En qué ronda y fase va el juego en el tiempo `t`.
export function phaseAt(rounds: Round[], t: number): { round: Round; phase: Phase } {
  for (const round of rounds) {
    if (t >= round.end) continue;
    const phase: Phase =
      t < round.showAt ? 'intro' : t < round.inputAt - SIMON.turnGap ? 'show' : t < round.inputAt ? 'turn' : t < round.inputEnd ? 'input' : t < round.hammerAt ? 'dance' : 'hammer';
    return { round, phase };
  }
  return { round: rounds[rounds.length - 1], phase: 'over' };
}

// Lo de una ronda para un jugador. misses: bits de los pasos marcados mal (paso i → bit i); se calculan
// recién al cerrarse el turno, así no viajan por la red mientras el otro todavía marca.
export type RoundResult = { entered: number; misses: number; doneAt: number | null; closed: boolean };

const emptyRound = (): RoundResult => ({ entered: 0, misses: 0, doneAt: null, closed: false });

// Si en el paso `step` del baile tropieza: lo marcó mal o no llegó a marcarlo.
export const stumblesAt = (result: RoundResult, step: number) => ((result.misses >> step) & 1) === 1 || (result.closed && step >= result.entered);

// Cuándo se baila el paso `step` de una ronda: ahí se tropieza.
export const danceStepAt = (round: Round, step: number) => round.danceAt + step * SIMON.beat;

// Tropiezos de la ronda que ya se vieron en el baile hasta `t` (los que se muestran sobre la cabeza).
export function stumblesSoFar(round: Round, result: RoundResult | undefined, t: number) {
  if (!result?.closed) return 0;
  let count = 0;
  for (let step = 0; step < round.moves.length && danceStepAt(round, step) <= t; step++) if (stumblesAt(result, step)) count++;
  return count;
}

const totalStumbles = (round: Round, result: RoundResult) => stumblesSoFar(round, result, Infinity);

// Martillazos que ya le cayeron a `seat` hasta `t`, en toda la partida.
export function hitsBy(rounds: Round[], seat: Seat, t: number) {
  let count = 0;
  let last: number | null = null;
  for (const round of rounds) {
    for (const at of round.hitTimes[seat]) {
      if (at > t) return { count, last };
      count++;
      last = at;
    }
  }
  return { count, last };
}

export class Dancer {
  readonly timeline: SimonTimeline;
  readonly seat: Seat;
  lives: number = SIMON.lives;
  outAt: number | null = null;
  done = false;
  // Suma de lo que tardó en marcar cada ronda: desempata.
  totalTime = 0;
  readonly results: RoundResult[];
  private readonly entries: Move[][];

  constructor(timeline: SimonTimeline, seat: Seat) {
    this.timeline = timeline;
    this.seat = seat;
    this.results = Array.from({ length: SIMON.rounds }, emptyRound);
    this.entries = Array.from({ length: SIMON.rounds }, () => []);
  }

  get rounds() {
    return this.timeline.rounds;
  }

  // Marca un paso de memoria. No dice si está bien: eso se ve en el baile.
  press(move: Move, t: number): 'entered' | 'complete' | null {
    this.update(t);
    if (this.done) return null;
    const { round, phase } = phaseAt(this.rounds, t);
    if (phase !== 'input') return null;
    const result = this.results[round.index];
    if (result.entered >= round.moves.length) return null;
    this.entries[round.index].push(move);
    result.entered++;
    if (result.entered < round.moves.length) return 'entered';
    result.doneAt = t;
    return 'complete';
  }

  // Cierra los turnos que terminaron (y le cuenta al horario los tropiezos) y cuenta los martillazos.
  update(t: number) {
    if (this.done) return;
    for (const round of this.rounds) {
      if (round.inputEnd > t) break;
      const result = this.results[round.index];
      if (result.closed) continue;
      result.closed = true;
      result.misses = this.entries[round.index].reduce((bits, move, i) => (move === round.moves[i] ? bits : bits | (1 << i)), 0);
      this.totalTime += (result.doneAt ?? round.inputEnd) - round.inputAt;
      this.timeline.setStumbles(this.seat, round.index, totalStumbles(round, result));
    }
    const { count, last } = hitsBy(this.rounds, this.seat, t);
    this.lives = SIMON.lives - count;
    // Pierde con el martillazo que le quita la última vida (ahí termina la partida para los dos).
    if (this.lives <= 0) {
      this.lives = 0;
      this.outAt = last;
      this.done = true;
      return;
    }
    if (t >= this.timeline.length) this.done = true;
  }

  end() {
    this.done = true;
  }

  /**
   * Volvió a entrar a mitad de partida (recargó): retoma desde lo último que había mandado (`simonProgress`).
   * Los tropiezos de las rondas ya cerradas vienen en el progreso; lo marcado no, así que esas no se vuelven
   * a bailar con tropiezos. Si todavía está en su turno, lo marca de nuevo.
   */
  resume(data: number[], t: number) {
    const { index, entered, misses, closed, stumbles } = readSimonProgress(data);
    stumbles.forEach((count, round) => count !== null && this.timeline.setStumbles(this.seat, round, count));
    for (const round of this.rounds) {
      if (round.inputEnd > t) break;
      const result = this.results[round.index];
      result.closed = true;
      if (round.index === index && closed) Object.assign(result, { entered, misses });
      else result.entered = round.moves.length;
      if (this.timeline.stumblesOf(this.seat, round.index) === null) this.timeline.setStumbles(this.seat, round.index, 0);
    }
    this.update(t);
  }
}

// Quedar en pie gana; en pie, más vidas y luego quien marcó más rápido. Entre dos que caen, quien aguantó más.
export function simonFinish(dancer: Dancer): MinigameFinish {
  if (dancer.outAt !== null) return { score: dancer.outAt, label: `sin vidas a los ${dancer.outAt.toFixed(0)} s`, completed: false };
  const lives = dancer.lives;
  return {
    // El tiempo solo desempata: dividido para que nunca pese más que una vida.
    score: 1000 + lives * 100 - Math.min(99, dancer.totalTime / 10),
    label: lives === SIMON.lives ? `sin tropiezos · ${dancer.totalTime.toFixed(1)} s` : `${'♥'.repeat(lives)} ${lives} vida${lives === 1 ? '' : 's'}`,
    completed: true,
  };
}

// Tropiezos por ronda en un solo número: 4 bits por ronda (0 = no se sabe todavía; si no, tropiezos + 1).
const packStumbles = (list: (number | null)[]) => list.reduce<number>((packed, count, i) => packed + (count === null ? 0 : Math.min(15, count + 1)) * 16 ** i, 0);
const unpackStumbles = (packed: number) => Array.from({ length: SIMON.rounds }, (_, i) => Math.floor(packed / 16 ** i) % 16).map((v) => (v === 0 ? null : v - 1));

// Lo que se manda al otro teléfono (el servidor no reenvía más de 16 números): [vidas, sin vidas (s o -1),
// ronda, marcados, fallos, turno cerrado, tropiezos por ronda]. Los fallos viajan recién al cerrarse el turno.
export function simonProgress(dancer: Dancer, t: number) {
  const { round } = phaseAt(dancer.rounds, t);
  const r = dancer.results[round.index];
  const stumbles = Array.from({ length: SIMON.rounds }, (_, i) => dancer.timeline.stumblesOf(dancer.seat, i));
  return [dancer.lives, dancer.outAt ?? -1, round.index, r.entered, r.misses, r.closed ? 1 : 0, packStumbles(stumbles)];
}

export function readSimonProgress(data: number[]) {
  const [lives, outAt, index, entered, misses, closed, packed] = data;
  const result: RoundResult = { entered, misses, doneAt: null, closed: closed === 1 };
  return { lives, outAt: outAt >= 0 ? outAt : null, index, entered, misses, closed: closed === 1, result, stumbles: unpackStumbles(packed ?? 0) };
}
