import { useCallback, useRef, useState } from 'react';
import { CATALOG, VARIANTS } from '@shared/world/catalog.ts';
import { newId, type AssetType, type Item, type WorldDoc, type Zone } from '@shared/world/types.ts';

export type ItemRef = { type: AssetType; id: string };

export type Selection =
  | { kind: 'items'; refs: ItemRef[] }
  | { kind: 'zone'; id: string }
  | { kind: 'pond'; id: string }
  | { kind: 'path'; id: string; point: number | null }
  | { kind: 'spawn' }
  | null;

export type Tool = 'select' | 'place' | 'paint' | 'erase' | 'path' | 'pond' | 'zone' | 'spawn';

const HISTORY_LIMIT = 150;

type History = { doc: WorldDoc; past: WorldDoc[]; future: WorldDoc[] };

/**
 * El documento que se edita, con deshacer y rehacer. Los cambios continuos (arrastrar, pintar) se aplican
 * al instante sin llenar el historial y se confirman como un solo paso al soltar.
 */
export function useEditorDoc(initial: WorldDoc) {
  const [history, setHistory] = useState<History>({ doc: initial, past: [], future: [] });
  const gestureBase = useRef<WorldDoc | null>(null);

  const change = useCallback((recipe: (doc: WorldDoc) => WorldDoc, options: { gesture?: boolean } = {}) => {
    setHistory((h) => {
      const next = recipe(h.doc);
      if (next === h.doc) return h;
      if (options.gesture) {
        gestureBase.current ??= h.doc;
        return { ...h, doc: next };
      }
      return { doc: next, past: [...h.past, h.doc].slice(-HISTORY_LIMIT), future: [] };
    });
  }, []);

  const endGesture = useCallback(() => {
    const base = gestureBase.current;
    gestureBase.current = null;
    if (!base) return;
    setHistory((h) => (base === h.doc ? h : { doc: h.doc, past: [...h.past, base].slice(-HISTORY_LIMIT), future: [] }));
  }, []);

  const undo = useCallback(() => {
    setHistory((h) => (h.past.length === 0 ? h : { doc: h.past[h.past.length - 1], past: h.past.slice(0, -1), future: [h.doc, ...h.future] }));
  }, []);

  const redo = useCallback(() => {
    setHistory((h) => (h.future.length === 0 ? h : { doc: h.future[0], past: [...h.past, h.doc], future: h.future.slice(1) }));
  }, []);

  // El servidor asigna la versión al guardar; no es un cambio para deshacer.
  const setRevision = useCallback((revision: number, updatedAt: number) => {
    setHistory((h) => ({ ...h, doc: { ...h.doc, revision, updatedAt } }));
  }, []);

  return { doc: history.doc, canUndo: history.past.length > 0, canRedo: history.future.length > 0, change, endGesture, undo, redo, setRevision };
}

export type DocChange = ReturnType<typeof useEditorDoc>['change'];

// ——— Operaciones puras sobre el documento ———

const round = (value: number) => Math.round(value * 100) / 100;

export function withItems(doc: WorldDoc, type: AssetType, update: (items: Item[]) => Item[]): WorldDoc {
  return { ...doc, objects: { ...doc.objects, [type]: update(doc.objects[type] ?? []) } };
}

// Aplica `update` a los objetos elegidos, tipo por tipo.
export function updateItems(doc: WorldDoc, refs: ItemRef[], update: (item: Item) => Item): WorldDoc {
  let next = doc;
  for (const type of new Set(refs.map((r) => r.type))) {
    const ids = new Set(refs.filter((r) => r.type === type).map((r) => r.id));
    next = withItems(next, type, (items) => items.map((item) => (ids.has(item.id) ? update(item) : item)));
  }
  return next;
}

export function removeItems(doc: WorldDoc, refs: ItemRef[]): WorldDoc {
  let next = doc;
  for (const type of new Set(refs.map((r) => r.type))) {
    const ids = new Set(refs.filter((r) => r.type === type).map((r) => r.id));
    next = withItems(next, type, (items) => items.filter((item) => !ids.has(item.id)));
  }
  return next;
}

export function findItem(doc: WorldDoc, ref: ItemRef) {
  return doc.objects[ref.type]?.find((item) => item.id === ref.id) ?? null;
}

export function createItem(type: AssetType, x: number, z: number, options: { randomRotation: boolean; sizeFactor: number; rotation?: number }): Item {
  const [min, max] = CATALOG[type].scale;
  return {
    id: newId(),
    x: round(x),
    z: round(z),
    r: round(options.randomRotation ? Math.random() * Math.PI * 2 : (options.rotation ?? 0)),
    s: round((min + Math.random() * (max - min)) * options.sizeFactor),
    v: Math.floor(Math.random() * VARIANTS),
  };
}

export const placed = (x: number, z: number) => ({ x: round(x), z: round(z) });

export function updateZone(doc: WorldDoc, id: string, update: (zone: Zone) => Zone): WorldDoc {
  return { ...doc, zones: doc.zones.map((zone) => (zone.id === id ? update(zone) : zone)) };
}

// Dos versiones del documento con el mismo contenido: la versión y la fecha de guardado no cuentan.
export function sameWorld(a: WorldDoc, b: WorldDoc) {
  return (
    a.objects === b.objects &&
    a.paths === b.paths &&
    a.ponds === b.ponds &&
    a.zones === b.zones &&
    a.media === b.media &&
    a.spawn === b.spawn &&
    a.atmosphere === b.atmosphere &&
    a.walkRadius === b.walkRadius
  );
}

// Bytes que ella descargará: el documento comprimido (estimado) más las fotos y sonidos que usan los eventos.
export function estimateDownload(doc: WorldDoc, referenced: { bytes: number }[]) {
  const documentBytes = JSON.stringify(doc).length * 0.25;
  return documentBytes + referenced.reduce((sum, media) => sum + media.bytes, 0);
}
