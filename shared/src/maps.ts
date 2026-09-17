import type { Vec2, World } from './simulation.ts';

export type Spawn = { leader: Vec2; follower: Vec2; yaw: number };

// Mapa básico donde se construirá la experiencia: una explanada circular, abierta, sin obstáculos todavía.
export const BASE_MAP = {
  radius: 40,
  spawn: (): Spawn => ({ leader: { x: -0.4, z: 12 }, follower: { x: 0.4, z: 12 }, yaw: Math.PI }),
  world: (): World => ({ obstacles: [], boundsRadius: 39 }),
};
