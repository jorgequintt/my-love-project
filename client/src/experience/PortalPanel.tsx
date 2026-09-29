import type { CSSProperties } from 'react';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { MINIGAMES, minigameById, type MinigameId, type MinigameStats } from '@shared/minigames/catalog.ts';
import type { PortalState } from '@shared/portal.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha, primaryButton } from '../ui/theme';

type Props = {
  portal: PortalState;
  stats: MinigameStats;
  // Puestos que puede tocar este dispositivo: el propio en red, los dos sin servidor (pruebas).
  seats: readonly Seat[];
  onReady: (seat: Seat, ready: boolean) => void;
  onSelect: (game: MinigameId) => void;
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];

/**
 * Aparece cuando los dos están dentro del halo del portal y se cierra sola si alguno sale.
 * Cualquiera de los dos puede cambiar de juego; eso reinicia el «listo» de ambos.
 */
export function PortalPanel({ portal, stats, seats, onReady, onSelect }: Props) {
  const game = minigameById(portal.game) ?? MINIGAMES[0];
  const index = MINIGAMES.indexOf(game);
  const step = (delta: number) => onSelect(MINIGAMES[(index + delta + MINIGAMES.length) % MINIGAMES.length].id);
  const record = stats.games[game.id];
  const bothReady = portal.ready[0] && portal.ready[1];

  return (
    <div style={card}>
      <div style={imageBox}>{game.image ? <img src={game.image} alt="" style={image} /> : <span style={imagePlaceholder}>Sin imagen todavía</span>}</div>
      <div style={titleRow}>
        {MINIGAMES.length > 1 && (
          <button style={arrow} onClick={() => step(-1)} aria-label="Juego anterior">
            ‹
          </button>
        )}
        <h2 style={title}>{game.name}</h2>
        {MINIGAMES.length > 1 && (
          <button style={arrow} onClick={() => step(1)} aria-label="Juego siguiente">
            ›
          </button>
        )}
      </div>
      <p style={description}>{game.description}</p>
      <p style={statsLine}>
        {record
          ? `Victorias — ${name(0)}: ${record.wins[0]} · ${name(1)}: ${record.wins[1]}${record.draws ? ` · Empates: ${record.draws}` : ''}`
          : 'Todavía no lo han jugado'}
      </p>
      {record && (record.best[0] || record.best[1]) && (
        <p style={statsLine}>{`Récords — ${name(0)}: ${record.best[0]?.label ?? '—'} · ${name(1)}: ${record.best[1]?.label ?? '—'}`}</p>
      )}

      <div style={readinessRow}>
        {([0, 1] as const).map((seat) => (
          <span key={seat} style={readinessItem}>
            <span style={dot(portal.ready[seat])} />
            {name(seat)} {portal.ready[seat] ? (seat === 0 ? 'listo' : 'lista') : 'esperando'}
          </span>
        ))}
      </div>

      {bothReady && <p style={bothReadyBanner}>¡Los dos están listos!</p>}

      <div style={buttons}>
        {seats.map((seat) => (
          <button key={seat} style={{ ...primaryButton(), flex: 1, opacity: portal.ready[seat] ? 0.6 : 1 }} onClick={() => onReady(seat, !portal.ready[seat])}>
            {portal.ready[seat] ? 'Cancelar' : seat === 0 ? 'Estoy listo' : 'Estoy lista'}
          </button>
        ))}
      </div>
    </div>
  );
}

const card: CSSProperties = {
  position: 'fixed',
  left: '50%',
  // Arriba, para no tapar el joystick ni el botón de la mano.
  top: 'max(60px, calc(env(safe-area-inset-top) + 52px))',
  transform: 'translateX(-50%)',
  width: 'min(88vw, 340px)',
  zIndex: 2,
  padding: 16,
  borderRadius: 18,
  background: COLORS.panel,
  border: `1px solid ${COLORS.line}`,
  boxShadow: `0 8px 30px ${alpha(PALETTE.dusk, 0.5)}`,
  textAlign: 'center',
};

const imageBox: CSSProperties = {
  height: 100,
  borderRadius: 12,
  marginBottom: 10,
  background: alpha(PALETTE.pink, 0.06),
  border: `1px dashed ${COLORS.line}`,
  display: 'grid',
  placeItems: 'center',
  overflow: 'hidden',
};
const image: CSSProperties = { width: '100%', height: '100%', objectFit: 'cover' };
const imagePlaceholder: CSSProperties = { font: `12px ${SANS}`, color: COLORS.muted };

const titleRow: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8, marginBottom: 4 };
const title: CSSProperties = { margin: 0, font: `italic 600 20px ${SERIF}`, color: COLORS.text };
const arrow: CSSProperties = { border: 'none', background: 'none', color: COLORS.text, font: `26px ${SANS}`, padding: '0 8px', lineHeight: 1 };
const description: CSSProperties = { margin: '0 0 8px', font: `13px ${SANS}`, color: COLORS.muted, lineHeight: 1.4 };
const statsLine: CSSProperties = { margin: '0 0 6px', font: `12px ${SANS}`, color: COLORS.muted };

const readinessRow: CSSProperties = { display: 'flex', justifyContent: 'center', gap: 14, margin: '8px 0 6px' };
const readinessItem: CSSProperties = { display: 'flex', alignItems: 'center', gap: 6, font: `12px ${SANS}`, color: COLORS.muted };
const dot = (on: boolean): CSSProperties => ({ width: 8, height: 8, borderRadius: '50%', background: on ? COLORS.ok : alpha(PALETTE.pink, 0.3) });

const bothReadyBanner: CSSProperties = { margin: '4px 0 10px', font: `600 13px ${SANS}`, color: COLORS.ok };

const buttons: CSSProperties = { display: 'flex', gap: 8, marginTop: 4 };
