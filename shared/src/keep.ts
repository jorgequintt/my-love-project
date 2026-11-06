import type { Seat } from './protocol.ts';

/**
 * Lo que queda (SC-40 a SC-43): lo que ellos dos cambian jugando y permanece entre visitas (la casita, las flores,
 * las notitas, lo encontrado). No es el mundo del editor: es una lista de cambios que cada teléfono guarda, manda al
 * conectarse y recibe del otro. El estado es siempre el mismo resultado de aplicar todos los cambios en orden, así
 * que da igual en qué orden lleguen: los dos teléfonos y el servidor ven lo mismo.
 *
 * Reglas para juntar (SC-42):
 * - Lo que se agrega (una cosa con su nombre único) se suma: dos cosas nuevas nunca chocan.
 * - Si los dos cambiaron el mismo campo de la misma cosa, gana el cambio más reciente (por la hora, y si empatan, por
 *   quién y su nombre: el mismo resultado en todos lados). El otro queda en la lista (la historia).
 * - Quitar una cosa gana sobre los cambios anteriores a quitarla; un cambio posterior la devuelve entera (el otro la
 *   estaba usando sin saber que se quitó).
 * - Los contadores (materiales) se suman: cada cambio cuenta una vez.
 * - Lo que queda encima de otra cosa (o del mundo de Jorge) se corre al dibujarlo, no se guarda corrido.
 *
 * SC-43: cada cambio lleva la versión con que se escribió; un tipo o campo que esta versión no conoce se guarda y se
 * pasa igual (no se pierde), y simplemente no se usa.
 */

export const KEEP_VERSION = 1;

export type KeepValue = string | number | boolean | null | KeepValue[] | { [key: string]: KeepValue };

export type KeepOp =
  // Poner o cambiar campos de una cosa (la crea si no existía).
  | { op: 'set'; kind: string; key: string; fields: Record<string, KeepValue> }
  // Quitarla.
  | { op: 'remove'; kind: string; key: string }
  // Sumar (o restar) a un contador.
  | { op: 'add'; counter: string; amount: number };

export type KeepChange = KeepOp & {
  // Nombre único del cambio (lo inventa el teléfono que lo hace).
  id: string;
  // Quién y cuándo (hora del teléfono, en ms; siempre creciente en cada teléfono).
  by: Seat;
  at: number;
  v: number;
  // El orden en que lo guardó el servidor (sin él: todavía no llegó).
  seq?: number;
};

export type KeepThing = { fields: Record<string, KeepValue>; by: Seat; at: number; createdAt: number; createdBy: Seat };

export type KeepState = {
  things: Record<string, Record<string, KeepThing>>;
  counters: Record<string, number>;
};

export const emptyKeep = (): KeepState => ({ things: {}, counters: {} });

// Orden total: hora, después quién, después el nombre. Igual en todos los teléfonos.
export function compareChanges(a: KeepChange, b: KeepChange) {
  return a.at - b.at || a.by - b.by || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
}

/** El estado que dejan todos los cambios. */
export function foldKeep(changes: Iterable<KeepChange>): KeepState {
  const sorted = [...changes].sort(compareChanges);
  const state = emptyKeep();
  // Por cosa, cuándo cambió cada campo (para que un cambio viejo no pise uno nuevo) y cuándo se quitó.
  const stamps = new Map<string, Stamp>();
  for (const change of sorted) applyChange(state, stamps, change);
  return state;
}

// Por cosa: cuándo cambió cada campo, y lo que tenía cuando la quitaron (por si alguien la vuelve a usar).
type Stamp = { fields: Record<string, number>; removed: KeepThing | null };

function applyChange(state: KeepState, stamps: Map<string, Stamp>, change: KeepChange) {
  if (change.op === 'add') {
    if (typeof change.counter !== 'string' || !Number.isFinite(change.amount)) return;
    state.counters[change.counter] = (state.counters[change.counter] ?? 0) + change.amount;
    return;
  }
  if (typeof change.kind !== 'string' || typeof change.key !== 'string') return;
  const kind = (state.things[change.kind] ??= {});
  const stampKey = `${change.kind}/${change.key}`;
  let stamp = stamps.get(stampKey);
  if (!stamp) stamps.set(stampKey, (stamp = { fields: {}, removed: null }));
  if (change.op === 'remove') {
    if (kind[change.key]) stamp.removed = kind[change.key];
    delete kind[change.key];
    return;
  }
  if (change.op !== 'set' || typeof change.fields !== 'object' || change.fields === null) return;
  // Cambiarla después de que la quitaron (el otro la movió sin saber, sin conexión): vuelve entera, con el cambio.
  let thing = kind[change.key];
  if (!thing && stamp.removed) {
    thing = stamp.removed;
    stamp.removed = null;
    kind[change.key] = thing;
  }
  if (!thing) {
    thing = { fields: {}, by: change.by, at: change.at, createdAt: change.at, createdBy: change.by };
    kind[change.key] = thing;
  }
  for (const [field, value] of Object.entries(change.fields)) {
    if ((stamp.fields[field] ?? -Infinity) > change.at) continue;
    stamp.fields[field] = change.at;
    thing.fields[field] = value;
  }
  thing.by = change.by;
  thing.at = change.at;
}

// Lo que el servidor acepta de un cambio: forma correcta y tamaño razonable (un cambio de más de 16 KB no es un
// cambio de la casita; las notas de voz van aparte, como archivos).
export const MAX_CHANGE_BYTES = 16_000;

export function isKeepChange(value: unknown): value is KeepChange {
  if (typeof value !== 'object' || value === null) return false;
  const c = value as Record<string, unknown>;
  if (typeof c.id !== 'string' || c.id.length === 0 || c.id.length > 80) return false;
  if (c.by !== 0 && c.by !== 1) return false;
  if (typeof c.at !== 'number' || !Number.isFinite(c.at)) return false;
  if (typeof c.v !== 'number') return false;
  if (c.op === 'add') return typeof c.counter === 'string' && typeof c.amount === 'number' && Number.isFinite(c.amount);
  if (typeof c.kind !== 'string' || typeof c.key !== 'string') return false;
  if (c.op === 'remove') return true;
  // Un tipo de cambio de una versión más nueva del juego: se acepta y se guarda (SC-43), aunque esta no lo aplique.
  if (c.op !== 'set') return typeof c.op === 'string' && c.v > KEEP_VERSION;
  return typeof c.fields === 'object' && c.fields !== null && !Array.isArray(c.fields);
}

/** Un nombre único para un cambio o una cosa nueva. */
export function keepId(prefix = '') {
  const random = Math.random().toString(36).slice(2, 10);
  return `${prefix}${Date.now().toString(36)}${random}`;
}
