import type { AssetType } from './types.ts';

export type AssetCategory = 'Árboles' | 'Arbustos y setos' | 'Flores y pasto' | 'Agua' | 'Estructuras' | 'Luces y detalles' | 'Feria';

export type CatalogEntry = {
  label: string;
  category: AssetCategory;
  // Radio del obstáculo para caminar, por unidad de escala. null: se atraviesa (pasto, flores).
  collide: number | null;
  // Tamaño con que se colocan: se elige al azar entre estos valores.
  scale: [number, number];
  // Separación típica al pintar con el pincel, en metros.
  spacing: number;
  // Si lo sólido es solo un anillo de postes (se puede entrar): cuántos, a qué radio y de qué grosor (por escala).
  // Reemplaza a `collide`.
  ring?: { count: number; radius: number; post: number };
  // Si tiene un piso propio sobre el pasto (la glorieta): su radio y su alto (por escala). Quien lo pisa se para encima.
  floor?: { radius: number; height: number };
};

export const VARIANTS = 3;

export const CATALOG: Record<AssetType, CatalogEntry> = {
  'tree-round': { label: 'Árbol', category: 'Árboles', collide: 0.3, scale: [0.85, 1.25], spacing: 4 },
  'tree-pine': { label: 'Pino', category: 'Árboles', collide: 0.3, scale: [0.85, 1.3], spacing: 3.5 },
  'tree-blossom': { label: 'Árbol en flor', category: 'Árboles', collide: 0.3, scale: [0.85, 1.3], spacing: 4 },
  bush: { label: 'Arbusto', category: 'Arbustos y setos', collide: 0.55, scale: [0.7, 1.3], spacing: 1.6 },
  'bush-flowering': { label: 'Arbusto con flores', category: 'Arbustos y setos', collide: 0.55, scale: [0.7, 1.3], spacing: 1.6 },
  rock: { label: 'Roca', category: 'Arbustos y setos', collide: 0.5, scale: [0.25, 0.8], spacing: 1.2 },
  grass: { label: 'Pasto', category: 'Flores y pasto', collide: null, scale: [0.55, 1.05], spacing: 0.35 },
  'flower-rose': { label: 'Flor rosa', category: 'Flores y pasto', collide: null, scale: [0.8, 1.25], spacing: 0.3 },
  'flower-candle': { label: 'Flor vela', category: 'Flores y pasto', collide: null, scale: [0.8, 1.25], spacing: 0.3 },
  'flower-pink': { label: 'Flor pálida', category: 'Flores y pasto', collide: null, scale: [0.8, 1.25], spacing: 0.3 },
  'flower-lavender': { label: 'Flor lavanda', category: 'Flores y pasto', collide: null, scale: [0.8, 1.25], spacing: 0.3 },
  'flower-wine': { label: 'Flor vino', category: 'Flores y pasto', collide: null, scale: [0.8, 1.25], spacing: 0.3 },
  reeds: { label: 'Juncos', category: 'Agua', collide: null, scale: [0.7, 1.2], spacing: 0.4 },
  lily: { label: 'Nenúfar', category: 'Agua', collide: null, scale: [0.7, 1.2], spacing: 0.8 },
  bench: { label: 'Banco', category: 'Estructuras', collide: 0.75, scale: [1, 1], spacing: 2 },
  lantern: { label: 'Farolito', category: 'Luces y detalles', collide: 0.12, scale: [1, 1], spacing: 2 },

  // Repertorio de parque.
  willow: { label: 'Sauce', category: 'Árboles', collide: 0.35, scale: [0.85, 1.3], spacing: 5 },
  cypress: { label: 'Ciprés', category: 'Árboles', collide: 0.22, scale: [0.8, 1.4], spacing: 2.2 },
  topiary: { label: 'Arbusto recortado', category: 'Arbustos y setos', collide: 0.5, scale: [0.7, 1.4], spacing: 1.6 },
  lavender: { label: 'Lavanda', category: 'Flores y pasto', collide: null, scale: [0.8, 1.3], spacing: 0.4 },
  rosebush: { label: 'Rosal', category: 'Arbustos y setos', collide: 0.45, scale: [0.7, 1.3], spacing: 1.4 },
  fern: { label: 'Helecho', category: 'Flores y pasto', collide: null, scale: [0.7, 1.4], spacing: 0.6 },
  hedge: { label: 'Seto (2 m)', category: 'Arbustos y setos', collide: 1.05, scale: [0.8, 1.2], spacing: 2 },
  'hedge-arch': { label: 'Arco de seto', category: 'Arbustos y setos', collide: 1.4, scale: [0.9, 1.2], spacing: 3 },
  fountain: { label: 'Fuente', category: 'Estructuras', collide: 1.8, scale: [0.8, 1.2], spacing: 5 },
  'grand-fountain': { label: 'Fuente grande (con agua viva)', category: 'Estructuras', collide: 2.85, scale: [1, 1], spacing: 9 },
  gazebo: { label: 'Kiosco', category: 'Estructuras', collide: 2.7, scale: [0.9, 1.2], spacing: 8 },
  pergola: { label: 'Pérgola con enredadera', category: 'Estructuras', collide: 1.25, scale: [0.9, 1.3], spacing: 3.5 },
  'picnic-table': { label: 'Mesa de picnic', category: 'Estructuras', collide: 1, scale: [0.9, 1.1], spacing: 3 },
  swing: { label: 'Columpio', category: 'Estructuras', collide: 1.1, scale: [0.9, 1.2], spacing: 4 },
  fence: { label: 'Valla (2 m)', category: 'Estructuras', collide: 1, scale: [0.9, 1.1], spacing: 2 },
  pier: { label: 'Muelle', category: 'Agua', collide: null, scale: [0.9, 1.2], spacing: 4 },
  rowboat: { label: 'Bote', category: 'Agua', collide: 1.1, scale: [0.9, 1.1], spacing: 4 },
  'stepping-stone': { label: 'Piedra de paso', category: 'Agua', collide: null, scale: [0.7, 1.3], spacing: 0.8 },
  pedestal: { label: 'Pedestal', category: 'Estructuras', collide: 0.5, scale: [0.8, 1.3], spacing: 3 },
  birdbath: { label: 'Pila de pájaros', category: 'Estructuras', collide: 0.45, scale: [0.9, 1.2], spacing: 2.5 },
  'picnic-blanket': { label: 'Manta de picnic', category: 'Luces y detalles', collide: null, scale: [0.9, 1.2], spacing: 3 },
  glorieta: { label: 'Glorieta (se baila debajo)', category: 'Estructuras', collide: null, ring: { count: 8, radius: 3, post: 0.12 }, floor: { radius: 3.4, height: 0.036 }, scale: [1, 1], spacing: 9 },
  'hook-lantern': { label: 'Farol de gancho (alto)', category: 'Luces y detalles', collide: 0.12, scale: [0.95, 1.1], spacing: 2.5 },
  'paper-lantern': { label: 'Farol de papel', category: 'Luces y detalles', collide: 0.1, scale: [0.8, 1.3], spacing: 2 },
  'string-lights': { label: 'Guirnalda de luces', category: 'Luces y detalles', collide: null, scale: [0.9, 1.3], spacing: 4 },
  candles: { label: 'Velas', category: 'Luces y detalles', collide: null, scale: [0.8, 1.4], spacing: 0.6 },

  // La feria de la plaza de los juegos.
  bunting: { label: 'Banderines (un poste; la cuerda va al siguiente)', category: 'Feria', collide: 0.1, scale: [1, 1], spacing: 4.6 },
  'fair-booth': { label: 'Caseta de feria', category: 'Feria', collide: 1.25, scale: [1, 1], spacing: 3 },
  'fair-arch': { label: 'Arco de entrada', category: 'Feria', collide: null, ring: { count: 2, radius: 1.5, post: 0.12 }, scale: [1, 1], spacing: 4 },
  'game-floor': { label: 'Piso de tablero', category: 'Feria', collide: null, floor: { radius: 4.4, height: 0.025 }, scale: [1, 1], spacing: 9 },
  balloons: { label: 'Globos', category: 'Feria', collide: 0.15, scale: [0.9, 1.1], spacing: 1.5 },
  dice: { label: 'Dado gigante', category: 'Feria', collide: 0.4, scale: [0.8, 1.2], spacing: 1.2 },

  // El bosque grande (docs/bosque.md).
  'mushroom-giant': { label: 'Hongo gigante', category: 'Árboles', collide: 0.32, scale: [0.85, 1.3], spacing: 3 },
  'tree-old': { label: 'Árbol viejo (el más grande)', category: 'Árboles', collide: 1.5, scale: [0.95, 1.1], spacing: 12 },
  // Su choque es una caja a lo largo (ver worldCollision), no este círculo.
  'fallen-log': { label: 'Tronco caído', category: 'Árboles', collide: 0.6, scale: [0.9, 1.1], spacing: 8 },
  // Sus choques son las paredes y la caja de la cama (ver worldCollision), no este círculo.
  cottage: { label: 'Casita (se entra)', category: 'Estructuras', collide: null, scale: [1, 1], spacing: 12 },
  bed: { label: 'Cama (se acuestan)', category: 'Estructuras', collide: null, scale: [1, 1], spacing: 3 },
  mailbox: { label: 'Buzón de las cartas', category: 'Estructuras', collide: 0.15, scale: [1, 1], spacing: 2 },
  chest: { label: 'Cofre de las notitas', category: 'Estructuras', collide: 0.45, scale: [1, 1], spacing: 2 },
};

export const ASSET_TYPES = Object.keys(CATALOG) as AssetType[];

// Nenúfares flotan sobre el agua.
// Lo que flota va a la altura del agua (que ahora está hundida, JU-88: ver river.ts WATER_LEVEL = −0.2).
export const ASSET_ELEVATION: Partial<Record<AssetType, number>> = { lily: -0.18, rowboat: -0.22, 'stepping-stone': 0.02 };
