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

  // Campanitas: cuatro notas que suben (do, mi, sol, do), cada una con su brillo que se apaga, por el mismo audio
  // que la canción. Si se escuchan, la canción también se va a escuchar.
  chime() {
    const context = this.getContext();
    if (!context) return;
    if (context.state !== 'running') void context.resume();
    const start = context.currentTime + 0.05;
    [1046.5, 1318.5, 1568, 2093].forEach((frequency, i) => {
      const at = start + i * 0.16;
      for (const [ratio, level] of [
        [1, 0.28],
        [2.76, 0.07],
        [5.4, 0.03],
      ] as const) {
        const oscillator = context.createOscillator();
        const gain = context.createGain();
        oscillator.type = 'sine';
        oscillator.frequency.value = frequency * ratio;
        gain.gain.setValueAtTime(0.0001, at);
        gain.gain.exponentialRampToValueAtTime(level, at + 0.01);
        gain.gain.exponentialRampToValueAtTime(0.0001, at + 1.6 / ratio);
        oscillator.connect(gain).connect(context.destination);
        oscillator.start(at);
        oscillator.stop(at + 1.7);
      }
    });
  }

  // Llamar (SV-25): un silbidito de dos notas que suben («fiu-fiuuu»), con un poco de vibrato. `volume` baja con la
  // distancia cuando llama el otro.
  whistle(volume = 1) {
    const context = this.getContext();
    if (!context) return;
    if (context.state !== 'running') void context.resume();
    const start = context.currentTime + 0.03;
    for (const [at, from, to, length] of [
      [0, 1250, 1750, 0.16],
      [0.24, 1150, 2100, 0.38],
    ] as const) {
      const oscillator = context.createOscillator();
      const vibrato = context.createOscillator();
      const depth = context.createGain();
      const gain = context.createGain();
      oscillator.type = 'sine';
      oscillator.frequency.setValueAtTime(from, start + at);
      oscillator.frequency.exponentialRampToValueAtTime(to, start + at + length * 0.7);
      vibrato.frequency.value = 7;
      depth.gain.value = 22;
      vibrato.connect(depth).connect(oscillator.frequency);
      gain.gain.setValueAtTime(0.0001, start + at);
      gain.gain.exponentialRampToValueAtTime(0.16 * volume, start + at + 0.03);
      gain.gain.setValueAtTime(0.16 * volume, start + at + length - 0.06);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + at + length);
      oscillator.connect(gain).connect(context.destination);
      for (const node of [oscillator, vibrato]) {
        node.start(start + at);
        node.stop(start + at + length + 0.05);
      }
    }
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
            at: action.at,
            startedAt: startsAt + action.at * 1000,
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
