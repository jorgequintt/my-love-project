import { MINIGAMES, type MinigameId } from './minigames/catalog.ts';
import type { Vec2 } from './simulation.ts';

// Un solo portal con el catálogo de minijuegos, en la plaza de los juegos: a mitad del paseo hacia el claro, a la
// derecha, a unos 5 m del camino para que no se abra solo al pasar, y sin nada sólido dentro del halo.
export const PORTAL = { x: 6.5, z: 24, radius: 3 };

// open: los dos dentro del halo (no hace falta ir de la mano). `game` es el elegido en el panel; se conserva al salir y volver.
export type PortalState = { open: boolean; game: MinigameId; ready: [boolean, boolean] };

export const CLOSED_PORTAL: PortalState = { open: false, game: MINIGAMES[0].id, ready: [false, false] };

type BodyAt = { pos: Vec2 };

/**
 * Se llama cada cuadro con el estado anterior. Solo devuelve un objeto nuevo al abrirse o cerrarse
 * (comparar por referencia dice si algo cambió). Basta con que los dos estén dentro del halo.
 */
export function trackPortal(previous: PortalState, bodies: readonly [BodyAt, BodyAt]): PortalState {
  const open = bodies.every((b) => Math.hypot(b.pos.x - PORTAL.x, b.pos.z - PORTAL.z) <= PORTAL.radius);
  if (open === previous.open) return previous;
  return { ...previous, open, ready: [false, false] };
}

export function withReady(portal: PortalState, seat: 0 | 1, ready: boolean): PortalState {
  return { ...portal, ready: seat === 0 ? [ready, portal.ready[1]] : [portal.ready[0], ready] };
}

// Cambiar de juego reinicia el «listo» de los dos: nadie queda comprometido con un juego que no eligió.
export function withGame(portal: PortalState, game: MinigameId): PortalState {
  return game === portal.game ? portal : { ...portal, game, ready: [false, false] };
}
