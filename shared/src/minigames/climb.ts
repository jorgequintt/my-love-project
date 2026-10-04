import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡A la cima! (antes «¡Cava, cava, cava!», de Dig! Dig! Dig!): los dos trepan la misma montaña, lado a lado,
// alternando las manos: izquierda, derecha, izquierda… La que toca siempre brilla. Repetir mano no sube
// (se resbala la mano). En las franjas de roca lisa cada tirón sube menos. Gana quien llega primero arriba.

export const CLIMB = {
  // Metros hasta la cima (lo que suben los pies).
  height: 12,
  // Cuánto sube cada tirón, en roca con agarres y en roca lisa.
  step: 0.13,
  slabStep: 0.07,
} as const;

export type Band = { from: number; to: number };

// Las franjas de roca lisa, a las mismas alturas para los dos: salen de la semilla de la partida.
export function slabBands(seed: string): Band[] {
  const random = createRandom(`climb:${seed}`);
  const slots = [
    [2, 4],
    [5.3, 7.3],
    [8.6, 10.6],
  ];
  return slots.map(([min, max]) => {
    const thickness = 0.7 + random() * 0.4;
    const from = min + random() * (max - min - thickness);
    return { from, to: from + thickness };
  });
}

export const onSlab = (bands: Band[], height: number) => bands.some((b) => height >= b.from && height < b.to);

// Cuánto sube un tirón desde esa altura.
export const stepAt = (bands: Band[], height: number) => (onSlab(bands, height) ? CLIMB.slabStep : CLIMB.step);

// La altura después de cada tirón (la 0 es el suelo): donde quedan los agarres de la ruta.
export function climbPath(bands: Band[]) {
  const path = [0];
  while (path[path.length - 1] < CLIMB.height) {
    const last = path[path.length - 1];
    path.push(Math.min(CLIMB.height, last + stepAt(bands, last)));
  }
  return path;
}

export type Side = 'L' | 'R';

// La mano de cada tirón: empieza la izquierda y se alternan.
export const handFor = (pulls: number): Side => (pulls % 2 === 0 ? 'L' : 'R');

/** Un escalador. Cada tirón con la mano que toca sube un poco; con la otra, la mano se resbala y no sube. */
export class Climber {
  height = 0;
  pulls = 0;
  finishedAt: number | null = null;
  // Llegó a la cima o se acabó el tiempo: ya no trepa.
  done = false;
  private readonly bands: Band[];

  constructor(bands: Band[]) {
    this.bands = bands;
  }

  get next(): Side {
    return handFor(this.pulls);
  }

  // Volvió a entrar a mitad de partida (recargó): sigue desde lo último que había mandado.
  resume(data: number[]) {
    const [height, finishedAt, pulls] = data;
    this.height = Math.min(CLIMB.height, height);
    this.pulls = Math.max(0, Math.round(pulls ?? 0));
    if (finishedAt >= 0) {
      this.finishedAt = finishedAt;
      this.done = true;
    }
  }

  // Devuelve si el tirón sirvió.
  press(side: Side, time: number): boolean {
    if (this.done || time < 0 || side !== this.next) return false;
    this.height = Math.min(CLIMB.height, this.height + stepAt(this.bands, this.height));
    this.pulls++;
    if (this.height >= CLIMB.height) {
      this.finishedAt = time;
      this.done = true;
    }
    return true;
  }

  end() {
    this.done = true;
  }
}

// Llegar a la cima siempre gana a no llegar; entre los que llegan, gana el más rápido.
export function climbFinish(climber: Climber): MinigameFinish {
  if (climber.finishedAt !== null) return { score: 1000 - climber.finishedAt, label: `${climber.finishedAt.toFixed(2)} s`, completed: true };
  return { score: climber.height, label: `${climber.height.toFixed(1)} m`, completed: false };
}

// Lo que se manda al otro teléfono: altura, cuándo llegó (o -1) y cuántos tirones lleva.
export const climbProgress = (climber: Climber) => [climber.height, climber.finishedAt ?? -1, climber.pulls];
