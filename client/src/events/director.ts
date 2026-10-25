import { Group } from 'three';
import type { Zone } from '@shared/world/types.ts';
import type { MediaCache } from '../session/preload';
import type { LiveAtmosphere } from '../world/atmosphere';
import { actionDefinition, actionParams } from './registry';
import type { Effect, Effects, EventContext, Overlay, OverlayLayer, Sounds } from './types';

export type OverlayEntry = { id: number; layer: OverlayLayer; leaving: boolean };

// Lo que el overlay de React muestra. Cambia de identidad con cada cambio, para useSyncExternalStore.
export class OverlayStore implements Overlay {
  entries: OverlayEntry[] = [];
  private nextId = 1;
  private readonly listeners = new Set<() => void>();

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getEntries = () => this.entries;

  show(layer: OverlayLayer) {
    const id = this.nextId++;
    this.set([...this.entries, { id, layer, leaving: false }]);
    return id;
  }

  update(id: number, layer: OverlayLayer) {
    this.set(this.entries.map((entry) => (entry.id === id ? { ...entry, layer } : entry)));
  }

  // Primero se desvanece; después desaparece.
  hide(id: number) {
    if (!this.entries.some((entry) => entry.id === id && !entry.leaving)) return;
    this.set(this.entries.map((entry) => (entry.id === id ? { ...entry, leaving: true } : entry)));
    window.setTimeout(() => this.set(this.entries.filter((entry) => entry.id !== id)), OVERLAY_FADE_MS);
  }

  clear() {
    this.set([]);
  }

  private set(entries: OverlayEntry[]) {
    this.entries = entries;
    for (const listener of this.listeners) listener();
  }
}

export const OVERLAY_FADE_MS = 1200;

// Efectos 3D activos. La escena los actualiza cada cuadro desde <EffectsLayer>.
export class EffectsStore implements Effects {
  readonly group = new Group();
  private active: { effect: Effect; startedAt: number }[] = [];

  add(effect: Effect) {
    const entry = { effect, startedAt: performance.now() / 1000 };
    this.active.push(entry);
    this.group.add(effect.object);
    return () => this.remove(entry);
  }

  update(dt: number) {
    const now = performance.now() / 1000;
    for (const entry of [...this.active]) {
      if (!entry.effect.update(dt, now - entry.startedAt)) this.remove(entry);
    }
  }

  clear() {
    for (const entry of [...this.active]) this.remove(entry);
  }

  private remove(entry: { effect: Effect }) {
    if (!this.active.includes(entry as (typeof this.active)[number])) return;
    this.active = this.active.filter((e) => e !== entry);
    this.group.remove(entry.effect.object);
    entry.effect.dispose();
  }
}

// Sonidos de los eventos, en el mismo contexto de audio que la canción (ya desbloqueado por un toque).
export class SoundBank implements Sounds {
  private readonly decoded = new Map<string, Promise<AudioBuffer>>();
  private readonly getContext: () => AudioContext | null;
  private readonly media: MediaCache;

  constructor(getContext: () => AudioContext | null, media: MediaCache) {
    this.getContext = getContext;
    this.media = media;
  }

  // Se decodifica de antemano para que el sonido empiece justo a tiempo.
  prepare() {
    const context = this.getContext();
    if (!context) return;
    for (const id of Object.keys(this.media.audio)) this.buffer(context, id);
  }

  play(mediaId: string, { volume, fadeIn, loop }: { volume: number; fadeIn: number; loop: boolean }) {
    const context = this.getContext();
    if (!context || !this.media.audio[mediaId]) return () => {};
    const gain = context.createGain();
    gain.connect(context.destination);
    let source: AudioBufferSourceNode | null = null;
    let stopped = false;
    void this.buffer(context, mediaId).then((buffer) => {
      if (stopped) return;
      source = context.createBufferSource();
      source.buffer = buffer;
      source.loop = loop;
      source.connect(gain);
      const now = context.currentTime;
      gain.gain.setValueAtTime(fadeIn > 0 ? 0.0001 : volume, now);
      if (fadeIn > 0) gain.gain.linearRampToValueAtTime(volume, now + fadeIn);
      source.start(now);
    });
    return (fadeOut: number) => {
      if (stopped) return;
      stopped = true;
      const now = context.currentTime;
      gain.gain.cancelScheduledValues(now);
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + Math.max(fadeOut, 0.05));
      source?.stop(now + Math.max(fadeOut, 0.05) + 0.05);
    };
  }

  private buffer(context: AudioContext, id: string) {
    let promise = this.decoded.get(id);
    if (!promise) {
      // decodeAudioData consume el ArrayBuffer: se decodifica una copia.
      promise = context.decodeAudioData(this.media.audio[id].slice(0));
      this.decoded.set(id, promise);
    }
    return promise;
  }
}

/**
 * Corre los eventos: cuando se activa una zona, programa cada acción en su segundo y guarda cómo detenerla.
 * Recibe la hora (performance.now) en que el evento empieza, que en red viene del servidor para que coincida en los dos.
 */
export class EventDirector {
  readonly overlay = new OverlayStore();
  readonly effects = new EffectsStore();
  readonly sounds: SoundBank;
  private readonly atmosphere: LiveAtmosphere;
  private readonly media: MediaCache;
  private timers = new Set<number>();
  private stops: (() => void)[] = [];

  constructor(atmosphere: LiveAtmosphere, media: MediaCache, getAudioContext: () => AudioContext | null) {
    this.atmosphere = atmosphere;
    this.media = media;
    this.sounds = new SoundBank(getAudioContext, media);
  }

  play(zone: Zone, startsAt = performance.now()) {
    const after = (seconds: number, run: () => void, from = performance.now()) => {
      const timer = window.setTimeout(
        () => {
          this.timers.delete(timer);
          run();
        },
        Math.max(0, from + seconds * 1000 - performance.now()),
      );
      this.timers.add(timer);
    };
    for (const action of zone.actions) {
      const definition = actionDefinition(action.type);
      if (!definition) continue;
      // Si se llega tarde (al recargar a mitad de la escena), los textos que ya pasaron no se amontonan.
      if (action.type === 'text' && startsAt + action.at * 1000 < performance.now() - 2000) continue;
      after(
        action.at,
        () => {
          const context: EventContext = {
            zone,
            atmosphere: this.atmosphere,
            overlay: this.overlay,
            effects: this.effects,
            sounds: this.sounds,
            media: this.media,
            after: (seconds, run) => after(seconds, run),
          };
          this.stops.push(definition.run(context, actionParams(action)));
        },
        startsAt,
      );
    }
  }

  // Todo se detiene: al cerrar la experiencia, o en el editor al volver a probar.
  stopAll() {
    for (const timer of this.timers) window.clearTimeout(timer);
    this.timers.clear();
    for (const stop of this.stops) stop();
    this.stops = [];
    this.overlay.clear();
    this.effects.clear();
  }
}
