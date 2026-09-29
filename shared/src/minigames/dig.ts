import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// Metros hasta el agua. Cada palada en tierra avanza 10 cm; en piedra, menos de la mitad.
export const DEPTH = 10;
const SOIL_STEP = 0.1;
const ROCK_STEP = 0.045;

export type Band = { from: number; to: number };

// Vetas de piedra en las mismas profundidades para los dos: sale de la semilla de la partida.
export function rockBands(seed: string): Band[] {
  const random = createRandom(`dig:${seed}`);
  const bands: Band[] = [];
  const slots = [
    [1.5, 3.5],
    [4.2, 6.2],
    [6.9, 8.9],
  ];
  for (const [min, max] of slots) {
    const thickness = 0.6 + random() * 0.4;
    const from = min + random() * (max - min - thickness);
    bands.push({ from, to: from + thickness });
  }
  return bands;
}

export type Side = 'L' | 'R';

/**
 * Un cavador. Hay que alternar los dos botones, como en el original (L y R): repetir el mismo lado
 * no avanza, solo hace tropezar la pala.
 */
export class Digger {
  depth = 0;
  finishedAt: number | null = null;
  // Llegó al agua o se acabó el tiempo: ya no cava.
  done = false;
  private last: Side | null = null;
  private readonly bands: Band[];

  constructor(bands: Band[]) {
    this.bands = bands;
  }

  get inRock() {
    return this.bands.some((b) => this.depth >= b.from && this.depth < b.to);
  }

  // Volvió a entrar a mitad de partida (recargó): sigue desde la profundidad que había mandado.
  resume(data: number[]) {
    const [depth, finishedAt] = data;
    this.depth = Math.min(DEPTH, depth);
    if (finishedAt >= 0) {
      this.finishedAt = finishedAt;
      this.done = true;
    }
  }

  // Devuelve si la palada sirvió.
  press(side: Side, time: number): boolean {
    if (this.done || time < 0) return false;
    if (side === this.last) return false;
    this.last = side;
    this.depth = Math.min(DEPTH, this.depth + (this.inRock ? ROCK_STEP : SOIL_STEP));
    if (this.depth >= DEPTH) {
      this.finishedAt = time;
      this.done = true;
    }
    return true;
  }

  end() {
    this.done = true;
  }
}

// Llegar al agua siempre gana a no llegar; entre los que llegan, gana el más rápido.
export function digFinish(digger: Digger): MinigameFinish {
  if (digger.finishedAt !== null) return { score: 1000 - digger.finishedAt, label: `${digger.finishedAt.toFixed(2)} s`, completed: true };
  return { score: digger.depth, label: `${digger.depth.toFixed(1)} m`, completed: false };
}
