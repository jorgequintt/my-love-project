import { KEEP_VERSION, emptyKeep, foldKeep, keepId, type KeepChange, type KeepOp, type KeepState, type KeepValue } from '@shared/keep.ts';
import type { Seat } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';

/**
 * Lo que queda, en este teléfono (SC-40 a SC-43). Guarda la lista completa de cambios (los de los dos) en IndexedDB,
 * para jugar sin conexión. Al conectarse manda lo que hizo sin mandar y recibe lo que le falta; con conexión, cada
 * cambio sale apenas se hace. El estado se recalcula de la lista (`foldKeep`), así que el orden de llegada no importa.
 */
export class KeepStore {
  state: KeepState = emptyKeep();
  // Cambia con cada novedad (para useSyncExternalStore).
  version = 0;
  loaded = false;

  private readonly changes = new Map<string, KeepChange>();
  // El último número de la lista del servidor que este teléfono ya tiene.
  private seq = 0;
  private lastAt = 0;
  private readonly listeners = new Set<() => void>();
  private saveTimer: number | null = null;

  constructor(
    private readonly room: string,
    private readonly seat: Seat,
    private readonly net: Connection,
  ) {
    void this.load();
  }

  /** Escucha la conexión (desde un efecto de React: se puede soltar y volver a tomar). */
  attach() {
    const off = this.net.onMessage((message) => {
      if (message.type === 'welcome') this.sync();
      else if (message.type === 'keepChanges') this.receive(message.changes, message.seq);
    });
    if (this.net.status === 'online') this.sync();
    return off;
  }

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => void this.listeners.delete(listener);
  };

  getVersion = () => this.version;

  /** Lo de un tipo (muebles, pinturas, notitas…), por nombre. */
  all(kind: string) {
    return this.state.things[kind] ?? {};
  }

  get(kind: string, key: string) {
    return this.state.things[kind]?.[key] ?? null;
  }

  counter(name: string) {
    return this.state.counters[name] ?? 0;
  }

  /** Cuántos cambios hay, y cuántos de este teléfono todavía no llegaron al servidor. */
  get stats() {
    let unsent = 0;
    for (const change of this.changes.values()) if (change.seq === undefined) unsent++;
    return { total: this.changes.size, unsent, seq: this.seq };
  }

  /** Los cambios de alguien desde una hora (para el resumen de «mientras no estabas», SC-70). */
  changesSince(at: number, by: Seat) {
    return [...this.changes.values()].filter((change) => change.by === by && change.at > at);
  }

  set(kind: string, key: string, fields: Record<string, KeepValue>) {
    this.make({ op: 'set', kind, key, fields });
  }

  remove(kind: string, key: string) {
    this.make({ op: 'remove', kind, key });
  }

  add(counter: string, amount: number) {
    this.make({ op: 'add', counter, amount });
  }

  /** Un nombre nuevo para una cosa (un mueble, una notita). */
  newKey(prefix = '') {
    return keepId(prefix);
  }

  private make(op: KeepOp) {
    // La hora de este teléfono, pero siempre creciente (aunque el reloj vaya para atrás).
    const at = Math.max(Date.now(), this.lastAt + 1);
    this.lastAt = at;
    const change = { ...op, id: keepId(`${this.seat}`), by: this.seat, at, v: KEEP_VERSION } as KeepChange;
    this.changes.set(change.id, change);
    this.refold();
    if (!this.net.solo) this.net.send({ type: 'keep', changes: [change] });
  }

  // Al conectarse: lo que falta, en los dos sentidos.
  private sync() {
    if (!this.loaded) return;
    const unsent = [...this.changes.values()].filter((change) => change.seq === undefined && change.by === this.seat);
    this.net.send({ type: 'keepSync', since: this.seq, changes: unsent });
  }

  private receive(changes: KeepChange[], seq: number) {
    // El servidor tiene menos de lo que este teléfono ya recibió de él: perdió su lista (una mudanza, un respaldo
    // viejo). Se le reenvía todo lo que hay aquí, de los dos, para que nada se pierda.
    if (seq < this.seq) {
      this.seq = 0;
      const all = [...this.changes.values()].map(({ seq: _seq, ...change }) => change as KeepChange);
      for (const change of all) this.changes.set(change.id, change);
      this.net.send({ type: 'keepSync', since: 0, changes: all, restore: true });
      return;
    }
    for (const change of changes) {
      // Lo propio vuelve con su número: ya llegó. Lo del otro se suma.
      this.changes.set(change.id, change);
      if (change.by === this.seat) this.lastAt = Math.max(this.lastAt, change.at);
    }
    this.seq = Math.max(this.seq, seq);
    this.refold();
  }

  private refold() {
    this.state = foldKeep(this.changes.values());
    this.version++;
    for (const listener of this.listeners) listener();
    this.scheduleSave();
  }

  private async load() {
    const saved = await readSaved(this.room);
    if (saved) {
      // Lo hecho antes de terminar de leer (raro) queda encima de lo guardado.
      for (const change of saved.changes) if (!this.changes.has(change.id)) this.changes.set(change.id, change);
      this.seq = Math.max(this.seq, saved.seq);
      for (const change of this.changes.values()) if (change.by === this.seat) this.lastAt = Math.max(this.lastAt, change.at);
    }
    this.loaded = true;
    this.refold();
    if (this.net.status === 'online') this.sync();
  }

  private scheduleSave() {
    if (!this.loaded || this.saveTimer !== null) return;
    this.saveTimer = window.setTimeout(() => {
      this.saveTimer = null;
      void writeSaved(this.room, { changes: [...this.changes.values()], seq: this.seq });
    }, 300);
  }
}

// ——— IndexedDB: una sola tabla, un registro por sala ———

type Saved = { changes: KeepChange[]; seq: number };
const DB = 'nuestra-casita';
const STORE = 'keep';

// Una sola conexión para toda la sesión.
let opened: Promise<IDBDatabase | null> | null = null;
function open(): Promise<IDBDatabase | null> {
  return (opened ??= openDb());
}

function openDb(): Promise<IDBDatabase | null> {
  return new Promise((resolve) => {
    try {
      const request = indexedDB.open(DB, 1);
      request.onupgradeneeded = () => request.result.createObjectStore(STORE);
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      // Sin IndexedDB (ventana privada): se juega igual, sin guardar en el teléfono.
      resolve(null);
    }
  });
}

async function readSaved(room: string): Promise<Saved | null> {
  const db = await open();
  if (!db) return null;
  return new Promise((resolve) => {
    const request = db.transaction(STORE).objectStore(STORE).get(room);
    request.onsuccess = () => resolve((request.result as Saved | undefined) ?? null);
    request.onerror = () => resolve(null);
  });
}

async function writeSaved(room: string, saved: Saved) {
  const db = await open();
  if (!db) return;
  await new Promise<void>((resolve) => {
    const transaction = db.transaction(STORE, 'readwrite');
    transaction.objectStore(STORE).put(saved, room);
    transaction.oncomplete = () => resolve();
    transaction.onerror = () => resolve();
  });
}
