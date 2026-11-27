import type { Seat } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';

/**
 * Comer de picnic (Jorge, 27 nov): «Sacar sándwiches» los sienta lado a lado en la manta y de la canasta sale flotando
 * un sándwich a la mano de cada uno. «Comer» le da un mordisco (la mano lo lleva a la boca); al cuarto se acaba y sale
 * otro flotando, cada uno a su ritmo. Lo del otro llega por el servidor. *borrador*: los tiempos.
 */
export const SANDWICH_BITES = 4;
// Cuánto dura llevárselo a la boca y volver (s).
export const BITE_S = 0.42;
// Cuánto tardan en sentarse antes de que salga el primero, y cuánto tarda en flotar de la canasta a la mano (ms).
const SIT_MS = 1300;
export const FLOAT_MS = 900;
// Al terminar uno, cuánto hasta que sale el siguiente (ms).
const NEXT_MS = 250;

export const picnicFood = {
  // performance.now() de cuando se sentaron a comer (o −1: todavía no).
  servedAt: -1,
  bites: [0, 0] as [number, number],
  biteAt: [-1e9, -1e9] as [number, number],
  // Cuándo se terminó (el último mordisco llega a la boca) el sándwich de cada uno.
  doneAt: [-1e9, -1e9] as [number, number],
};

/** Cuándo empieza a flotar el sándwich de ahora de cada uno (ms). */
const floatStart = (seat: number) => Math.max(picnicFood.servedAt + SIT_MS, picnicFood.doneAt[seat] + NEXT_MS);

/** Cuánto va del vuelo de la canasta a la mano (0–1; 1, en la mano). −1 si no hay. */
export function floatProgress(seat: number, now = performance.now()) {
  if (picnicFood.servedAt < 0) return -1;
  return Math.max(-1, Math.min(1, (now - floatStart(seat)) / FLOAT_MS));
}

/** Si está terminando el último mordisco (todavía con un pedacito en la mano). */
export const finishing = (seat: number, now = performance.now()) => now < picnicFood.doneAt[seat];

/** Si hay un sándwich entero en la mano para morder. */
export const hasSandwich = (seat: number, now = performance.now()) => !finishing(seat, now) && floatProgress(seat, now) >= 1;

/** Cuánto lleva la mano hacia la boca (0 en reposo, 1 en la boca), según el último mordisco. */
export function biteLift(seat: number, now = performance.now()) {
  const u = (now - picnicFood.biteAt[seat]) / 1000 / BITE_S;
  return u >= 0 && u < 1 ? Math.sin(Math.PI * u) : 0;
}

/** Un mordisco al propio sándwich (se puede apretar rápido: cada toque es un mordisco). */
export function biteSandwich(net: Connection, seat: Seat) {
  const now = performance.now();
  if (!hasSandwich(seat, now)) return;
  picnicFood.biteAt[seat] = now;
  picnicFood.bites[seat] += 1;
  if (picnicFood.bites[seat] >= SANDWICH_BITES) {
    picnicFood.bites[seat] = 0;
    picnicFood.doneAt[seat] = now + BITE_S * 500;
  }
  net.send({ type: 'picnicBite', bites: picnicFood.bites[seat] });
}

/** Lo que manda el otro. */
export function otherBite(seat: Seat, bites: number) {
  const now = performance.now();
  picnicFood.biteAt[seat] = now;
  if (bites === 0 && picnicFood.bites[seat] > 0) picnicFood.doneAt[seat] = now + BITE_S * 500;
  picnicFood.bites[seat] = bites;
}

/** Se sentaron a comer (la primera vez que se ve la variante de comer). */
export function serveSandwiches() {
  if (picnicFood.servedAt < 0) picnicFood.servedAt = performance.now();
}

export function resetPicnicFood() {
  picnicFood.servedAt = -1;
  picnicFood.bites = [0, 0];
  picnicFood.biteAt = [-1e9, -1e9];
  picnicFood.doneAt = [-1e9, -1e9];
}
