import { FEATURES } from '@shared/features.ts';
import type { KeepThing } from '@shared/keep.ts';
import { BED_AT, BED as BED_SIZE, COTTAGE } from '@shared/world/cottage.ts';
import { furnitureEntry } from './furniture';

/**
 * Dónde se dibuja cada mueble (SC-42): donde lo dejaron, pero si dos quedan encimados (por ejemplo, los dos pusieron
 * algo en el mismo rincón sin conexión) el más nuevo se corre un poco. Lo guardado no cambia: solo cómo se ve. Todo en
 * el espacio de la casa (la puerta hacia +z), dentro del cuarto.
 */
export type Placed = { key: string; item: string; x: number; z: number; r: number; footprint: number };

const MARGIN = 0.35;
// La cama (fija, de la casita) ocupa su rincón: nada se dibuja encima.
const BED = { ...BED_AT, halfX: BED_SIZE.width / 2 + 0.15, halfZ: BED_SIZE.length / 2 + 0.15 };

export function decorLayout(things: Record<string, KeepThing>): Placed[] {
  const halfW = COTTAGE.width / 2 - COTTAGE.wall - MARGIN;
  const halfD = COTTAGE.depth / 2 - COTTAGE.wall - MARGIN;
  const list = Object.entries(things)
    .map(([key, thing]) => {
      const item = String(thing.fields.item ?? '');
      if (!FEATURES.decoration && item === 'sillon') return null;
      const entry = furnitureEntry(item);
      return entry
        ? { key, item, x: Number(thing.fields.x) || 0, z: Number(thing.fields.z) || 0, r: Number(thing.fields.r) || 0, footprint: entry.footprint, createdAt: thing.createdAt }
        : null;
    })
    .filter((p): p is Placed & { createdAt: number } => p !== null)
    .sort((a, b) => a.createdAt - b.createdAt || (a.key < b.key ? -1 : 1));
  const placed: Placed[] = [];
  for (const p of list) {
    let { x, z } = p;
    for (let pass = 0; pass < 4; pass++) {
      for (const other of placed) {
        const dx = x - other.x;
        const dz = z - other.z;
        const d = Math.hypot(dx, dz);
        const need = (other.footprint + p.footprint) * 0.8;
        if (d >= need) continue;
        // Encimados: se corre hacia afuera del otro (o hacia la puerta, si están en el mismo punto).
        const ux = d > 1e-3 ? dx / d : 0;
        const uz = d > 1e-3 ? dz / d : 1;
        x = other.x + ux * need;
        z = other.z + uz * need;
      }
      // Fuera de la cama.
      if (Math.abs(x - BED.x) < BED.halfX + p.footprint && Math.abs(z - BED.z) < BED.halfZ + p.footprint) z = BED.z + BED.halfZ + p.footprint;
      x = Math.max(-halfW, Math.min(halfW, x));
      z = Math.max(-halfD, Math.min(halfD, z));
    }
    placed.push({ key: p.key, item: p.item, x, z, r: p.r, footprint: p.footprint });
  }
  return placed;
}
