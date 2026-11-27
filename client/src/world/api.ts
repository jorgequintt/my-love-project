import type { MediaRef, WorldDoc } from '@shared/world/types.ts';
import { serverHttpUrl, serverReady } from '../net/server';

const auth = (token: string) => ({ authorization: `Bearer ${token}` });

async function failure(response: Response) {
  try {
    return new Error(((await response.json()) as { error?: string }).error ?? `Error ${response.status}`);
  } catch {
    return new Error(`Error ${response.status}`);
  }
}

// El mundo se guarda en el teléfono con su versión: al volver, solo se pregunta si cambió (por su conexión, cada KB
// cuenta). Sin almacenamiento (ventana privada), se baja siempre.
const WORLD_KEY = 'mlp.world';
function savedWorld(): WorldDoc | null {
  try {
    const text = localStorage.getItem(WORLD_KEY);
    return text ? (JSON.parse(text) as WorldDoc) : null;
  } catch {
    return null;
  }
}

export async function fetchWorld(token: string): Promise<WorldDoc> {
  const saved = savedWorld();
  const headers: Record<string, string> = { ...auth(token) };
  if (saved) headers['x-have-revision'] = String(saved.revision);
  await serverReady;
  let response: Response;
  try {
    response = await fetch(serverHttpUrl('/world'), { headers, cache: 'no-store' });
  } catch (error) {
    // Sin conexión (SC-10): se juega con el último mundo guardado.
    if (saved) return saved;
    throw error;
  }
  // El servidor apagado detrás del túnel contesta con un error 5xx: también es «sin conexión».
  if (response.status >= 500 && saved) return saved;
  if (!response.ok) throw await failure(response);
  const body = (await response.json()) as WorldDoc | { unchanged: true; revision: number };
  if ('unchanged' in body && saved && body.revision === saved.revision) return saved;
  const world = body as WorldDoc;
  try {
    localStorage.setItem(WORLD_KEY, JSON.stringify(world));
  } catch {
    // Sin espacio o sin almacenamiento: se usará igual, y la próxima vez se baja de nuevo.
  }
  return world;
}

// baseRevision: la versión que el editor cargó. Si el servidor tiene otra, rechaza para no pisar cambios.
export async function saveWorld(token: string, doc: WorldDoc, baseRevision: number) {
  const response = await fetch(serverHttpUrl('/world'), {
    method: 'PUT',
    headers: { ...auth(token), 'content-type': 'application/json', 'x-base-revision': String(baseRevision) },
    body: JSON.stringify(doc),
  });
  if (!response.ok) throw await failure(response);
  return (await response.json()) as { revision: number; updatedAt: number };
}

export async function uploadMedia(token: string, file: Blob, name: string): Promise<MediaRef> {
  const response = await fetch(serverHttpUrl('/media'), {
    method: 'POST',
    headers: { ...auth(token), 'content-type': file.type, 'x-filename': encodeURIComponent(name) },
    body: file,
  });
  if (!response.ok) throw await failure(response);
  return response.json();
}

export const mediaUrl = (token: string, id: string) => serverHttpUrl(`/media/${id}?token=${encodeURIComponent(token)}`);

// Las fotos se achican antes de subirlas: nadie necesita 12 megapíxeles en un iPhone 7, y la red de Cuba lo agradece.
export async function prepareImage(file: File, maxSide = 1600, quality = 0.85): Promise<Blob> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, maxSide / Math.max(bitmap.width, bitmap.height));
  if (scale === 1 && file.type === 'image/jpeg' && file.size < 600 * 1024) return file;
  const canvas = document.createElement('canvas');
  canvas.width = Math.round(bitmap.width * scale);
  canvas.height = Math.round(bitmap.height * scale);
  canvas.getContext('2d')!.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
  return new Promise((resolve, reject) => canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('No se pudo preparar la imagen'))), 'image/jpeg', quality));
}
