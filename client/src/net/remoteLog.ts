import { serverHttpUrl } from './server';

/**
 * Lo que le pasa a cada teléfono, contado al servidor (que lo escribe en su consola y en `telefono-log.txt`): errores,
 * pasos de la carga, cortes de conexión. Así se puede ver desde la computadora por qué un teléfono lejano se quedó
 * trabado. Se junta y se manda cada tanto; sin sesión o sin conexión, espera.
 */
type Entry = { at: number; t: number; event: string; detail?: string };

const MAX_QUEUE = 200;
const FLUSH_MS = 1500;
const queue: Entry[] = [];
let token: string | null = null;
let timer: number | null = null;

export function setLogToken(next: string | null) {
  token = next;
  schedule();
}

export function remoteLog(event: string, detail?: unknown) {
  const text = detail === undefined ? undefined : typeof detail === 'string' ? detail : safeJson(detail);
  queue.push({ at: Date.now(), t: Math.round(performance.now()), event, detail: text?.slice(0, 1500) });
  if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
  schedule();
}

function schedule() {
  if (timer !== null || !token || queue.length === 0) return;
  timer = window.setTimeout(flush, FLUSH_MS);
}

function flush() {
  timer = null;
  if (!token || queue.length === 0) return;
  const batch = queue.splice(0, queue.length);
  fetch(serverHttpUrl('/log'), {
    method: 'POST',
    headers: { 'content-type': 'application/json', authorization: `Bearer ${token}` },
    body: JSON.stringify(batch),
    keepalive: true,
  })
    .then((response) => {
      if (!response.ok) throw new Error(String(response.status));
    })
    .catch(() => {
      // Se vuelve a intentar con lo próximo.
      queue.unshift(...batch);
      if (queue.length > MAX_QUEUE) queue.splice(0, queue.length - MAX_QUEUE);
      window.setTimeout(schedule, 5000);
    });
}

function safeJson(value: unknown) {
  if (value instanceof Error) return `${value.name}: ${value.message}\n${value.stack ?? ''}`;
  try {
    return JSON.stringify(value);
  } catch {
    return String(value);
  }
}

// Los errores que nadie atrapa, y cuándo la página se va o vuelve.
export function watchPage() {
  window.addEventListener('error', (event) => remoteLog('error', event.error ?? `${event.message} @${event.filename}:${event.lineno}`));
  window.addEventListener('unhandledrejection', (event) => remoteLog('promesa', event.reason));
  document.addEventListener('visibilitychange', () => remoteLog(document.visibilityState === 'visible' ? 'vuelve' : 'se va (segundo plano)'));
  window.addEventListener('pagehide', () => {
    remoteLog('cierra la página');
    flush();
  });
  const standalone = (navigator as { standalone?: boolean }).standalone === true;
  remoteLog('abre', {
    ua: navigator.userAgent,
    instalada: standalone,
    guardado: !!navigator.serviceWorker?.controller,
    pantalla: `${screen.width}x${screen.height}@${devicePixelRatio}`,
    url: location.href.replace(/token=[^&]+/, 'token=…'),
  });
}
