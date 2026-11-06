import type { Seat } from '@shared/protocol.ts';

/**
 * Lo que pasa en el bosque y da materiales o abre secretos (SC-81, SC-85): el bosque y los gestos avisan aquí; el juego
 * de encontrar (FindsUI) lo suma. Solo lo que hace el propio personaje (cada teléfono suma lo suyo, así no se cuenta
 * dos veces).
 */
export type ForestEvent = { kind: 'material'; material: 'petalos' | 'pinas' | 'plumas' | 'flores'; amount: number } | { kind: 'jump'; seat: Seat };
const listeners = new Set<(event: ForestEvent) => void>();

export function onForest(listener: (event: ForestEvent) => void) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function emitForest(event: ForestEvent) {
  listeners.forEach((listener) => listener(event));
}
