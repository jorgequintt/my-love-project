import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { remoteLog, watchPage } from './net/remoteLog';
import { blockBrowserGestures } from './noBrowserGestures';
import { ErrorBoundary } from './ui/ErrorBoundary';

blockBrowserGestures();
watchPage();

// El juego queda guardado en el teléfono (SC-6): se baja una vez, después solo lo que cambió, y abre sin internet. Solo
// compilado: en desarrollo, Vite.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch((error) => remoteLog('sin guardar el juego', error)));
  reloadOnNewVersion();
}
// En desarrollo no: si quedó uno de una prueba compilada en esta misma dirección, serviría el juego viejo.
if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    if (registrations.length === 0) return;
    void Promise.all(registrations.map((registration) => registration.unregister())).then(() => location.reload());
  });
}

/**
 * Una versión nueva del juego (Jorge, 27 nov): el teléfono abre la guardada y baja la nueva en silencio; cuando termina,
 * el service worker nuevo toma el control (sw-template.js). Entonces se recarga una vez, para entrar ya con la nueva y no
 * jugar con un juego viejo contra un servidor nuevo: enseguida si recién abrió (todavía cargando o recién entrando), y si
 * ya está jugando, cuando la app pase a segundo plano (así no se corta nada a mitad).
 */
const RELOAD_RIGHT_AWAY_MS = 90_000;
function reloadOnNewVersion() {
  // Sin uno de antes, es la primera vez que se guarda el juego: ya es la versión nueva.
  if (!navigator.serviceWorker.controller) return;
  let pending = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    if (pending) return;
    pending = true;
    remoteLog('versión nueva del juego');
    if (performance.now() < RELOAD_RIGHT_AWAY_MS || document.visibilityState === 'hidden') {
      location.reload();
      return;
    }
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') location.reload();
    });
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
