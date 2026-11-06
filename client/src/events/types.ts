import type { Object3D } from 'three';
import type { Zone } from '@shared/world/types.ts';
import type { MediaCache } from '../session/preload';
import type { LiveAtmosphere } from '../world/atmosphere';

// Cómo se edita cada parámetro de una acción en el editor.
export type FieldSpec =
  | { key: string; label: string; kind: 'text'; placeholder?: string }
  | { key: string; label: string; kind: 'multiline'; placeholder?: string }
  | { key: string; label: string; kind: 'number'; min: number; max: number; step: number; unit?: string }
  | { key: string; label: string; kind: 'color' }
  | { key: string; label: string; kind: 'select'; options: [value: string, label: string][] }
  | { key: string; label: string; kind: 'media'; media: 'image' | 'audio' }
  | { key: string; label: string; kind: 'toggle' };

// Capas de interfaz sobre la escena (textos, fotos). La del evento decide su contenido; el overlay la dibuja.
export type OverlayLayer =
  | { kind: 'text'; lines: string[]; style: string; position: string }
  | { kind: 'photo'; src: string; caption: string; frame: string };

export interface Overlay {
  show(layer: OverlayLayer): number;
  update(id: number, layer: OverlayLayer): void;
  hide(id: number): void;
}

// Algo que vive en la escena 3D mientras dura (pétalos, luciérnagas…). `update` devuelve false cuando terminó.
export type Effect = { object: Object3D; update(dt: number, elapsed: number): boolean; dispose(): void };

export interface Effects {
  add(effect: Effect): () => void;
}

export interface Sounds {
  play(mediaId: string, options: { volume: number; fadeIn: number; loop: boolean }): (fadeOut: number) => void;
  // Unas campanitas hechas al momento (sin archivo): para probar que el teléfono suena.
  chime(): void;
}

export type EventContext = {
  zone: Zone;
  // En qué segundo de la línea de tiempo empieza esta acción, y a qué hora (performance.now()) le tocaba empezar:
  // si se llega tarde (al recargar a mitad del baile), puede seguir desde donde iría.
  at: number;
  startedAt: number;
  atmosphere: LiveAtmosphere;
  overlay: Overlay;
  effects: Effects;
  sounds: Sounds;
  media: MediaCache;
  // Para programar pasos dentro de una acción: se cancelan solos si el evento se detiene.
  after(seconds: number, run: () => void): void;
};

export type ActionDefinition<P extends Record<string, unknown> = Record<string, unknown>> = {
  type: string;
  label: string;
  // Una frase para el editor: qué hace.
  description: string;
  fields: FieldSpec[];
  defaults: P;
  // Cuánto dura, en segundos, para dibujarla en la línea de tiempo. Infinity: queda hasta el final.
  duration(params: P): number;
  // Empieza la acción. Devuelve cómo detenerla antes de tiempo (al cerrar la experiencia).
  run(context: EventContext, params: P): () => void;
};
