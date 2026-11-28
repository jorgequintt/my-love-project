import { KEEP_VERSION, foldKeep, type KeepChange } from '@shared/keep.ts';
import type { CottageGardenStore } from '../house/CottageGarden';

/** Same merge rules as the game; lives only in memory and never touches a saved room. */
export function previewGarden(): CottageGardenStore {
  const changes: KeepChange[] = [], listeners = new Set<() => void>();
  let state = foldKeep(changes), version = 0;
  return {
    get: (kind, key) => state.things[kind]?.[key] ?? null,
    getVersion: () => version,
    subscribe: listener => { listeners.add(listener); return () => { listeners.delete(listener); }; },
    set: (kind, key, fields) => {
      changes.push({ op: 'set', kind, key, fields, by: 0, at: Date.now(), v: KEEP_VERSION, id: `preview-${++version}` });
      state = foldKeep(changes); listeners.forEach(listener => listener());
    },
  };
}
