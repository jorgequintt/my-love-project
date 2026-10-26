import { StrictMode } from 'react';
import { createRoot } from 'react-dom/client';
import { App } from './App';
import { blockBrowserGestures } from './noBrowserGestures';

blockBrowserGestures();

createRoot(document.getElementById('root')!).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
