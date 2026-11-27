import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { remoteLog, watchPage } from './net/remoteLog';
import { blockBrowserGestures } from './noBrowserGestures';
import { ErrorBoundary } from './ui/ErrorBoundary';

blockBrowserGestures();
watchPage();

// El juego queda guardado en el teléfono: se baja una vez y después solo lo que cambió. Solo compilado: en desarrollo,
// Vite.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch((error) => remoteLog('sin guardar el juego', error)));
}
// En desarrollo no: si quedó uno de una prueba compilada en esta misma dirección, serviría el juego viejo.
if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    if (registrations.length === 0) return;
    void Promise.all(registrations.map((registration) => registration.unregister())).then(() => location.reload());
  });
}

// El juego queda guardado en el teléfono y abre sin internet (SC-6). Solo compilado: en desarrollo, Vite.
if (import.meta.env.PROD && 'serviceWorker' in navigator) {
  window.addEventListener('load', () => void navigator.serviceWorker.register('/sw.js').catch(() => {}));
}
// En desarrollo no: si quedó uno de una prueba compilada en esta misma dirección, serviría el juego viejo.
if (import.meta.env.DEV && 'serviceWorker' in navigator) {
  void navigator.serviceWorker.getRegistrations().then((registrations) => {
    if (registrations.length === 0) return;
    void Promise.all(registrations.map((registration) => registration.unregister())).then(() => location.reload());
  });
}

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <ErrorBoundary>
      <App />
    </ErrorBoundary>
  </StrictMode>,
);
