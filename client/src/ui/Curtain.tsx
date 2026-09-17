import { useEffect, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { COLORS, SANS, screen } from './theme';

export const CURTAIN_FADE_MS = 450;
// El texto de la cortina solo aparece si la espera se alarga: en una espera corta, cualquier texto sería un parpadeo.
const MESSAGE_DELAY_MS = 900;

type Props = {
  visible: boolean;
  // Se llama cuando la cortina tapa por completo, y otra vez si cambia `coverKey` mientras sigue tapando.
  onCovered?: () => void;
  coverKey?: string;
  message?: ReactNode;
};

/**
 * Tapa los cambios de vista: sube, se cambia lo de abajo sin que se vea, y baja cuando lo nuevo ya está listo.
 * Empieza tapando, así la primera vista también aparece con un fundido.
 */
export function Curtain({ visible, onCovered, coverKey, message }: Props) {
  const covered = useRef(true);
  const onCoveredRef = useRef(onCovered);
  onCoveredRef.current = onCovered;
  const [showMessage, setShowMessage] = useState(false);

  useEffect(() => {
    if (!visible) {
      covered.current = false;
      return;
    }
    if (covered.current) {
      onCoveredRef.current?.();
      return;
    }
    const timer = window.setTimeout(() => {
      covered.current = true;
      onCoveredRef.current?.();
    }, CURTAIN_FADE_MS);
    return () => window.clearTimeout(timer);
  }, [visible, coverKey]);

  useEffect(() => {
    if (!visible) {
      setShowMessage(false);
      return;
    }
    const timer = window.setTimeout(() => setShowMessage(true), MESSAGE_DELAY_MS);
    return () => window.clearTimeout(timer);
  }, [visible]);

  return (
    <div style={{ ...curtain, opacity: visible ? 1 : 0, pointerEvents: visible ? 'auto' : 'none' }} aria-hidden={!visible}>
      <div style={{ ...messageStyle, opacity: showMessage && message ? 1 : 0 }}>{message}</div>
    </div>
  );
}

const curtain: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 10,
  display: 'grid',
  placeItems: 'center',
  // El mismo fondo del ingreso y la sala de espera: al pasar de una a la cortina no se nota el cambio.
  background: screen.background,
  transition: `opacity ${CURTAIN_FADE_MS}ms ease`,
};

const messageStyle: CSSProperties = {
  font: `14px ${SANS}`,
  color: COLORS.muted,
  transition: 'opacity 600ms ease',
  textAlign: 'center',
  paddingInline: 24,
};
