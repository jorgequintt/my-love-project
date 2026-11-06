import { useState, type CSSProperties } from 'react';
import { DISPLAY_NAMES, NET_PRESETS, type NetPreset } from '@shared/protocol.ts';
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
  ];
  const [confirmReset, setConfirmReset] = useState(false);
  const online = net.status === 'online';
  // Con qué red juega la Ella bot (para sentir cómo es jugar con ella desde Cuba). Se recuerda en este navegador.
  const [botNet, setBotNet] = useState<NetPreset>(() => {
    try {
      const saved = localStorage.getItem(BOT_NET_KEY);
      return saved && saved in NET_PRESETS ? (saved as NetPreset) : 'local';
    } catch {
      return 'local';
    }
  });
  const chooseBotNet = (preset: NetPreset) => {
    setBotNet(preset);
    try {
      localStorage.setItem(BOT_NET_KEY, preset);
    } catch {
      // Sin almacenamiento: se usa solo esta vez.
    }
  };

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
      {!readiness.connected && (
        <label style={botRow}>
          <span>Red de la Ella bot</span>
          <select style={botSelect} value={botNet} onChange={(e) => chooseBotNet(e.target.value as NetPreset)}>
            {Object.entries(NET_PRESETS).map(([id, preset]) => (
              <option key={id} value={id}>
                {preset.label}
              </option>
            ))}
          </select>
        </label>
      )}
      {!readiness.connected && (
        <button style={{ ...primaryButton(online), width: '100%', marginTop: 8 }} disabled={!online} onClick={() => net.send({ type: 'launch', botNet })}>
          Traer a la Ella bot
        </button>
      )}
      {/* Dos toques: todo vuelve al principio (con el mundo más reciente) y la bot se va. */}
      <button
        style={{ ...linkButton, marginTop: 8, width: '100%' }}
        disabled={!online}
        onClick={() => {
          if (!confirmReset) {
            setConfirmReset(true);
            window.setTimeout(() => setConfirmReset(false), 3000);
            return;
          }
          setConfirmReset(false);
          net.send({ type: 'endExperience' });
        }}
      >
        {confirmReset ? 'Toca otra vez para reiniciar' : 'Reiniciar desde el principio'}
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
const BOT_NET_KEY = 'mlp.botNet';
const botRow: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8, marginTop: 10, font: `13px ${SANS}`, color: COLORS.text };
const botSelect: CSSProperties = { font: `13px ${SANS}`, padding: '4px 8px', borderRadius: 8, border: `1px solid ${COLORS.line}`, background: COLORS.surface, color: COLORS.text };
const checkList: CSSProperties = { display: 'flex', gap: 10, fontWeight: 400, fontSize: 12 };
const body: CSSProperties = { marginTop: 10 };
