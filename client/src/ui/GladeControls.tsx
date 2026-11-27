import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { FABLE, kissReadyTime } from '@shared/dance.ts';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { insideZone } from '@shared/world/world.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { COLORS, PALETTE, SANS, alpha } from './theme';

type Props = { net: Connection; world: WorldDoc; danceActive: boolean };

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
// El baile es una sorpresa: nada dice «bailar». Él dice «listo» y ella «lista».
const ready = (seat: Seat) => (seat === 0 ? 'listo' : 'lista');

/**
 * El claro de la luna: uno dice que está listo (los dos dentro del claro) y el otro también; ahí empieza el baile,
 * que es una sorpresa (nada en pantalla dice «bailar»). Al terminar la canción,
 * uno propone el beso y el otro acepta. Mientras suena la canción no hay nada en pantalla: solo mirar y leer.
 */
export function GladeControls({ net, world, danceActive }: Props) {
  useConnection(net);
  // Las posiciones y la hora de la canción cambian sin avisar a la interfaz: se miran unas veces por segundo.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 400);
    return () => window.clearInterval(timer);
  }, []);

  // Después del baile, «Estoy listo» no vuelve enseguida (no interrumpe el momento): recién cuando salen del claro y
  // vuelven a entrar. Si se recarga ya de noche (ya bailaron) estando en el claro, también espera a que salgan.
  const waitingToLeave = useRef(net.night === true);

  const glade = world.zones.find((zone) => zone.trigger === 'dance');
  const me = net.seat;
  // Abrazados (o en otra interacción), el claro no ofrece nada.
  if (!glade || me === null || net.together) return null;
  const other: Seat = me === 0 ? 1 : 0;
  // Las invitaciones a besarse, abrazarse… fuera del baile son de TogetherControls.
  const proposal = net.proposal && (net.proposal.kind === 'dance' || net.proposal.kind === 'kiss') ? net.proposal : null;
  const dance = net.dance;

  if (proposal && proposal.from === other) {
    const question = proposal.kind === 'dance' ? `${name(other)} está ${ready(other)}` : `${name(other)} quiere besarte`;
    return (
      <div style={card}>
        <p style={cardText}>{question}</p>
        <div style={row}>
          <button style={secondary} onClick={() => net.send({ type: 'respond', accept: false })}>
            Ahora no
          </button>
          <button style={primary} onClick={() => net.send({ type: 'respond', accept: true })}>
            {proposal.kind === 'dance' ? `Estoy ${ready(me)}` : 'Besar 💋'}
          </button>
        </div>
      </div>
    );
  }

  if (proposal && proposal.from === me) {
    return (
      <div style={card}>
        <p style={cardText}>Esperando a {name(other)}…</p>
        <button style={secondary} onClick={() => net.send({ type: 'respond', accept: false })}>
          Cancelar
        </button>
      </div>
    );
  }

  if (dance?.zoneId) waitingToLeave.current = true;
  if (dance?.zoneId) {
    // Al terminar los pasos se toman de las manos y, un momento después, aparece el beso. Durante el beso, nada.
    const songTime = (net.serverNow() - dance.startsAt) / 1000;
    if (dance.kissAt !== undefined || songTime < kissReadyTime(FABLE)) return null;
    return (
      <div style={pillRow}>
        <button style={quiet} onClick={() => net.send({ type: 'stopDance' })}>
          Volver
        </button>
        <button style={pill} onClick={() => net.send({ type: 'propose', kind: 'kiss' })}>
          Besar 💋
        </button>
      </div>
    );
  }

  if (danceActive) return null;
  const bodies = net.snapshot?.bodies;
  const bothInside = bodies?.every((body) => insideZone(glade, body.x, body.z)) ?? false;
  if (!bothInside) {
    waitingToLeave.current = false;
    return null;
  }
  if (waitingToLeave.current) return null;
  return (
    <div style={pillRow}>
      <button style={pill} onClick={() => net.send({ type: 'propose', kind: 'dance' })}>
        Estoy {ready(me)}
      </button>
    </div>
  );
}

// Encima del botón del chat, entre el joystick y la mano (como «Sentarse»).
const bottom = 'calc(max(24px, env(safe-area-inset-bottom)) + 68px)';

const pillRow: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom,
  transform: 'translateX(calc(-50% + 12px))',
  display: 'flex',
  gap: 8,
  alignItems: 'center',
};

const pill: CSSProperties = {
  padding: '11px 20px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.candle,
  color: COLORS.onCandle,
  font: `600 15px ${SANS}`,
  whiteSpace: 'nowrap',
  touchAction: 'manipulation',
};

const quiet: CSSProperties = {
  ...pill,
  background: COLORS.overlay,
  color: COLORS.overlayText,
  font: `500 14px ${SANS}`,
  padding: '10px 16px',
};

const card: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom,
  transform: 'translateX(-50%)',
  width: 'min(84vw, 300px)',
  padding: '12px 14px',
  borderRadius: 18,
  background: alpha(PALETTE.dusk, 0.9),
  border: `1px solid ${COLORS.line}`,
  textAlign: 'center',
  display: 'flex',
  flexDirection: 'column',
  gap: 10,
  alignItems: 'center',
};

const cardText: CSSProperties = { margin: 0, font: `600 15px ${SANS}`, color: COLORS.text };
const row: CSSProperties = { display: 'flex', gap: 8, width: '100%' };
const primary: CSSProperties = { flex: 1, height: 42, borderRadius: 12, border: 'none', background: COLORS.candle, color: COLORS.onCandle, font: `600 15px ${SANS}` };
const secondary: CSSProperties = { flex: 1, height: 42, borderRadius: 12, border: `1px solid ${COLORS.line}`, background: 'transparent', color: COLORS.text, font: `500 14px ${SANS}` };
