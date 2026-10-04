import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Corte limpio! (Clear Cut Challenge): un torneo de samuráis. Cada ronda se presenta con tambores; los
// bambúes bajan y quedan colgando, asomados arriba; se hace silencio (solo el viento) y, tras una espera al
// azar, los sueltan. Un solo corte por ronda: la katana corta a una altura fija y cuenta la distancia entre
// la marca roja del bambú y la hoja en ese instante. Después se muestran las dos mitades de arriba lado a
// lado y, recién ahí, los puntos. Los mismos bambúes para los dos (de la semilla); caen siempre igual,
// acelerando con la gravedad: lo que cambia es la marca y cuánto se hace esperar.
//
// Cortar antes de que suelten el bambú es cortar el aire: esa ronda vale cero (los nervios cuestan).

// Para calibrar el ritmo del juego, todo acá. Alturas en metros; tiempos en segundos.
export const CUT = {
  rounds: 5,
  // Presentación de la ronda (cartel, tambores que piden silencio, el bambú baja y ellos se ponen en guardia).
  banner: 5.0,
  // Silencio antes de soltarlo: una espera al azar (así no hay un ritmo fijo que seguir).
  hold: [2.5, 5.5] as const,
  // Cae desde quieto, acelerando (m/s²): una gravedad suave, para que se pueda apuntar (cuelga más alto,
  // así que cae más; con esta gravedad pasa por la hoja a la misma velocidad que antes).
  gravity: 1.8,
  // Dónde está la marca, medida desde la punta de abajo del bambú.
  markerFrom: [0.45, 1.6] as const,
  length: 2.4,
  // Dónde cuelga la punta de abajo antes de caer (apenas asomada arriba de la pantalla: la marca todavía no
  // se ve) y la altura de la hoja.
  hang: 4.2,
  bladeY: 1.0,
  // Después de que la marca pasa la hoja, este tiempo más para cortar; después, ya no.
  late: 0.45,
  // Después: la mitad de arriba sigue cayendo, luego suben las dos lado a lado, una pausa, y los puntos.
  fallAway: 0.9,
  present: 0.8,
  pause: 0.6,
  reveal: 2.4,
  // La marca es una franja de este alto (m): cortar dentro de ella es perfecto (100). Fuera, se pierden
  // `perCm` por cada centímetro desde el borde de la franja.
  band: 0.09,
  perCm: 2,
} as const;

export type CutRound = {
  index: number;
  // Empieza la presentación; desde `holdAt` se hace silencio (y ya se puede cortar: antes de tiempo, al aire).
  startAt: number;
  holdAt: number;
  // Cuándo sueltan el bambú.
  dropAt: number;
  // La marca, desde la punta de abajo.
  marker: number;
  // Cuándo pasa la marca justo por la hoja (el corte perfecto) y hasta cuándo se puede cortar.
  perfectAt: number;
  closeAt: number;
  // Suben las mitades lado a lado; después, los puntos; y termina la ronda.
  presentAt: number;
  revealAt: number;
  end: number;
};

export function cutRounds(seed: string): CutRound[] {
  const random = createRandom(`cut:${seed}`);
  const rounds: CutRound[] = [];
  let t = 0;
  for (let index = 0; index < CUT.rounds; index++) {
    const marker = CUT.markerFrom[0] + random() * (CUT.markerFrom[1] - CUT.markerFrom[0]);
    const startAt = t;
    const holdAt = startAt + CUT.banner;
    const dropAt = holdAt + CUT.hold[0] + random() * (CUT.hold[1] - CUT.hold[0]);
    const perfectAt = dropAt + Math.sqrt((2 * (CUT.hang + marker - CUT.bladeY)) / CUT.gravity);
    const closeAt = perfectAt + CUT.late;
    const presentAt = closeAt + CUT.fallAway;
    const revealAt = presentAt + CUT.present + CUT.pause;
    const end = revealAt + CUT.reveal;
    rounds.push({ index, startAt, holdAt, dropAt, marker, perfectAt, closeAt, presentAt, revealAt, end });
    t = end;
  }
  return rounds;
}

export const cutLength = (rounds: CutRound[]) => rounds[rounds.length - 1].end;

// En qué ronda va el juego en `t` (la última si ya terminó).
export function cutRoundAt(rounds: CutRound[], t: number) {
  return rounds.find((round) => t < round.end) ?? rounds[rounds.length - 1];
}

// Dónde está la punta de abajo del bambú en `t` (antes de soltarlo, colgando arriba; después, cayendo).
export const bambooY = (round: CutRound, t: number) => CUT.hang - 0.5 * CUT.gravity * Math.max(0, t - round.dropAt) ** 2;

// A qué altura del bambú (desde su punta de abajo) pasó la hoja, o null si cortó el aire.
export function cutHeight(round: CutRound, at: number) {
  if (at < round.dropAt) return null;
  const height = CUT.bladeY - bambooY(round, at);
  return height > 0 && height < CUT.length ? height : null;
}

// Puntos de un corte hecho en `at` (null: no cortó). `cm`: distancia entre la marca y la hoja;
// positiva si la marca quedó arriba del corte (cortó antes), negativa si ya había pasado (cortó tarde).
export function cutScore(round: CutRound, at: number | null) {
  if (at === null) return { points: 0, cm: null, air: false };
  const height = cutHeight(round, at);
  if (height === null) return { points: 0, cm: null, air: true };
  const cm = (round.marker - height) * 100;
  const outside = Math.max(0, Math.abs(cm) - (CUT.band * 100) / 2);
  return { points: Math.max(0, Math.round(100 - outside * CUT.perCm)), cm, air: false };
}

export class Samurai {
  // Cuándo cortó en cada ronda (null: todavía no).
  readonly cuts: (number | null)[];
  private readonly rounds: CutRound[];

  constructor(rounds: CutRound[]) {
    this.rounds = rounds;
    this.cuts = rounds.map(() => null);
  }

  // Un corte por ronda: desde que se hace silencio (antes de soltarlo, al aire) hasta que el bambú ya pasó.
  cut(t: number): CutRound | null {
    const round = this.rounds.find((r) => t >= r.holdAt && t <= r.closeAt);
    if (!round || this.cuts[round.index] !== null) return null;
    this.cuts[round.index] = t;
    return round;
  }

  total() {
    return this.rounds.reduce((sum, round) => sum + cutScore(round, this.cuts[round.index]).points, 0);
  }

  resume(data: number[]) {
    data.forEach((at, i) => {
      if (i < this.cuts.length && at >= 0) this.cuts[i] = at;
    });
  }
}

export function cutFinish(samurai: Samurai): MinigameFinish {
  const total = samurai.total();
  return { score: total, label: `${total} puntos`, completed: true };
}

// Lo que se manda al otro teléfono: cuándo cortó en cada ronda (-1: no cortó).
export const cutProgress = (samurai: Samurai) => samurai.cuts.map((at) => at ?? -1);
