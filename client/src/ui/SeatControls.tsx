import { useSyncExternalStore, type CSSProperties } from 'react';
import type { InputState } from '../couple/input';
import { COLORS, SANS } from './theme';
import { useContextAction } from './ContextActions';

type Props = {
  input: InputState;
  paired?: boolean;
  // Quién maneja este teléfono: él (0) se ofrece a abrazarla, ella (1) a recostarse en su hombro.
  seat: 0 | 1;
};

// Botones de los bancos, solo cuando hacen falta: sentarse cerca de un lugar libre, levantarse, y acurrucarse juntos.
export function SeatControls({ input, seat, paired = false }: Props) {
  const status = useSyncExternalStore(input.subscribeSeat, input.getSeatStatus);
  const cuddleLabel = seat === 0 ? (status.cuddling ? 'Soltarla' : 'Abrazarla') : status.cuddling ? 'Enderezarme' : 'Recostarme';
  // Sentarse, acostarse y acurrucarse salen en el lugar de las acciones (ContextActions).
  useContextAction(
    !status.seated && status.canSit !== null && !(status.lie && paired)
      ? { id: 'sentarse', icon: status.lie ? '🛏️' : '🪑', label: status.lie ? 'Descansar' : 'Sentarse', priority: 2, run: () => input.sit(status.canSit) }
      : null,
  );
  useContextAction(
    status.seated && status.beside
      ? {
          id: 'acurrucarse',
          icon: '🤗',
          label: cuddleLabel,
          priority: 3,
          run: () => {
            input.cuddle = !input.cuddle;
          },
        }
      : null,
  );

  if (!status.seated) return null;
  return (
    <>
      {/* En el lugar del joystick: sentado no se camina. */}
      <button style={standButton} onClick={() => input.sit(null)}>
        Levantarse
      </button>
    </>
  );
}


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
