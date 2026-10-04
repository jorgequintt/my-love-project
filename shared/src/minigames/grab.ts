import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Manos a la canasta! (Eager Eevee): una canasta de pícnic entre los dos, tapada. Cada ronda, después de
// una espera al azar, la tapa salta y aparece algo: una fruta (fresa, uvas o sandía, cada una vale
// distinto) o una abeja. Quien toca primero se lo lleva: la fruta suma, la abeja pica y resta. Antes de
// abrirse, la canasta se sacude y espía para engañar: tocar antes de tiempo es «¡muy pronto!» y esa
// ronda no se agarra nada. Gana quien suma más; con los mismos puntos, quien reaccionó más rápido.
//
// Red: cada teléfono mide su propio tiempo de reacción (desde que se abre, en tiempo de juego) y lo manda;
// la ronda se la lleva el más rápido. El horario y lo que sale, de la semilla: lo mismo para los dos.

// Para calibrar el ritmo del juego, todo acá. Tiempos en segundos.
export const GRAB = {
  rounds: 8,
  // El cartel de la ronda; después, la espera (al azar) hasta que se abre. (Lo que vale cada cosa se
  // explica durante la cuenta regresiva.)
  banner: 1.8,
  hold: [2.2, 5.2] as const,
  // Después de abrirse, hasta cuándo se puede agarrar; y cuánto dura el festejo (o el piquete).
  window: 1.0,
  resolve: 2.2,
  // Engaños antes de abrirse: cuántos por ronda como mucho, y cuánto dura cada uno.
  feints: 2,
  feint: 0.45,
} as const;

export const ITEMS = ['fresa', 'uvas', 'sandia', 'abeja'] as const;
export type Item = (typeof ITEMS)[number];
export const ITEM_POINTS: Record<Item, number> = { fresa: 1, uvas: 2, sandia: 3, abeja: -2 };
// Qué tan seguido sale cada cosa.
const ITEM_WEIGHTS: Record<Item, number> = { fresa: 0.35, uvas: 0.3, sandia: 0.2, abeja: 0.15 };

export type Feint = { at: number; kind: 'shake' | 'peek' };

export type GrabRound = {
  index: number;
  item: Item;
  startAt: number;
  // Desde `readyAt` ya se está en guardia (tocar antes de `openAt` es muy pronto).
  readyAt: number;
  openAt: number;
  closeAt: number;
  end: number;
  feints: Feint[];
};

// Lo que hizo cada uno en una ronda: nada, tocó antes de tiempo, o cuánto tardó desde que se abrió.
export const NONE = -1;
export const EARLY = -2;

export function grabRounds(seed: string): GrabRound[] {
  const random = createRandom(`grab:${seed}`);
  const rounds: GrabRound[] = [];
  let t = 0;
  for (let index = 0; index < GRAB.rounds; index++) {
    let roll = random();
    let item: Item = 'fresa';
    for (const candidate of ITEMS) {
      roll -= ITEM_WEIGHTS[candidate];
      if (roll < 0) {
        item = candidate;
        break;
      }
    }
    // La primera ronda siempre es fruta (primero hay que entender el juego).
    if (index === 0 && item === 'abeja') item = 'fresa';
    const startAt = t;
    const readyAt = startAt + GRAB.banner;
    const openAt = readyAt + GRAB.hold[0] + random() * (GRAB.hold[1] - GRAB.hold[0]);
    const feints: Feint[] = [];
    const count = Math.floor(random() * (GRAB.feints + 1));
    for (let i = 0; i < count; i++) {
      // Repartidos en la espera, sin pisarse ni pegarse a cuando se abre de verdad.
      const at = readyAt + 0.6 + random() * Math.max(0, openAt - readyAt - 1.6);
      if (feints.every((f) => Math.abs(f.at - at) > GRAB.feint + 0.4)) feints.push({ at, kind: random() < 0.5 ? 'shake' : 'peek' });
    }
    feints.sort((a, b) => a.at - b.at);
    const closeAt = openAt + GRAB.window;
    const end = closeAt + GRAB.resolve;
    rounds.push({ index, item, startAt, readyAt, openAt, closeAt, end, feints });
    t = end;
  }
  return rounds;
}

export const grabLength = (rounds: GrabRound[]) => rounds[rounds.length - 1].end;
// El tope de la partida: con la espera más larga en todas las rondas (el horario cambia con la semilla).
export const GRAB_MAX_LENGTH = GRAB.rounds * (GRAB.banner + GRAB.hold[1] + GRAB.window + GRAB.resolve);

export function grabRoundAt(rounds: GrabRound[], t: number) {
  return rounds.find((round) => t < round.end) ?? rounds[rounds.length - 1];
}

/**
 * Quién se lleva lo de la ronda, con lo que hicieron los dos (`NONE`, `EARLY` o el tiempo de reacción).
 * null: nadie. Si reaccionaron exactamente igual, se lo llevan los dos.
 */
export function grabWinners(a: number, b: number): [boolean, boolean] {
  const valid = (r: number) => r >= 0;
  if (!valid(a) && !valid(b)) return [false, false];
  if (!valid(b)) return [true, false];
  if (!valid(a)) return [false, true];
  return [a <= b, b <= a];
}

// Puntos de cada uno en una ronda.
export function grabPoints(round: GrabRound, a: number, b: number): [number, number] {
  const [wa, wb] = grabWinners(a, b);
  const points = ITEM_POINTS[round.item];
  return [wa ? points : 0, wb ? points : 0];
}

export class Grabber {
  // Qué hizo en cada ronda.
  readonly reactions: number[];
  private readonly rounds: GrabRound[];

  constructor(rounds: GrabRound[]) {
    this.rounds = rounds;
    this.reactions = rounds.map(() => NONE);
  }

  // Tocar: antes de abrirse es muy pronto; después, cuenta el primer toque. Devuelve la ronda (o null).
  press(t: number): GrabRound | null {
    const round = this.rounds.find((r) => t >= r.readyAt && t <= r.closeAt);
    if (!round || this.reactions[round.index] !== NONE) return null;
    this.reactions[round.index] = t < round.openAt ? EARLY : Math.round((t - round.openAt) * 1000) / 1000;
    return round;
  }

  resume(data: number[]) {
    data.forEach((value, i) => {
      if (i < this.reactions.length) this.reactions[i] = value;
    });
  }
}

/**
 * El resultado, con lo que hizo cada uno (`mine` y `theirs`, una lista por ronda). Más puntos gana; con
 * los mismos puntos, quien reaccionó más rápido en promedio (en las que agarró algo).
 */
export function grabFinish(rounds: GrabRound[], mine: number[], theirs: number[] | null): MinigameFinish {
  let points = 0;
  let fastest = 0;
  let grabbed = 0;
  for (const round of rounds) {
    const own = mine[round.index] ?? NONE;
    const other = theirs?.[round.index] ?? NONE;
    points += grabPoints(round, own, other)[0];
    if (own >= 0) {
      fastest += own;
      grabbed++;
    }
  }
  const average = grabbed ? fastest / grabbed : 1;
  return { score: points * 1000 - Math.min(999, average * 100), label: `${points} puntos`, completed: true };
}

// Lo que se manda al otro teléfono: qué hizo en cada ronda.
export const grabProgress = (grabber: Grabber) => [...grabber.reactions];
