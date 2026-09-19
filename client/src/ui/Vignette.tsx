import type { CSSProperties } from 'react';
import { PALETTE } from './theme';

/**
 * Oscurece apenas los bordes de la pantalla alrededor de la escena.
 *
 * No es un efecto 3D: es una sola capa CSS puesta encima del lienzo, así que no cuesta ni un cuadro de
 * render — el GPU solo compone una transparencia más, algo que ya hace por cada elemento de la interfaz.
 * Con el resto del entorno ya oscuro, esto empuja la mirada hacia el centro (donde están ellos) y deja
 * los bordes un poco más hundidos en la noche, sin tocar la escena ni el presupuesto del iPhone 7.
 */
export function Vignette() {
  return <div style={vignette} aria-hidden />;
}

const vignette: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 1,
  pointerEvents: 'none',
  background: `radial-gradient(ellipse at center, transparent 48%, ${PALETTE.dusk}66 100%)`,
};
