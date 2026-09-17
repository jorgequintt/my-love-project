import type { CSSProperties } from 'react';

// Paleta «Crepúsculo»: el violeta y el rosa de la ilustración de Jorge a la hora en que cae la tarde,
// con la vela como luz cálida y el vino de la paleta anterior. Todo sale de estos colores.
export const PALETTE = {
  dusk: '#241a30', // fondo de la app, lo más oscuro
  violet: '#45345c', // cielo alto (el violeta de la ilustración)
  rose: '#d9a9c8', // horizonte (el rosa de la ilustración)
  ground: '#33273f', // suelo
  pink: '#f2dbe8', // texto
  mauve: '#ab97b3', // texto secundario
  candle: '#eab48f', // acento: luz de vela, entre durazno y rosa
  wine: '#b5596a', // vestido de Ella
};

// `#rrggbb` con transparencia, para superficies y bordes derivados de la paleta.
export function alpha(hex: string, opacity: number) {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${opacity})`;
}

export const COLORS = {
  background: PALETTE.dusk,
  text: PALETTE.pink,
  muted: PALETTE.mauve,
  accent: PALETTE.candle,
  onAccent: PALETTE.dusk,
  candle: PALETTE.candle,
  onCandle: PALETTE.dusk,
  surface: alpha(PALETTE.pink, 0.06),
  line: alpha(PALETTE.pink, 0.14),
  // Controles sobre la escena y panel de desarrollo.
  overlay: alpha(PALETTE.dusk, 0.55),
  overlayText: PALETTE.pink,
  overlayLine: alpha(PALETTE.pink, 0.45),
  panel: alpha(PALETTE.dusk, 0.94),
  ok: '#a6d6ae',
  warn: PALETTE.candle,
  bad: '#f19a9a',
};

// Colores sobre los paneles oscuros. Con una interfaz oscura coinciden con los de siempre;
// se mantienen aparte para que una paleta clara no tenga que tocar el panel de desarrollo.
export const ON_DARK = {
  text: PALETTE.pink,
  muted: alpha(PALETTE.pink, 0.6),
  line: alpha(PALETTE.pink, 0.14),
  ok: COLORS.ok,
  warn: COLORS.warn,
  bad: COLORS.bad,
};

export const SERIF = 'Georgia, "Times New Roman", serif';
export const SANS = 'system-ui, -apple-system, sans-serif';

export const screen: CSSProperties = {
  position: 'fixed',
  inset: 0,
  display: 'flex',
  flexDirection: 'column',
  boxSizing: 'border-box',
  paddingTop: 'env(safe-area-inset-top)',
  paddingBottom: 'env(safe-area-inset-bottom)',
  background: `linear-gradient(180deg, ${PALETTE.violet} 0%, ${PALETTE.dusk} 100%)`,
  color: COLORS.text,
  font: `15px ${SANS}`,
};

export const primaryButton = (enabled = true): CSSProperties => ({
  font: `600 16px ${SANS}`,
  padding: '12px 18px',
  borderRadius: 12,
  border: 'none',
  background: enabled ? COLORS.accent : alpha(PALETTE.candle, 0.35),
  color: COLORS.onAccent,
});
