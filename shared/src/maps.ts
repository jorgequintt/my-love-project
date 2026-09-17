import { getGardenLayout, GARDEN_RADIUS } from './garden.ts';
import type { Vec2, World } from './simulation.ts';

export type Spawn = { leader: Vec2; follower: Vec2; yaw: number };

// Entorno base de la experiencia: el jardín. Ver garden.ts.
export const BASE_MAP = {
  radius: GARDEN_RADIUS,
  spawn: (): Spawn => getGardenLayout().spawn,
  world: (): World => getGardenLayout().world,
};
