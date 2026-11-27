import { cabinLayout } from '@shared/world/cabinLayout.ts';
// Todo lo que la experiencia necesita se descarga en la sala de espera, mientras chatean.
// Durante la experiencia no se descarga nada más.

import { serverReady } from '../net/server';
import type { WorldDoc } from '@shared/world/types.ts';
import { worldFromGarden } from '@shared/world/world.ts';
import { referencedMedia } from '../world/media';
import { fetchWorld, mediaUrl } from '../world/api';

export type ExperienceModule = typeof import('../experience/Experience');
// Los chibis son los mismos dos, con otras proporciones, para los minijuegos.
export type ModelUrls = { el: string; ella: string; elChibi: string; ellaChibi: string };
export type PreloadState = { progress: number; stage: string; done: boolean; error: string | null };
// Fotos como URL local (blob) y audio ya descargado, listo para decodificar.
export type MediaCache = { images: Record<string, string>; audio: Record<string, ArrayBuffer> };

const MODEL_SOURCES: ModelUrls = {
  el: '/models/placeholder-el.glb',
  ella: '/models/placeholder-ella.glb',
  elChibi: '/models/placeholder-el-chibi.glb',
  ellaChibi: '/models/placeholder-ella-chibi.glb',
};
// La canción del baile del claro (Fable), re-codificada a 96 kbps: 1,8 MB.
const SONG_SOURCE = '/audio/fable.m4a';
// Reparto de la barra: código de la escena, personajes, y el mundo con sus fotos y sonidos (por bytes).
const CODE_WEIGHT = 0.2;
const MODELS_WEIGHT = 0.2;
const WORLD_WEIGHT = 1 - CODE_WEIGHT - MODELS_WEIGHT;
const RETRY_DELAY_MS = 4000;

export class Preloader {
  state: PreloadState = { progress: 0, stage: 'esperando', done: false, error: null };
  module: ExperienceModule | null = null;
  models: ModelUrls | null = null;
  song: ArrayBuffer | null = null;
  world: WorldDoc | null = null;
  readonly media: MediaCache = { images: {}, audio: {} };
  // Sin token (modo sin servidor) el mundo es el jardín generado.
  private token: string | null = null;
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | null = null;
  private worldFresh = false;
  // Sin conexión no se pudieron bajar algunas fotos o sonidos: se vuelven a pedir al volver (SC-10).
  mediaMissing = false;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = () => this.state;

  start(token: string | null) {
    this.token = token;
    this.running ??= this.run();
    return this.running;
  }

  // Jorge guardó cambios en el editor: se descarga el mundo nuevo y lo que le falte.
  refreshWorld() {
    this.worldFresh = false;
    this.running = (this.running ?? Promise.resolve()).then(() => this.run());
    return this.running;
  }

  // Con conexión inestable se reintenta sola, sin pedirle nada a ella. Lo ya descargado no se vuelve a pedir.
  private async run() {
    for (;;) {
      try {
        await this.load();
        this.set({ progress: 1, stage: 'listo', done: true, error: null });
        return;
      } catch (error) {
        this.set({ ...this.state, error: error instanceof Error ? error.message : String(error) });
        await new Promise((resolve) => setTimeout(resolve, RETRY_DELAY_MS));
        this.set({ ...this.state, error: null });
      }
    }
  }

  private async load() {
    let codeDone = this.module ? 1 : 0;
    const modelBytes = Object.fromEntries([...Object.keys(MODEL_SOURCES), 'song'].map((key) => [key, [0, 0]])) as Record<keyof ModelUrls | 'song', [number, number]>;
    let worldProgress = this.worldFresh ? 1 : 0;
    const report = (stage: string) => {
      const [loaded, total] = Object.values(modelBytes).reduce(([l, t], [ml, mt]) => [l + ml, t + mt], [0, 0]);
      const models = this.models && this.song ? 1 : total > 0 ? loaded / total : 0;
      this.set({ ...this.state, done: false, stage, progress: CODE_WEIGHT * codeDone + MODELS_WEIGHT * models + WORLD_WEIGHT * worldProgress });
    };

    if (!this.module) {
      report('escena');
      this.module = await import('../experience/Experience');
      codeDone = 1;
    }
    // La canción baja a la par de los personajes.
    const song = this.song
      ? null
      : fetchWithProgress(SONG_SOURCE, (loaded, total) => {
          modelBytes.song = [loaded, total];
          report('personajes');
        }).then(async (blob) => {
          this.song = await blob.arrayBuffer();
        });
    if (!this.models) {
      const entries = await Promise.all(
        (Object.keys(MODEL_SOURCES) as (keyof ModelUrls)[]).map(async (key) => {
          const blob = await fetchWithProgress(MODEL_SOURCES[key], (loaded, total) => {
            modelBytes[key] = [loaded, total];
            report('personajes');
          });
          return [key, URL.createObjectURL(blob)] as const;
        }),
      );
      this.models = Object.fromEntries(entries) as ModelUrls;
    }
    await song;
    if (!this.worldFresh) {
      report('jardín');
      await serverReady;
      const world = cabinLayout(this.token ? await fetchWorld(this.token) : worldFromGarden());
      // Solo se descargan las fotos y sonidos que usan los eventos, y solo los que falten.
      const pending = referencedMedia(world).filter((m) => !this.media.images[m.id] && !this.media.audio[m.id]);
      const totalBytes = pending.reduce((sum, m) => sum + m.bytes, 0) || 1;
      const loadedBytes: Record<string, number> = {};
      this.mediaMissing = false;
      for (const media of pending) {
        let blob: Blob;
        try {
          blob = await fetchWithProgress(mediaUrl(this.token!, media.id), (loaded) => {
            loadedBytes[media.id] = loaded;
            worldProgress = 0.1 + (0.9 * Object.values(loadedBytes).reduce((a, b) => a + b, 0)) / totalBytes;
            report(media.kind === 'image' ? 'fotos' : 'sonidos');
          });
        } catch {
          // Sin conexión: se entra igual; esa foto o sonido falta hasta que vuelva.
          this.mediaMissing = true;
          continue;
        }
        if (media.kind === 'image') this.media.images[media.id] = URL.createObjectURL(blob);
        else this.media.audio[media.id] = await blob.arrayBuffer();
      }
      this.world = world;
      this.worldFresh = true;
      worldProgress = 1;
    }
  }

  private set(state: PreloadState) {
    this.state = state;
    for (const listener of this.listeners) listener();
  }
}

async function fetchWithProgress(url: string, onProgress: (loaded: number, total: number) => void) {
  const response = await fetch(url);
  if (!response.ok) throw new Error(`${url}: ${response.status}`);
  const total = Number(response.headers.get('content-length')) || 0;
  if (!response.body) return response.blob();
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    chunks.push(value);
    loaded += value.length;
    onProgress(loaded, Math.max(total, loaded));
  }
  return new Blob(chunks as BlobPart[], { type: response.headers.get('content-type') ?? 'application/octet-stream' });
}
