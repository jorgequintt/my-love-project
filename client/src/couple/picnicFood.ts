import type { Seat } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';

/**
 * Comer de picnic (Jorge, 27 nov): ya acostados, cada uno saca un sándwich. «Comer» le da un mordisco (la mano lo lleva
 * a la boca); al cuarto se acaba y enseguida sale otro de la canasta, para comer todo lo que quieran. Lo del otro llega
 * por el servidor, así cada uno ve el sándwich del otro. *borrador*: los tiempos.
 */
export const SANDWICH_BITES = 4;
// Cuánto dura llevárselo a la boca y volver (s), y cuánto tarda en salir otro al terminar uno.
export const BITE_S = 0.42;
const NEXT_S = 0.7;

export const picnicFood = {
  bites: [0, 0] as [number, number],
  // performance.now() del último mordisco y de cuándo se acabó el sándwich de cada uno.
  biteAt: [-1e9, -1e9] as [number, number],
  doneAt: [-1e9, -1e9] as [number, number],
};

/** Si ahora hay sándwich en la mano (no recién terminado). */
export const hasSandwich = (seat: Seat, now = performance.now()) => now - picnicFood.doneAt[seat] > NEXT_S * 1000;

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

export function resetPicnicFood() {
  picnicFood.bites = [0, 0];
  picnicFood.biteAt = [-1e9, -1e9];
  picnicFood.doneAt = [-1e9, -1e9];
}
