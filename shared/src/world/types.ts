import type { Vec2 } from '../simulation.ts';

/**
 * El mundo como documento: todo lo que Jorge arma a mano en el editor. El servidor lo guarda,
 * los teléfonos lo descargan en la sala de espera y ambos lo usan igual (dibujo, colisiones, eventos).
 */
export const WORLD_FORMAT = 1;

export type AssetType =
  | 'tree-round'
  | 'tree-pine'
  | 'tree-blossom'
  | 'bush'
  | 'bush-flowering'
  | 'rock'
  | 'grass'
  | 'reeds'
  | 'lily'
  | 'flower-rose'
  | 'flower-candle'
  | 'flower-pink'
  | 'flower-lavender'
  | 'flower-wine'
  | 'bench'
  | 'lantern'
  // Repertorio de parque.
  | 'willow'
  | 'cypress'
  | 'topiary'
  | 'lavender'
  | 'rosebush'
  | 'fern'
  | 'hedge'
  | 'hedge-arch'
  | 'fountain'
  | 'grand-fountain'
  | 'hook-lantern'
  | 'glorieta'
  | 'gazebo'
  | 'pergola'
  | 'picnic-table'
  | 'swing'
  | 'fence'
  | 'pier'
  | 'rowboat'
  | 'stepping-stone'
  | 'pedestal'
  | 'birdbath'
  | 'picnic-blanket'
  | 'paper-lantern'
  | 'string-lights'
  | 'candles'
  // La feria de la plaza de los juegos.
  | 'bunting'
  | 'fair-booth'
  | 'fair-arch'
  | 'game-floor'
  | 'balloons'
  | 'dice'
  // El bosque grande (docs/bosque.md).
  | 'mushroom-giant'
  | 'tree-old'
  | 'fallen-log'
  // La casita (SC-29) y su cama (SC-25).
  | 'cottage'
  | 'bed'
  // El buzón de las cartas (SC-60) y el cofre de las notitas (SC-27b).
  | 'mailbox'
  | 'chest';

// Una copia de un asset. Claves cortas: un jardín tiene miles.
// r: rotación en Y (radianes), s: escala, v: variante de geometría.
export type Item = { id: string; x: number; z: number; r: number; s: number; v: number };

export type Path = { id: string; points: Vec2[]; width: number; taperStart?: boolean; taperEnd?: boolean };
// shallow: poco hondo (el arroyo, BQ-21): se cruza caminando.
export type Pond = { id: string; x: number; z: number; radius: number; shallow?: boolean };

export type Atmosphere = {
  skyTop: string;
  skyHorizon: string;
  skyGlow: string;
  fogNear: number;
  fogFar: number;
  sunColor: string;
  sunIntensity: number;
  ambientColor: string;
  ambientIntensity: number;
};

// Qué hace falta para que una zona se active. `dance`: no se activa al entrar, sino cuando empieza el baile del
// claro (los dos aceptaron bailar); su línea de tiempo acompaña la canción.
export type ZoneTrigger = 'hand-in-hand' | 'together' | 'anyone' | 'dance';

/**
 * Un momento del evento. `type` elige qué hace (texto, foto, sonido, cielo…); `at` es el segundo en que empieza,
 * contado desde que se activa la zona, así varios momentos pueden superponerse o encadenarse.
 * Los parámetros dependen del tipo; los tipos nuevos que inventemos solo necesitan otro `type`.
 */
export type EventAction = { id: string; type: string; at: number; params: Record<string, unknown> };

export type Zone = {
  id: string;
  name: string;
  x: number;
  z: number;
  radius: number;
  trigger: ZoneTrigger;
  // Una vez por experiencia, o cada vez que vuelven a entrar.
  repeat: boolean;
  actions: EventAction[];
  // Copias guardadas de la línea de tiempo, para probar otra sin perder la anterior. El juego usa solo `actions`.
  versions?: ZoneVersion[];
};

export type ZoneVersion = { id: string; name: string; savedAt: number; actions: EventAction[] };

// Archivos subidos (fotos, audio). `id` es el nombre del archivo en el servidor.
export type MediaRef = { id: string; name: string; kind: 'image' | 'audio'; bytes: number };

export type WorldDoc = {
  format: typeof WORLD_FORMAT;
  revision: number;
  updatedAt: number;
  spawn: { x: number; z: number; yaw: number };
  walkRadius: number;
  atmosphere: Atmosphere;
  objects: Partial<Record<AssetType, Item[]>>;
  paths: Path[];
  ponds: Pond[];
  zones: Zone[];
  media: MediaRef[];
};

export function newId(prefix = '') {
  return `${prefix}${Date.now().toString(36).slice(-5)}${Math.floor(Math.random() * 36 ** 4)
    .toString(36)
    .padStart(4, '0')}`;
}
