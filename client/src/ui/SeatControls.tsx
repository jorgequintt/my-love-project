import { useSyncExternalStore, type CSSProperties } from 'react';
import type { InputState } from '../couple/input';
import { COLORS, PALETTE, SANS, alpha } from './theme';

type Props = {
  input: InputState;
  // Quién maneja este teléfono: él (0) se ofrece a abrazarla, ella (1) a recostarse en su hombro.
  seat: 0 | 1;
};

// Botones de los bancos, solo cuando hacen falta: sentarse cerca de un lugar libre, levantarse, y acurrucarse juntos.
export function SeatControls({ input, seat }: Props) {
  const status = useSyncExternalStore(input.subscribeSeat, input.getSeatStatus);

  if (!status.seated) {
    if (status.canSit === null) return null;
    return (
      <button style={pill} onClick={() => input.sit(status.canSit)}>
        {status.lie ? 'Acostarse' : 'Sentarse'}
      </button>
    );
  }

  const cuddleLabel = seat === 0 ? (status.cuddling ? 'Soltarla' : 'Abrazarla') : status.cuddling ? 'Enderezarme' : 'Recostarme';
  return (
    <>
      {/* En el lugar del joystick: sentado no se camina. */}
      <button style={standButton} onClick={() => input.sit(null)}>
        Levantarse
      </button>
      {status.beside && (
        <button
          style={{ ...pill, background: status.cuddling ? COLORS.overlay : COLORS.candle, color: status.cuddling ? COLORS.overlayText : COLORS.onCandle }}
          onClick={() => {
            input.cuddle = !input.cuddle;
          }}
        >
          {cuddleLabel}
        </button>
      )}
    </>
  );
}

const pill: CSSProperties = {
  position: 'fixed',
  left: '50%',
  // Encima del botón del chat, entre el joystick y la mano.
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 68px)',
  transform: 'translateX(calc(-50% + 12px))',
  padding: '10px 18px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.candle,
  color: COLORS.onCandle,
  font: `600 14px ${SANS}`,
  whiteSpace: 'nowrap',
  touchAction: 'manipulation',
};

const standButton: CSSProperties = {
  position: 'fixed',
  left: 24,
  bottom: 'max(24px, env(safe-area-inset-bottom))',
  width: 104,
  height: 104,
  borderRadius: '50%',
  border: `1px solid ${COLORS.overlayLine}`,
  background: COLORS.overlay,
  color: COLORS.overlayText,
  font: `600 14px ${SANS}`,
  touchAction: 'manipulation',
};
