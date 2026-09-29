import { useState, type CSSProperties } from 'react';
import { DISPLAY_NAMES } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import { COLORS, PALETTE, SANS, alpha, primaryButton } from '../ui/theme';
import { PartnerStatus, partnerReadiness } from './PartnerStatus';

// Solo Él: cómo está el teléfono de ella y el botón que lanza la experiencia para los dos.
export function HostPanel({ net }: { net: Connection }) {
  const [open, setOpen] = useState(true);
  const readiness = partnerReadiness(net);
  const checks: [string, boolean][] = [
    ['conectada', readiness.connected],
    ['descarga', readiness.downloaded],
    ['audio', readiness.audio],
    ['lista', readiness.ready],
  ];
  const allReady = checks.every(([, ok]) => ok);
  const online = net.status === 'online';

  return (
    <section style={card}>
      <button style={header} onClick={() => setOpen(!open)} aria-expanded={open}>
        <span>{`Teléfono de ${DISPLAY_NAMES.ella}`}</span>
        <span style={checkList}>
          {checks.map(([label, ok]) => (
            <span key={label} style={{ color: ok ? COLORS.ok : COLORS.muted }}>
              {ok ? '✓' : '·'} {label}
            </span>
          ))}
          <span style={{ color: COLORS.muted }}>{open ? '▴' : '▾'}</span>
        </span>
      </button>
      {open && (
        <div style={body}>
          <PartnerStatus net={net} />
        </div>
      )}
      <a style={{ ...linkButton, marginTop: 10 }} href="?editor" target="_blank" rel="noreferrer">
        Abrir el editor del jardín
      </a>
      <button style={{ ...primaryButton(online), width: '100%', marginTop: 8 }} disabled={!online} onClick={() => net.send({ type: 'launch' })}>
        {allReady ? 'Lanzar experiencia' : readiness.connected ? 'Lanzar aunque no esté lista' : 'Lanzar con una Ella bot'}
      </button>
    </section>
  );
}

const card: CSSProperties = { margin: '0 16px 8px', padding: 12, borderRadius: 14, background: COLORS.surface, border: `1px dashed ${alpha(PALETTE.candle, 0.45)}` };
const header: CSSProperties = {
  width: '100%',
  display: 'flex',
  flexWrap: 'wrap',
  justifyContent: 'space-between',
  gap: 6,
  padding: 0,
  border: 'none',
  background: 'none',
  color: COLORS.accent,
  font: `600 13px ${SANS}`,
  textAlign: 'left',
};
const linkButton: CSSProperties = {
  display: 'block',
  textAlign: 'center',
  font: `600 13px ${SANS}`,
  padding: '8px 12px',
  borderRadius: 10,
  border: `1px solid ${COLORS.line}`,
  color: COLORS.text,
  textDecoration: 'none',
};
const checkList: CSSProperties = { display: 'flex', gap: 10, fontWeight: 400, fontSize: 12 };
const body: CSSProperties = { marginTop: 10 };
