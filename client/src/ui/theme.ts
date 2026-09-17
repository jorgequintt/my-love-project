import type { CSSProperties } from 'react';

// Paleta «Vela y vino»: una noche cálida, íntima. Toda la experiencia sale de estos colores.
export const PALETTE = {
  night: '#171011', // fondo más profundo
  sky: '#3b2328', // cielo, vino oscuro
  ground: '#2a1b1e', // suelo
  cream: '#f3e6d6', // texto y luz
  muted: '#a8928a', // texto secundario
  candle: '#e6b77e', // acento: luz de vela
  wine: '#b5596a', // acento secundario
};

// `#rrggbb` con transparencia, para superficies y bordes derivados de la paleta.
export function alpha(hex: string, opacity: number) {
  const value = parseInt(hex.slice(1), 16);
  return `rgba(${value >> 16}, ${(value >> 8) & 255}, ${value & 255}, ${opacity})`;
}

export const COLORS = {
  night: PALETTE.night,
  sky: PALETTE.sky,
  text: PALETTE.cream,
  muted: PALETTE.muted,
  accent: PALETTE.candle,
  wine: PALETTE.wine,
  // Texto sobre el acento.
  onAccent: PALETTE.night,
  surface: alpha(PALETTE.cream, 0.06),
  line: alpha(PALETTE.cream, 0.14),
  // Fondos translúcidos sobre la escena 3D.
  overlay: alpha(PALETTE.night, 0.55),
  panel: alpha(PALETTE.night, 0.92),
  ok: '#a9c79a',
  warn: PALETTE.candle,
  bad: '#e2786b',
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
  background: `linear-gradient(180deg, ${COLORS.sky} 0%, ${COLORS.night} 100%)`,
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
