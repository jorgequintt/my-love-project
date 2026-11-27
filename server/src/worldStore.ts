import { cabinLayout } from '../../shared/src/world/cabinLayout.ts';
import { createHash } from 'node:crypto';
import { existsSync, mkdirSync, readdirSync, readFileSync, renameSync, rmSync, writeFileSync } from 'node:fs';
import { WORLD_FORMAT, type MediaRef, type WorldDoc } from '../../shared/src/world/types.ts';
import { worldFromGarden } from '../../shared/src/world/world.ts';
import { DATA_DIR } from './dataDir.ts';

// El mundo que Jorge edita vive en el servidor, con un historial para poder volver atrás.
const WORLD_FILE = new URL('world.json', DATA_DIR);
const HISTORY_DIR = new URL('world-history/', DATA_DIR);
const MEDIA_DIR = new URL('media/', DATA_DIR);
const HISTORY_KEEP = 60;
export const MEDIA_MAX_BYTES = 15 * 1024 * 1024;

export const MEDIA_TYPES: Record<string, { ext: string; kind: MediaRef['kind'] }> = {
  'image/jpeg': { ext: 'jpg', kind: 'image' },
  'image/png': { ext: 'png', kind: 'image' },
  'image/webp': { ext: 'webp', kind: 'image' },
  'audio/mpeg': { ext: 'mp3', kind: 'audio' },
  'audio/mp4': { ext: 'm4a', kind: 'audio' },
  'audio/x-m4a': { ext: 'm4a', kind: 'audio' },
  'audio/aac': { ext: 'aac', kind: 'audio' },
  'audio/wav': { ext: 'wav', kind: 'audio' },
  'audio/x-wav': { ext: 'wav', kind: 'audio' },
};
const CONTENT_TYPE_BY_EXT = Object.fromEntries(Object.entries(MEDIA_TYPES).map(([type, { ext }]) => [ext, type]));

let current: WorldDoc | null = null;
const listeners = new Set<(doc: WorldDoc) => void>();

export function getWorld(): WorldDoc {
  if (current) return current;
  if (existsSync(WORLD_FILE)) {
    current = JSON.parse(readFileSync(WORLD_FILE, 'utf8')) as WorldDoc;
  } else {
    // Sin mundo guardado todavía: el jardín generado es el punto de partida.
    current = worldFromGarden();
  }
  current = cabinLayout(current);
  return current;
}

export function onWorldChange(listener: (doc: WorldDoc) => void) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

// Validación mínima: la forma general del documento. El editor es de confianza (solo Él puede guardar).
function looksLikeWorld(value: unknown): value is WorldDoc {
  const doc = value as WorldDoc;
  return (
    typeof doc === 'object' &&
    doc !== null &&
    doc.format === WORLD_FORMAT &&
    typeof doc.objects === 'object' &&
    Array.isArray(doc.paths) &&
    Array.isArray(doc.ponds) &&
    Array.isArray(doc.zones) &&
    Array.isArray(doc.media) &&
    typeof doc.spawn?.x === 'number' &&
    typeof doc.atmosphere === 'object'
  );
}

export function saveWorld(value: unknown, baseRevision: number | null): { ok: true; doc: WorldDoc } | { ok: false; error: string; status: number } {
  if (!looksLikeWorld(value)) return { ok: false, error: 'El documento del mundo no es válido.', status: 400 };
  const previous = getWorld();
  // Si el mundo cambió desde que el editor lo cargó (otra pestaña), no se pisa.
  if (baseRevision !== null && baseRevision !== previous.revision) {
    return { ok: false, error: `El mundo cambió en otro lugar (versión ${previous.revision}). Recarga el editor.`, status: 409 };
  }
  const doc: WorldDoc = { ...value, revision: previous.revision + 1, updatedAt: Date.now() };
  mkdirSync(HISTORY_DIR, { recursive: true });
  if (existsSync(WORLD_FILE)) {
    writeFileSync(new URL(`${String(previous.revision).padStart(6, '0')}.json`, HISTORY_DIR), readFileSync(WORLD_FILE));
    const snapshots = readdirSync(HISTORY_DIR).sort();
    for (const old of snapshots.slice(0, Math.max(0, snapshots.length - HISTORY_KEEP))) rmSync(new URL(old, HISTORY_DIR));
  }
  // Escritura atómica: nunca queda un mundo a medio escribir.
  const temporary = new URL('world.json.tmp', DATA_DIR);
  writeFileSync(temporary, JSON.stringify(doc));
  renameSync(temporary, WORLD_FILE);
  current = doc;
  for (const listener of listeners) listener(doc);
  return { ok: true, doc };
}

export function saveMedia(data: Buffer, contentType: string, name: string): MediaRef | null {
  const type = MEDIA_TYPES[contentType.split(';')[0].trim()];
  if (!type) return null;
  const hash = createHash('sha256').update(data).digest('hex').slice(0, 24);
  const id = `${hash}.${type.ext}`;
  mkdirSync(MEDIA_DIR, { recursive: true });
  const file = new URL(id, MEDIA_DIR);
  if (!existsSync(file)) writeFileSync(file, data);
  return { id, name: name.slice(0, 120), kind: type.kind, bytes: data.length };
}

export function readMedia(id: string): { data: Buffer; contentType: string } | null {
  if (!/^[a-f0-9]{24}\.[a-z0-9]{2,4}$/.test(id)) return null;
  const file = new URL(id, MEDIA_DIR);
  if (!existsSync(file)) return null;
  return { data: readFileSync(file), contentType: CONTENT_TYPE_BY_EXT[id.split('.')[1]] ?? 'application/octet-stream' };
}
