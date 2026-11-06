import { keepId } from '@shared/keep.ts';
import { serverHttpUrl } from '../net/server';

/**
 * Notas de voz (SC-61): se graban con el micrófono, se guardan en el teléfono (para oírlas sin conexión) y se suben
 * cuando hay conexión; las del otro se bajan una vez y quedan guardadas. Se reproducen con un elemento de audio, que el
 * interruptor de silencio del iPhone no apaga.
 */

let token: string | null = null;
export function setVoiceAuth(next: string) {
  token = next;
}

// La duración máxima de una nota (s).
export const MAX_SECONDS = 60;

export type Recording = { stop: () => Promise<{ id: string; blob: Blob } | null>; cancel: () => void };

/** Empieza a grabar (pide el micrófono la primera vez). */
export async function startRecording(): Promise<Recording> {
  const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
  const type = ['audio/mp4', 'audio/webm;codecs=opus', 'audio/webm'].find((t) => MediaRecorder.isTypeSupported?.(t)) ?? '';
  const recorder = new MediaRecorder(stream, type ? { mimeType: type } : undefined);
  const chunks: Blob[] = [];
  recorder.ondataavailable = (event) => event.data.size > 0 && chunks.push(event.data);
  recorder.start();
  const limit = window.setTimeout(() => recorder.state === 'recording' && recorder.stop(), MAX_SECONDS * 1000);
  const finish = () => {
    window.clearTimeout(limit);
    stream.getTracks().forEach((track) => track.stop());
  };
  return {
    stop: () =>
      new Promise((resolve) => {
        recorder.onstop = async () => {
          finish();
          if (chunks.length === 0) return resolve(null);
          const blob = new Blob(chunks, { type: (recorder.mimeType || type || 'audio/mp4').split(';')[0] });
          const id = keepId('v').toLowerCase().replace(/[^a-z0-9]/g, '');
          await store(id, blob, false);
          void uploadPending();
          resolve({ id, blob });
        };
        if (recorder.state === 'recording') recorder.stop();
        else recorder.onstop?.(new Event('stop'));
      }),
    cancel: () => {
      recorder.onstop = finish;
      if (recorder.state === 'recording') recorder.stop();
      else finish();
    },
  };
}

/** Lo grabado sin conexión: se sube ahora (se llama al conectarse). */
export async function uploadPending() {
  if (!token) return;
  for (const { id, blob } of await pending()) {
    try {
      const response = await fetch(serverHttpUrl(`/voz/${id}`), { method: 'PUT', headers: { authorization: `Bearer ${token}`, 'content-type': blob.type || 'audio/mp4' }, body: blob });
      if (response.ok) await store(id, blob, true);
    } catch {
      return;
    }
  }
}

/** La nota, de lo guardado o (si es del otro y todavía no está) del servidor. */
export async function getVoice(id: string): Promise<Blob | null> {
  const saved = await read(id);
  if (saved) return saved.blob;
  if (!token) return null;
  try {
    const response = await fetch(serverHttpUrl(`/voz/${id}?token=${encodeURIComponent(token)}`));
    if (!response.ok) return null;
    const blob = await response.blob();
    await store(id, blob, true);
    return blob;
  } catch {
    return null;
  }
}

let playing: HTMLAudioElement | null = null;
/** La reproduce (y para la que estuviera sonando). Devuelve si pudo. */
export async function playVoice(id: string, onEnd?: () => void) {
  stopVoice();
  const blob = await getVoice(id);
  if (!blob) return false;
  const audio = new Audio(URL.createObjectURL(blob));
  audio.setAttribute('playsinline', '');
  audio.onended = () => {
    URL.revokeObjectURL(audio.src);
    onEnd?.();
  };
  playing = audio;
  try {
    await audio.play();
    return true;
  } catch {
    return false;
  }
}

export function stopVoice() {
  if (!playing) return;
  playing.pause();
  URL.revokeObjectURL(playing.src);
  playing = null;
}

// ——— IndexedDB: las notas, con si ya se subieron ———

type Saved = { id: string; blob: Blob; uploaded: boolean };
let opened: Promise<IDBDatabase | null> | null = null;
function db() {
  return (opened ??= new Promise((resolve) => {
    try {
      const request = indexedDB.open('nuestra-casita-voz', 1);
      request.onupgradeneeded = () => request.result.createObjectStore('voz', { keyPath: 'id' });
      request.onsuccess = () => resolve(request.result);
      request.onerror = () => resolve(null);
    } catch {
      resolve(null);
    }
  }));
}

async function store(id: string, blob: Blob, uploaded: boolean) {
  const database = await db();
  if (!database) return;
  await new Promise<void>((resolve) => {
    const transaction = database.transaction('voz', 'readwrite');
    transaction.objectStore('voz').put({ id, blob, uploaded } satisfies Saved);
    transaction.oncomplete = transaction.onerror = () => resolve();
  });
}

async function read(id: string): Promise<Saved | null> {
  const database = await db();
  if (!database) return null;
  return new Promise((resolve) => {
    const request = database.transaction('voz').objectStore('voz').get(id);
    request.onsuccess = () => resolve((request.result as Saved | undefined) ?? null);
    request.onerror = () => resolve(null);
  });
}

async function pending(): Promise<Saved[]> {
  const database = await db();
  if (!database) return [];
  return new Promise((resolve) => {
    const request = database.transaction('voz').objectStore('voz').getAll();
    request.onsuccess = () => resolve((request.result as Saved[]).filter((s) => !s.uploaded));
    request.onerror = () => resolve([]);
  });
}
