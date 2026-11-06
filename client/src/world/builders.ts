import type { BufferGeometry } from 'three';
import { createRandom, type Random } from '@shared/random.ts';
import { VARIANTS } from '@shared/world/catalog.ts';
import type { AssetType } from '@shared/world/types.ts';
import { bed, chest, cottage, cottageGlow, mailbox } from '../garden/cottage';
import { fallenLog, mushroomGiant, treeOld } from '../garden/forest';
import { bench, blossomTree, bush, flower, grassTuft, lanternLight, lanternPost, lilyPad, pineTree, reeds, rock, roundTree } from '../garden/assets';
import {
  birdbath,
  candles,
  candlesGlow,
  cypress,
  fence,
  fern,
  fountain,
  gazebo,
  glorieta,
  glorietaGlow,
  glorietaHalos,
  grandFountain,
  hookLantern,
  hookLanternGlow,
  hookLanternHalo,
  grandFountainGlow,
  GRAND_FOUNTAIN,
  hedge,
  hedgeArch,
  lavender,
  paperLantern,
  paperLanternGlow,
  pedestal,
  pergola,
  picnicBlanket,
  picnicTable,
  pier,
  rosebush,
  rowboat,
  steppingStone,
  stringLightHalos,
  stringLights,
  stringLightsGlow,
  swing,
  topiary,
  willow,
} from '../garden/park';
import { balloons, bunting, buntingGlow, buntingHalos, dice, fairArch, fairArchGlow, fairArchHalos, fairBooth, fairBoothGlow, fairBoothHalos, gameFloor } from '../garden/fair';

type Builder = {
  build: (random: Random, variant: number) => BufferGeometry;
  // Hojas planas que se ven por los dos lados.
  thin?: boolean;
  // Partes que brillan sin recibir luz (la llama, el foco).
  glow?: () => BufferGeometry;
  // Partes que brillan sin recibir luz (la llama, el foco), y dónde va su halo suave. Los mismos
  // puntos sirven, sin usarse, para una luz real (`WorldLights.tsx`, deshabilitada por ahora).
  halos?: () => [number, number, number][];
};

// Cómo se construye cada tipo de asset.
export const BUILDERS: Record<AssetType, Builder> = {
  'tree-round': { build: roundTree },
  'tree-pine': { build: pineTree },
  'tree-blossom': { build: blossomTree },
  bush: { build: (r) => bush(r, false) },
  'bush-flowering': { build: (r) => bush(r, true) },
  rock: { build: rock },
  grass: { build: grassTuft, thin: true },
  reeds: { build: reeds, thin: true },
  lily: { build: (r, v) => lilyPad(r, v === VARIANTS - 1), thin: true },
  'flower-rose': { build: (r) => flower(r, 'rose'), thin: true },
  'flower-candle': { build: (r) => flower(r, 'candle'), thin: true },
  'flower-pink': { build: (r) => flower(r, 'pink'), thin: true },
  'flower-lavender': { build: (r) => flower(r, 'lavender'), thin: true },
  'flower-wine': { build: (r) => flower(r, 'wine'), thin: true },
  bench: { build: bench },
  lantern: { build: lanternPost, glow: lanternLight, halos: () => [[0, 1.4, 0]] },

  // Repertorio de parque.
  willow: { build: willow },
  cypress: { build: cypress },
  topiary: { build: topiary },
  lavender: { build: lavender, thin: true },
  rosebush: { build: rosebush },
  fern: { build: fern, thin: true },
  hedge: { build: hedge },
  'hedge-arch': { build: hedgeArch },
  fountain: { build: fountain },
  gazebo: { build: gazebo },
  pergola: { build: pergola },
  'picnic-table': { build: picnicTable },
  swing: { build: swing },
  fence: { build: fence },
  pier: { build: pier },
  rowboat: { build: rowboat },
  'stepping-stone': { build: steppingStone },
  pedestal: { build: pedestal },
  birdbath: { build: birdbath },
  glorieta: { build: glorieta, glow: glorietaGlow, halos: glorietaHalos },
  'hook-lantern': { build: hookLantern, glow: hookLanternGlow, halos: hookLanternHalo },
  'grand-fountain': { build: grandFountain, glow: grandFountainGlow, halos: () => GRAND_FOUNTAIN.lights.map(([x, y, z]) => [x, y + 0.08, z]) },
  'picnic-blanket': { build: picnicBlanket },
  'paper-lantern': { build: paperLantern, glow: paperLanternGlow, halos: () => [[0, 1.32, 0]] },
  'string-lights': { build: stringLights, glow: stringLightsGlow, halos: stringLightHalos },
  candles: { build: candles, glow: candlesGlow, halos: () => [[0, 0.3, 0]] },
  bunting: { build: bunting, thin: true, glow: buntingGlow, halos: buntingHalos },
  'fair-booth': { build: fairBooth, thin: true, glow: fairBoothGlow, halos: fairBoothHalos },
  'fair-arch': { build: fairArch, thin: true, glow: fairArchGlow, halos: fairArchHalos },
  'game-floor': { build: gameFloor },
  balloons: { build: balloons },
  dice: { build: dice },
  'mushroom-giant': { build: mushroomGiant },
  'tree-old': { build: (random) => treeOld(random) },
  'fallen-log': { build: (random) => fallenLog(random) },
  // De los dos lados: desde adentro se ve el techo por debajo.
  cottage: { build: (random) => cottage(random), thin: true, glow: cottageGlow },
  bed: { build: (random) => bed(random) },
  mailbox: { build: (random) => mailbox(random) },
  chest: { build: (random) => chest(random) },
};

const cache = new Map<string, BufferGeometry>();

// Las variantes salen de una semilla por tipo: el mismo mundo se ve igual en cualquier teléfono y en el editor.
// Se comparten entre montajes; nunca se descartan (son pocas y pequeñas).
export function assetGeometry(type: AssetType, variant: number) {
  const key = `${type}:${variant}`;
  let geometry = cache.get(key);
  if (!geometry) {
    const random = createRandom(`asset:${type}:${variant}`);
    geometry = BUILDERS[type].build(random, variant);
    cache.set(key, geometry);
  }
  return geometry;
}
