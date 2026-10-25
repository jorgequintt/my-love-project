import type { CSSProperties } from 'react';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { MINIGAMES, minigameById, type MinigameId, type MinigameStats } from '@shared/minigames/catalog.ts';
import type { PortalState } from '@shared/portal.ts';
import { COLORS, PALETTE, SANS, SERIF, alpha } from '../ui/theme';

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
 * Pequeño y arriba, para que se sigan leyendo las burbujas del chat: el juego (se cambia con las flechas),
 * el marcador con un punto que se enciende cuando cada uno está listo, y el botón.
 * Cambiar de juego reinicia el «listo» de los dos.
 */
export function PortalPanel({ portal, stats, seats, onReady, onSelect }: Props) {
  const game = minigameById(portal.game) ?? MINIGAMES[0];
  const index = MINIGAMES.indexOf(game);
  const step = (delta: number) => onSelect(MINIGAMES[(index + delta + MINIGAMES.length) % MINIGAMES.length].id);
  const record = stats.games[game.id];
  const teamBest = record?.best[0]?.label ?? record?.best[1]?.label;

  return (
    <div style={card}>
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

      <div style={scoreRow}>
        <span style={player}>
          <span style={dot(portal.ready[0])} />
          {name(0)}
        </span>
        <span style={score}>{game.coop ? (teamBest ? `Récord ${teamBest}` : 'En equipo') : record ? `${record.wins[0]} – ${record.wins[1]}` : '0 – 0'}</span>
        <span style={player}>
          {name(1)}
          <span style={dot(portal.ready[1])} />
        </span>
      </div>

      {seats.map((seat) => (
        <button key={seat} style={readyButton(portal.ready[seat])} onClick={() => onReady(seat, !portal.ready[seat])}>
          {portal.ready[seat] ? (seat === 0 ? 'Listo ✓' : 'Lista ✓') : seat === 0 ? 'Estoy listo' : 'Estoy lista'}
        </button>
      ))}
    </div>
  );
}

const card: CSSProperties = {
  position: 'fixed',
  left: '50%',
  // Arriba, entre los botones de la esquina y las burbujas de chat.
  top: 'max(56px, calc(env(safe-area-inset-top) + 48px))',
  transform: 'translateX(-50%)',
  width: 'min(78vw, 280px)',
  zIndex: 2,
  padding: '8px 10px 10px',
  borderRadius: 16,
  background: alpha(PALETTE.dusk, 0.82),
  border: `1px solid ${COLORS.line}`,
  boxShadow: `0 6px 20px ${alpha(PALETTE.dusk, 0.4)}`,
  textAlign: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
};

const titleRow: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between' };
const title: CSSProperties = { margin: 0, font: `italic 600 18px ${SERIF}`, color: COLORS.text };
// Zona de toque cómoda aunque la flecha se vea pequeña.
const arrow: CSSProperties = { border: 'none', background: 'none', color: COLORS.text, font: `24px ${SANS}`, width: 36, height: 30, lineHeight: 1 };

const scoreRow: CSSProperties = { display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px', font: `12px ${SANS}`, color: COLORS.muted };
const player: CSSProperties = { display: 'flex', alignItems: 'center', gap: 5 };
const score: CSSProperties = { font: `600 14px ${SANS}`, color: COLORS.text };
const dot = (on: boolean): CSSProperties => ({
  width: 8,
  height: 8,
  borderRadius: '50%',
  background: on ? COLORS.ok : alpha(PALETTE.pink, 0.25),
  transition: 'background 0.2s',
});

const readyButton = (ready: boolean): CSSProperties => ({
  height: 38,
  borderRadius: 12,
  border: ready ? `1px solid ${COLORS.ok}` : 'none',
  background: ready ? 'transparent' : COLORS.candle,
  color: ready ? COLORS.ok : COLORS.onCandle,
  font: `600 14px ${SANS}`,
});
