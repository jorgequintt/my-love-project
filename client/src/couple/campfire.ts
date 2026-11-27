import type { Seat } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';

/**
 * Los malvaviscos de la fogata (JU-62). Cada uno tuesta el suyo manteniendo «Tostar»: pasa de blanco a dorado, a
 * marrón y, si se deja demasiado, se prende fuego (y vuelve a empezar). «Comer» se lo come. Lo del otro llega por el
 * servidor, así cada uno ve el malvavisco del otro. *borrador* (los tiempos).
 */
// Cuánto se tuesta por segundo sobre el fuego (1 = quemado). Dorado perfecto entre PERFECT[0] y PERFECT[1].
export const TOAST_RATE = 0.13;
export const PERFECT = [0.42, 0.72] as const;
// Cuánto arde al quemarse (s) y cuánto tarda en aparecer otro después de comerlo (s).
const BURN_S = 1.4;
const NEXT_S = 1.2;
const SEND_EVERY_S = 0.25;

type Event = { kind: 'ate' | 'burnt'; perfect: boolean; at: number };
export const campfire = {
  doneness: [0, 0] as [number, number],
  // Cuándo (performance.now) se quemó o se lo comió cada uno: el dibujo hace la llama o los corazoncitos.
  burntAt: [0, 0] as [number, number],
  ateAt: [0, 0] as [number, number],
  toasting: false,
  lastEvent: null as Event | null,
  sentAt: 0,
  sentValue: -1,
};

/** Cada cuadro, para el malvavisco propio. Devuelve lo que pasó (para el aviso), si pasó algo. */
export function stepCampfire(net: Connection, seat: Seat, dt: number) {
  const now = performance.now();
  const mine = campfire.doneness[seat];
  // Recién comido o quemado: todavía no hay otro.
  if (now - campfire.ateAt[seat] < NEXT_S * 1000 || now - campfire.burntAt[seat] < BURN_S * 1000) return;
  if (campfire.toasting) campfire.doneness[seat] = mine + TOAST_RATE * dt;
  if (campfire.doneness[seat] >= 1) {
    campfire.doneness[seat] = 0;
    campfire.burntAt[seat] = now;
    campfire.lastEvent = { kind: 'burnt', perfect: false, at: now };
    net.send({ type: 'marshmallow', doneness: 1.1 });
    campfire.sentValue = 0;
    return;
  }
  if (now - campfire.sentAt > SEND_EVERY_S * 1000 && Math.abs(campfire.doneness[seat] - campfire.sentValue) > 0.01) {
    campfire.sentAt = now;
    campfire.sentValue = campfire.doneness[seat];
    net.send({ type: 'marshmallow', doneness: campfire.doneness[seat] });
  }
}

export function eatMarshmallow(net: Connection, seat: Seat) {
  const d = campfire.doneness[seat];
  const perfect = d >= PERFECT[0] && d <= PERFECT[1];
  campfire.doneness[seat] = 0;
  campfire.ateAt[seat] = performance.now();
  campfire.lastEvent = { kind: 'ate', perfect, at: performance.now() };
  net.send({ type: 'marshmallow', doneness: 0, ate: true });
  campfire.sentValue = 0;
}

/** Lo que manda el otro. */
export function otherMarshmallow(seat: Seat, doneness: number, ate: boolean) {
  const now = performance.now();
  if (ate) campfire.ateAt[seat] = now;
  if (doneness > 1) {
    campfire.burntAt[seat] = now;
    campfire.doneness[seat] = 0;
    return;
  }
  campfire.doneness[seat] = doneness;
}

export function resetCampfire() {
  campfire.doneness = [0, 0];
  campfire.toasting = false;
  campfire.lastEvent = null;
}
