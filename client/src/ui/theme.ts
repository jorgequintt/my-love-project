import type { CSSProperties } from 'react';

// Colores de la sala de espera, tomados del cielo y del suelo del mapa básico.
export const COLORS = {
  night: '#121a24',
  sky: '#1c2b3d',
  surface: 'rgba(233, 223, 201, 0.06)',
  line: 'rgba(233, 223, 201, 0.14)',
  text: '#e9dfc9',
  muted: 'rgba(233, 223, 201, 0.6)',
  accent: '#d9a25f',
  ok: '#8fc79a',
  warn: '#e6b35c',
  bad: '#e07a6e',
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
  background: enabled ? COLORS.accent : 'rgba(217, 162, 95, 0.35)',
  color: '#1d2126',
});
