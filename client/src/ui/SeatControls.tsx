import type { Connection } from '../net/Connection';
import type { BenchSpot } from '@shared/benches.ts';
import { coupleView } from '../couple/Couple';
import { useSyncExternalStore, type CSSProperties } from 'react';
import type { InputState } from '../couple/input';
import { COLORS, SANS } from './theme';
import { useContextAction } from './ContextActions';

type Props = {
  input: InputState;
  paired?: boolean;
  net?: Connection | null;
  seats: readonly BenchSpot[];
  // Quién maneja este teléfono: él (0) se ofrece a abrazarla, ella (1) a recostarse en su hombro.
  seat: 0 | 1;
};

const noSubscribe = () => () => {};
const noVersion = () => 0;

// Botones de los bancos, solo cuando hacen falta: sentarse cerca de un lugar libre, levantarse, y acurrucarse juntos.
export function SeatControls({ input, seat, seats, net, paired = false }: Props) {
  useSyncExternalStore(net?.subscribe ?? noSubscribe, net?.getVersion ?? noVersion);
  const status = useSyncExternalStore(input.subscribeSeat, input.getSeatStatus);
  const busy = !!net?.together || !!net?.proposal || !!net?.dance;
  const sit = () => input.sit(status.canSit);
  const distance = () => {
    const spot = seats[status.canSit ?? coupleView.seat[seat] ?? -1];
    const pair = spot ? seats.filter(s => s.bench === spot.bench) : [];
    if (!pair.length) return Infinity;
    const x = pair.reduce((sum, s) => sum + s.x, 0) / pair.length, z = pair.reduce((sum, s) => sum + s.z, 0) / pair.length;
    return Math.hypot(coupleView.x[seat] - x, coupleView.z[seat] - z);
  };
  const cuddleLabel = status.cuddling ? 'Enderezarnos' : seat === 0 ? 'En mi hombro' : 'En tu hombro';
  // Sentarse, acostarse y acurrucarse salen en el lugar de las acciones (ContextActions).
  useContextAction(
    !busy && !status.seated && status.canSit !== null && !(status.lie && paired)
      ? { id: 'sentarse', icon: status.lie ? '🛏️' : '🪑', label: status.lie ? 'Descansar' : 'Sentarse', priority: 6, distance, run: sit }
      : null,
  );
  useContextAction(
    !busy && status.seated && status.beside && !status.lie
      ? {
          id: 'acurrucarse',
          icon: '🤗',
          label: cuddleLabel,
          priority: 3,
          distance,
          run: () => {
            if (net && paired) net.send({ type: 'seatedShoulder', leaning: !status.cuddling });
            else input.cuddle = !input.cuddle;
          },
        }
      : null,
  );

  if (!status.seated || busy) return null;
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
