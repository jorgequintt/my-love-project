import { SERVER_PORT } from '@shared/protocol.ts';

/**
 * Dónde está el servidor. En desarrollo, Vite sirve el cliente y el servidor corre aparte en su puerto. Compilado hay
 * dos casos:
 * - El mismo servidor sirve el juego (por el enlace del túnel): se le habla en la misma dirección.
 * - El juego vive en Cloudflare Pages (dirección fija, guardado en el teléfono) y el servidor sigue en la computadora
 *   de Jorge, detrás de un túnel cuyo enlace cambia: Pages guarda `servidor.json` con el enlace de hoy. Se usa el último
 *   conocido enseguida (así abrir no espera a nadie) y se pregunta el nuevo de fondo; la conexión, que reintenta sola,
 *   toma el nuevo.
 */
const KNOWN_KEY = 'mlp.servidor';
let base = import.meta.env.DEV ? `${location.protocol}//${location.hostname}:${SERVER_PORT}` : (known() ?? location.origin);

function known() {
  try {
    const url = localStorage.getItem(KNOWN_KEY);
    return url && /^https?:\/\//.test(url) ? url.replace(/\/$/, '') : null;
  } catch {
    return null;
  }
}

/** Pregunta (de fondo) a dónde quedó el servidor hoy. Sin `servidor.json` (el servidor sirve el juego) no cambia nada. */
async function discoverServer() {
  if (import.meta.env.DEV) return;
  try {
    const response = await fetch('/servidor.json', { cache: 'no-store' });
    if (!response.ok) return;
    const { url } = (await response.json()) as { url?: unknown };
    if (typeof url !== 'string' || !/^https?:\/\//.test(url)) return;
    base = url.replace(/\/$/, '');
    try {
      localStorage.setItem(KNOWN_KEY, base);
    } catch {
      // Sin almacenamiento: se pregunta de nuevo la próxima vez.
    }
  } catch {
    // Sin conexión: se queda con el último conocido.
  }
}

// Se pregunta apenas abre el juego; entrar, conectarse y bajar el mundo esperan la respuesta (como mucho 2 s).
export const serverReady: Promise<void> = Promise.race([discoverServer(), new Promise<void>((resolve) => setTimeout(resolve, 2000))]);

export const serverHttpUrl = (path: string) => `${base}${path}`;
export const serverWsUrl = () => base.replace(/^http/, 'ws');
