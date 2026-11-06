import type { CSSProperties } from 'react';
import { DISPLAY_NAMES } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { COLORS, PALETTE, alpha } from './theme';

/**
 * La marca discreta de arriba (SC-5): si el otro está en el jardín. Sin conexión no asusta: solo dice que está sola
 * (o solo), sin rojos ni avisos.
 */
export function Presence({ net }: { net: Connection }) {
  useConnection(net);
  const partner = net.seat === null ? null : net.seat === 0 ? 1 : 0;
  const partnerName = DISPLAY_NAMES[partner === 0 ? 'el' : 'ella'];
  const online = net.status === 'online';
  const here = online && partner !== null && net.connected[partner];
  return (
    <div style={pill} aria-live="polite">
      <span style={dot(here)} />
      {here ? `${partnerName} está aquí` : online ? `${partnerName} no está` : 'Sin conexión'}
    </div>
  );
}

const pill: CSSProperties = {
  position: 'fixed',
  top: 'max(12px, env(safe-area-inset-top))',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 3,
  display: 'flex',
  alignItems: 'center',
  gap: 6,
  height: 26,
  padding: '0 10px',
  borderRadius: 13,
  background: COLORS.overlay,
  border: `1px solid ${COLORS.overlayLine}`,
  color: COLORS.overlayText,
  font: '500 12px system-ui, sans-serif',
  pointerEvents: 'none',
  whiteSpace: 'nowrap',
};

const dot = (on: boolean): CSSProperties => ({
  width: 7,
  height: 7,
  borderRadius: '50%',
  background: on ? PALETTE.pink : alpha(PALETTE.candle, 0.35),
  boxShadow: on ? `0 0 6px ${PALETTE.pink}` : 'none',
});
