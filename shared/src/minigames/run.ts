import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Corre, corre! (Run, Rattata, Run): carrera de vallas. Los dos corren solos: arrancan despacio y van cada
// vez más rápido; lo único que hay que hacer es saltar. Tocar una valla hace perder parte de la velocidad
// (que se recupera de a poco). Un salto perfecto, que pasa la valla en lo más alto, da un empujoncito:
// así, a igual cantidad de vallas limpias, gana el más preciso. Gana quien llega primero.
//
// Las vallas están en el mismo lugar para los dos (de la semilla). Cada teléfono simula su corredor con
// pasos fijos (igual a cualquier velocidad de cuadros) y el resultado se mide en tiempo de juego.

// Para calibrar el ritmo del juego, todo acá. Distancias en metros; tiempos en segundos.
export const RUN = {
  length: 350,
  // La velocidad a la que se tiende: arranca en `startSpeed` y sube `ramp` por segundo hasta `maxSpeed`.
  startSpeed: 3.5,
  ramp: 0.17,
  maxSpeed: 12,
  // Por debajo de esa velocidad se recupera de a poco (tras tropezar); por encima (tras un salto perfecto), baja despacio.
  recover: 1.2,
  settle: 0.35,
  // Un salto dura siempre lo mismo.
  airTime: 0.5,
  // La valla ocupa lugar: hay que estar en el aire desde este tiempo antes de llegar a ella hasta este tiempo
  // después (si no, se la toca). El margen para saltar queda en airTime − 2 × hitMargin.
  hitMargin: 0.16,
  // Tocar una valla: se pierde esta parte de la velocidad y un momento no se puede saltar.
  tripLoss: 0.35,
  tripStun: 0.3,
  // Salto perfecto: la valla pasa por debajo cerca de lo más alto del salto. Suma esta parte de velocidad.
  perfectWindow: 0.07,
  perfectBoost: 0.06,
  // Vallas: la primera a esta distancia; después, separadas por un tiempo de carrera al azar (en segundos,
  // a la velocidad que se espera ahí). Desde `doublesFrom` a veces vienen seguidas (2), y desde
  // `triplesFrom`, hasta 3: aterrizar y volver a saltar enseguida, con ritmo.
  firstHurdle: 12,
  gapSeconds: [0.7, 1.25] as const,
  doublesFrom: 50,
  triplesFrom: 160,
  clusterChance: 0.5,
  // En un grupo, cada valla a esta cantidad de saltos de la anterior.
  clusterGap: 1.3,
  lastBefore: 8,
} as const;

const STEP = 1 / 120;

// La velocidad a la que tiende el corredor en el tiempo `t`.
export const targetSpeed = (t: number) => Math.min(RUN.maxSpeed, RUN.startSpeed + RUN.ramp * Math.max(0, t));

// Dónde está a los `t` segundos quien corre siempre a la velocidad objetivo (para repartir las vallas).
function distanceAt(t: number): number {
  const rampEnd = (RUN.maxSpeed - RUN.startSpeed) / RUN.ramp;
  if (t <= rampEnd) return RUN.startSpeed * t + (RUN.ramp * t * t) / 2;
  return distanceAt(rampEnd) + RUN.maxSpeed * (t - rampEnd);
}
function timeAt(x: number) {
  let lo = 0;
  let hi = 200;
  for (let i = 0; i < 40; i++) {
    const mid = (lo + hi) / 2;
    if (distanceAt(mid) < x) lo = mid;
    else hi = mid;
  }
  return lo;
}

export function hurdlesFor(seed: string): number[] {
  const random = createRandom(`run:${seed}`);
  const hurdles: number[] = [];
  let x: number = RUN.firstHurdle;
  while (x < RUN.length - RUN.lastBefore) {
    hurdles.push(Math.round(x * 10) / 10);
    const speed = targetSpeed(timeAt(x));
    if (x > RUN.doublesFrom && random() < RUN.clusterChance) {
      // Seguidas: cada una justo a la distancia de aterrizar y volver a saltar (hay que tener ritmo).
      const extra = x > RUN.triplesFrom && random() < 0.5 ? 2 : 1;
      for (let k = 0; k < extra; k++) {
        const next = x + speed * RUN.airTime * RUN.clusterGap;
        if (next >= RUN.length - RUN.lastBefore) break;
        hurdles.push(Math.round(next * 10) / 10);
        x = next;
      }
    }
    x += speed * (RUN.gapSeconds[0] + random() * (RUN.gapSeconds[1] - RUN.gapSeconds[0]));
  }
  return hurdles;
}

