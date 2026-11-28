import type { KeepThing, KeepValue } from '../keep.ts';
import type { Vec2 } from '../simulation.ts';
import type { Item } from './types.ts';
import { COTTAGE, SIDE_GARDEN, cottageRoom, roomLocal, toWorld } from './cottage.ts';

export const COTTAGE_GARDEN_KIND = 'jardin-casita';
export const GARDEN_GROW_MS = 20_000;
export const GARDEN_REACH = 2.4;
export const GARDEN_SEEDS = [
  { id: 'rosas', label: 'Rosas', color: '#db94ae' },
  { id: 'lavanda', label: 'Lavanda', color: '#aa94bf' },
  { id: 'margaritas', label: 'Margaritas', color: '#f1dfbc' },
] as const;
export type GardenSeed = typeof GARDEN_SEEDS[number]['id'];
export type GardenStage = 'empty' | 'seeded' | 'growing' | 'bloom';
export function gardenKey(house: Pick<Item, 'id'>, plot: number) { return `${house.id}:parcela:${plot}`; }
export function gardenPlot(house: Item, plot: number) { return toWorld(house, SIDE_GARDEN.x, SIDE_GARDEN.zs[plot]); }
export function validPlot(plot: number) { return Number.isInteger(plot) && plot >= 0 && plot < SIDE_GARDEN.zs.length; }
export function canReachGarden(house: Item, plot: number, pos: Vec2) {
  if (!validPlot(plot)) return false;
  const at = gardenPlot(house, plot);
  return Math.hypot(at.x - pos.x, at.z - pos.z) <= GARDEN_REACH * house.s;
}
export function inCottageGarden(house: Item, pos: Vec2) {
  const p = roomLocal(cottageRoom(house), pos.x, pos.z), x = p.lx / house.s, z = p.lz / house.s;
  return x > COTTAGE.width / 2 + .65 && x < SIDE_GARDEN.x + 1.6 && Math.abs(z) < 3.4;
}
export function gardenState(thing: KeepThing | null, now: number) {
  const fields = thing?.fields;
  const seed = GARDEN_SEEDS.find(s => s.id === fields?.seed)?.id ?? null;
  const plantedAt = typeof fields?.plantedAt === 'number' && Number.isFinite(fields.plantedAt) ? fields.plantedAt : 0;
  const wateredAt = typeof fields?.wateredAt === 'number' && Number.isFinite(fields.wateredAt) && fields.wateredAt >= plantedAt ? fields.wateredAt : 0;
  const growth = seed && wateredAt > 0 ? Math.max(0, Math.min(1, (now - wateredAt) / GARDEN_GROW_MS)) : 0;
  const stage: GardenStage = !seed ? 'empty' : wateredAt <= 0 ? 'seeded' : growth < 1 ? 'growing' : 'bloom';
  return { seed, plantedAt, wateredAt, growth, stage };
}
export function plantGarden(seed: string, now: number): Record<string, KeepValue> | null {
  return GARDEN_SEEDS.some(s => s.id === seed) && Number.isFinite(now) && now > 0 ? { seed, plantedAt: now, wateredAt: 0 } : null;
}
export function waterGarden(thing: KeepThing | null, now: number): Record<string, KeepValue> | null {
  const state = gardenState(thing, now);
  return state.stage === 'seeded' && Number.isFinite(now) && now > 0 ? { wateredAt: Math.max(now, state.plantedAt) } : null;
}
