import { BufferGeometry, InstancedBufferAttribute } from 'three';
import type { AssetType, Item } from '@shared/world/types.ts';
import { GARDEN_COLORS } from '../garden/assets';
import { PALETTE } from '../ui/theme';

/**
 * El bosque que reacciona (segunda visita): árboles, arbustos, flores y pasto se mecen cuando alguien pasa cerca. Cada
 * copia lleva su propio balanceo (`aSway`: cuánto, qué tan rápido, desfase) y el shader de los objetos del jardín
 * (`fading` en WorldScene) dobla los vértices según su altura. Las capas se anotan aquí al construirse; quien las mueve
 * es `ReactiveForest` (solo en la experiencia, no en el editor).
 */

export type Reaction = {
  // Hasta dónde llega el roce (m, más el tamaño de la copia por `reachPerSize`).
  reach: number;
  reachPerSize: number;
  // Cuánto se dobla la punta con el roce más fuerte (m) y qué tan rápido oscila (rad/s).
  sway: number;
  speed: number;
  // Cuánto se mece al pasar caminando (0–1); corriendo, todo.
  walk: number;
  // Qué suelta al sacudirlo corriendo (pétalos u hojas), de qué colores y desde qué altura (en tamaños).
  drops?: { colors: string[]; height: number; spread: number; count: number };
  // Las flores brillan al atravesarlas.
  sparkle?: string;
};

// *borrador* todos los números.
const TREE = { reach: 0.9, reachPerSize: 0.5, sway: 0.22, speed: 5, walk: 0.3 };
const leaves = { colors: [GARDEN_COLORS.foliageLight, GARDEN_COLORS.grassTip, GARDEN_COLORS.foliage], height: 5, spread: 1.8, count: 10 };
const blossoms = { colors: [GARDEN_COLORS.blossom, GARDEN_COLORS.blossomLight, GARDEN_COLORS.blossomDeep], height: 3.6, spread: 1.8, count: 18 };
const FLOWER = { reach: 0.5, reachPerSize: 0, sway: 0.1, speed: 11, walk: 1 };
const BUSH = { reach: 0.6, reachPerSize: 0.5, sway: 0.12, speed: 9, walk: 0.7 };

export const REACTIONS: Partial<Record<AssetType, Reaction>> = {
  'tree-round': { ...TREE, drops: leaves },
  'tree-blossom': { ...TREE, drops: blossoms },
  'tree-pine': { ...TREE, sway: 0.16 },
  willow: { ...TREE, drops: { ...leaves, height: 3 } },
  cypress: { ...TREE, sway: 0.14 },
  bush: BUSH,
  'bush-flowering': { ...BUSH, drops: { ...blossoms, height: 0.8, spread: 0.6, count: 7 } },
  rosebush: { ...BUSH, drops: { colors: [PALETTE.rose, PALETTE.wine], height: 0.8, spread: 0.6, count: 6 } },
  fern: BUSH,
  'tree-old': { ...TREE, reach: 1.9, sway: 0.12, speed: 3.5, drops: { ...leaves, height: 6.5, spread: 3.2, count: 16 } },
  'mushroom-giant': { reach: 0.9, reachPerSize: 0.3, sway: 0.1, speed: 7, walk: 0.5 },
  lavender: { ...FLOWER, sparkle: '#c7b4ea' },
  grass: { reach: 0.45, reachPerSize: 0, sway: 0.09, speed: 12, walk: 1 },
  'flower-rose': { ...FLOWER, sparkle: PALETTE.rose },
  'flower-candle': { ...FLOWER, sparkle: PALETTE.candle },
  'flower-pink': { ...FLOWER, sparkle: PALETTE.pink },
  'flower-lavender': { ...FLOWER, sparkle: '#c7b4ea' },
  'flower-wine': { ...FLOWER, sparkle: '#e58fb0' },
};

// El reloj del balanceo: lo adelanta ReactiveForest.
export const swayTime = { value: 0 };

// Una capa (una variante de un tipo) que se puede mecer: sus copias y el balanceo de cada una.
export type ReactiveLayer = {
  type: AssetType;
  reaction: Reaction;
  items: Item[];
  // Alto de la geometría sin escalar (para pasar de metros en la punta a «por unidad de altura»).
  height: number;
  attribute: InstancedBufferAttribute;
  // Cuánto se mece cada copia ahora (0–1), y cuándo soltó algo por última vez (s).
  energy: Float32Array;
  lastDrop: Float32Array;
  // Dónde queda la parcela (centro y radio, m) y si alguna copia se está meciendo: lejos de ellos y quieta, no se mira.
  center: { x: number; z: number };
  radius: number;
  awake: boolean;
};

export const reactiveLayers = new Set<ReactiveLayer>();

/**
 * Una geometría para la capa con su atributo de balanceo. Comparte posiciones, normales y colores con la de siempre
 * (que usan otras capas y minijuegos), así no se duplica memoria; solo el atributo es propio.
 */
export function reactiveGeometry(type: AssetType, source: BufferGeometry, items: Item[]) {
  const reaction = REACTIONS[type];
  if (!reaction || items.length === 0) return null;
  const geometry = new BufferGeometry();
  geometry.index = source.index;
  for (const [name, attribute] of Object.entries(source.attributes)) geometry.setAttribute(name, attribute);
  if (!source.boundingBox) source.computeBoundingBox();
  const height = Math.max(0.05, source.boundingBox!.max.y);
  const data = new Float32Array(items.length * 3);
  items.forEach((item, i) => {
    // Cada copia con su ritmo y su desfase, para que no se mezan todas iguales.
    const h = Math.abs(Math.sin(item.x * 12.9898 + item.z * 78.233) * 43758.5453) % 1;
    data[i * 3 + 1] = reaction.speed * (0.85 + 0.3 * h);
    data[i * 3 + 2] = h * Math.PI * 2;
  });
  const attribute = new InstancedBufferAttribute(data, 3);
  geometry.setAttribute('aSway', attribute);
  const layer: ReactiveLayer = {
    type,
    reaction,
    items,
    height,
    attribute,
    energy: new Float32Array(items.length),
    lastDrop: new Float32Array(items.length).fill(-100),
    ...bounds(items, reaction),
    awake: false,
  };
  return { geometry, layer };
}

function bounds(items: Item[], reaction: Reaction) {
  const x = items.reduce((sum, item) => sum + item.x, 0) / items.length;
  const z = items.reduce((sum, item) => sum + item.z, 0) / items.length;
  const radius = Math.max(...items.map((item) => Math.hypot(item.x - x, item.z - z) + reaction.reach + reaction.reachPerSize * item.s));
  return { center: { x, z }, radius };
}

// Escrito por el shader: cuánto se dobla por unidad de altura sin escalar, para que la punta llegue a `sway` m.
export function setSway(layer: ReactiveLayer, i: number, energy: number) {
  const item = layer.items[i];
  (layer.attribute.array as Float32Array)[i * 3] = (energy * layer.reaction.sway) / (layer.height * item.s);
}