export type HurdleOutcome = 'perfect' | 'cleared' | 'hit';

export class Runner {
  x = 0;
  v: number = RUN.startSpeed;
  // Cuándo empezó el último salto (-1: nunca), el último tropiezo y el último salto perfecto.
  jumpAt = -1;
  tripAt = -1;
  perfectAt = -1;
  finishedAt: number | null = null;
  done = false;
  // Qué pasó con cada valla, en orden.
  readonly outcomes: HurdleOutcome[] = [];
  private last = 0;
  private readonly hurdles: number[];

  constructor(hurdles: number[]) {
    this.hurdles = hurdles;
  }

  airborne(t: number) {
    return this.jumpAt >= 0 && t >= this.jumpAt && t < this.jumpAt + RUN.airTime;
  }

  stunned(t: number) {
    return this.tripAt >= 0 && t < this.tripAt + RUN.tripStun;
  }

  // Saltar: no se puede en el aire ni recién tropezado. Devuelve si saltó.
  jump(t: number) {
    this.advance(t);
    if (this.done || t < 0 || this.airborne(t) || this.stunned(t)) return false;
    this.jumpAt = t;
    return true;
  }

  end(t: number) {
    this.advance(t);
    this.done = true;
  }

  // Avanza la simulación hasta `t` en pasos fijos; devuelve lo que pasó con las vallas en el camino.
  advance(t: number): HurdleOutcome[] {
    const happened: HurdleOutcome[] = [];
    if (this.done) return happened;
    while (this.last + STEP <= t) {
      const now = this.last + STEP;
      // Antes del «¡ya!» no se mueve.
      if (now <= 0) {
        this.last = now;
        continue;
      }
      const target = targetSpeed(now);
      if (this.v < target) this.v = Math.min(target, this.v + RUN.recover * STEP);
      else this.v = Math.max(target, this.v - RUN.settle * STEP);
      const before = this.x;
      this.x += this.v * STEP;
      const next = this.hurdles[this.outcomes.length];
      if (next !== undefined && before < next && this.x >= next) {
        // Se pasa limpia si el salto empezó un poco antes y termina un poco después (la valla ocupa lugar).
        const clear = this.jumpAt >= 0 && this.jumpAt <= now - RUN.hitMargin && this.jumpAt + RUN.airTime >= now + RUN.hitMargin;
        let outcome: HurdleOutcome = 'hit';
        if (clear) outcome = Math.abs(now - (this.jumpAt + RUN.airTime / 2)) <= RUN.perfectWindow ? 'perfect' : 'cleared';
        this.outcomes.push(outcome);
        happened.push(outcome);
        if (outcome === 'hit') {
          this.v *= 1 - RUN.tripLoss;
          this.tripAt = now;
        } else if (outcome === 'perfect') {
          this.v *= 1 + RUN.perfectBoost;
          this.perfectAt = now;
        }
      }
      this.last = now;
      if (this.x >= RUN.length) {
        // El momento exacto en que cruzó la meta, dentro del paso.
        this.finishedAt = now - (this.x - RUN.length) / Math.max(this.v, 1e-6);
        this.x = RUN.length;
        this.done = true;
        break;
      }
    }
    return happened;
  }

  /** Volvió a entrar a mitad de partida (recargó): sigue desde lo último que había mandado (`runProgress`). */
  resume(data: number[], t: number) {
    const [x, v, , , finishedAt, count] = data;
    this.x = x;
    this.v = v;
    this.last = Math.max(0, t);
    while (this.outcomes.length < Math.min(count, this.hurdles.length)) this.outcomes.push('cleared');
    if (finishedAt >= 0) {
      this.finishedAt = finishedAt;
      this.done = true;
    }
  }
}

// Llegar gana a no llegar; entre los que llegan, el más rápido; entre los que no, quien llegó más lejos.
export function runFinish(runner: Runner): MinigameFinish {
  if (runner.finishedAt !== null) return { score: 1000 - runner.finishedAt, label: `llegó en ${runner.finishedAt.toFixed(2)} s`, completed: true };
  return { score: runner.x, label: `${runner.x.toFixed(0)} m`, completed: false };
}

// Lo que se manda al otro teléfono: [distancia, velocidad, salto, tropiezo, llegada, vallas pasadas, salto perfecto] (tiempos en s o -1).
export function runProgress(runner: Runner) {
  return [
    Math.round(runner.x * 100) / 100,
    Math.round(runner.v * 100) / 100,
    runner.jumpAt,
    runner.tripAt,
    runner.finishedAt ?? -1,
    runner.outcomes.length,
    runner.perfectAt,
  ];
}
