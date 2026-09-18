import type { CSSProperties } from 'react';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../ui/theme';

// Estilos del editor: paneles oscuros, compactos, pensados para mouse y sesiones largas.
export const EDITOR = {
  bg: '#1b1424',
  panel: '#241a30',
  panelRaised: '#2e2240',
  line: alpha(PALETTE.pink, 0.1),
  lineStrong: alpha(PALETTE.pink, 0.22),
  text: PALETTE.pink,
  muted: alpha(PALETTE.pink, 0.55),
  accent: PALETTE.candle,
};

export const shell: CSSProperties = {
  position: 'fixed',
  inset: 0,
  display: 'grid',
  gridTemplateColumns: '56px 1fr 340px',
  gridTemplateRows: '48px 1fr',
  background: EDITOR.bg,
  color: EDITOR.text,
  font: `13px ${SANS}`,
};

export const topBar: CSSProperties = {
  gridColumn: '1 / 4',
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  padding: '0 12px',
  borderBottom: `1px solid ${EDITOR.line}`,
  background: EDITOR.panel,
};

export const title: CSSProperties = { font: `italic 18px ${SERIF}`, marginRight: 8 };

export const toolbar: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
  padding: '8px 0',
  borderRight: `1px solid ${EDITOR.line}`,
  background: EDITOR.panel,
};

export const inspector: CSSProperties = {
  overflowY: 'auto',
  borderLeft: `1px solid ${EDITOR.line}`,
  background: EDITOR.panel,
  padding: '4px 14px 40px',
};

export const section: CSSProperties = { borderTop: `1px solid ${EDITOR.line}`, padding: '12px 0 6px' };
export const sectionTitle: CSSProperties = { margin: '0 0 8px', font: `600 11px ${SANS}`, letterSpacing: '0.08em', textTransform: 'uppercase', color: EDITOR.accent };
export const hint: CSSProperties = { margin: '4px 0 8px', color: EDITOR.muted, lineHeight: 1.45 };
export const row: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 10, minHeight: 30 };
export const label: CSSProperties = { color: EDITOR.muted, flexShrink: 0 };

export const input: CSSProperties = {
  font: `13px ${SANS}`,
  color: EDITOR.text,
  background: alpha(PALETTE.pink, 0.06),
  border: `1px solid ${EDITOR.lineStrong}`,
  borderRadius: 6,
  padding: '5px 8px',
  minWidth: 0,
};

export const textarea: CSSProperties = { ...input, width: '100%', boxSizing: 'border-box', minHeight: 110, resize: 'vertical', font: `italic 15px/1.45 ${SERIF}` };

export const toolButton = (active: boolean): CSSProperties => ({
  width: 40,
  height: 40,
  display: 'grid',
  placeItems: 'center',
  borderRadius: 8,
  border: 'none',
  fontSize: 18,
  color: active ? PALETTE.dusk : EDITOR.text,
  background: active ? EDITOR.accent : 'transparent',
  cursor: 'pointer',
});

export const button = (variant: 'primary' | 'plain' | 'danger' = 'plain'): CSSProperties => ({
  font: `600 12px ${SANS}`,
  padding: '6px 10px',
  borderRadius: 6,
  cursor: 'pointer',
  border: `1px solid ${variant === 'primary' ? EDITOR.accent : variant === 'danger' ? alpha(COLORS.bad, 0.6) : EDITOR.lineStrong}`,
  background: variant === 'primary' ? EDITOR.accent : 'transparent',
  color: variant === 'primary' ? PALETTE.dusk : variant === 'danger' ? COLORS.bad : EDITOR.text,
});

export const chip = (active: boolean): CSSProperties => ({
  font: `12px ${SANS}`,
  padding: '5px 8px',
  borderRadius: 14,
  cursor: 'pointer',
  border: `1px solid ${active ? EDITOR.accent : EDITOR.lineStrong}`,
  background: active ? alpha(PALETTE.candle, 0.18) : 'transparent',
  color: active ? EDITOR.accent : EDITOR.text,
});

export const card: CSSProperties = { background: EDITOR.panelRaised, border: `1px solid ${EDITOR.line}`, borderRadius: 10, padding: 10, marginBottom: 8 };
