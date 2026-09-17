// Todo lo que la experiencia necesita se descarga en la sala de espera, mientras chatean.
// Durante la experiencia no se descarga nada más.

export type ExperienceModule = typeof import('../experience/Experience');
export type ModelUrls = { el: string; ella: string };
export type PreloadState = { progress: number; stage: string; done: boolean; error: string | null };

const MODEL_SOURCES: ModelUrls = { el: '/models/placeholder-el.glb', ella: '/models/placeholder-ella.glb' };
// Parte de la barra que corresponde al código de la escena; el resto se reparte por bytes entre los modelos.
const CODE_WEIGHT = 0.35;
const RETRY_DELAY_MS = 4000;

export class Preloader {
  state: PreloadState = { progress: 0, stage: 'esperando', done: false, error: null };
  module: ExperienceModule | null = null;
  models: ModelUrls | null = null;
  private readonly listeners = new Set<() => void>();
  private running: Promise<void> | null = null;

  subscribe = (listener: () => void) => {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  };

  getState = () => this.state;

  start() {
    this.running ??= this.run();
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
    const modelBytes = { el: [0, 0], ella: [0, 0] } as Record<keyof ModelUrls, [number, number]>;
    const report = (stage: string) => {
      const [loaded, total] = Object.values(modelBytes).reduce(([l, t], [ml, mt]) => [l + ml, t + mt], [0, 0]);
      const models = this.models ? 1 : total > 0 ? loaded / total : 0;
      this.set({ ...this.state, stage, progress: CODE_WEIGHT * codeDone + (1 - CODE_WEIGHT) * models });
    };

    if (!this.module) {
      report('escena');
      this.module = await import('../experience/Experience');
      codeDone = 1;
    }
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
