import { useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { CHAT_MAX_LENGTH } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { COLORS, PALETTE, SANS, alpha } from './theme';

/**
 * Escribir sin abrir el chat: un botón entre el joystick y la mano abre una barra arriba con el teclado ya
 * abierto. Lo que se manda sale como burbuja sobre la cabeza; la conversación completa sigue en el botón de arriba.
 */
export function QuickChat({ net }: { net: Connection }) {
  useConnection(net);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const canSend = net.status === 'online';

  // El foco tiene que darse dentro del mismo toque: si no, iOS no abre el teclado.
  const show = () => {
    flushSync(() => setOpen(true));
    field.current?.focus();
  };

  const submit = (e: FormEvent) => {
    e.preventDefault();
    const text = draft.trim();
    if (!text || !canSend) return;
    net.send({ type: 'chat', text });
    setDraft('');
    field.current?.blur();
  };

  return (
    <>
      <button style={quickButton} onClick={show} aria-label="Escribir un mensaje">
        <svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
      </button>

      {open && (
        <form style={bar} onSubmit={submit}>
          <input
            ref={field}
            style={input}
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            // Al cerrar el teclado (o tocar fuera) se va la barra; el borrador queda para la próxima.
            onBlur={() => setOpen(false)}
            maxLength={CHAT_MAX_LENGTH}
            placeholder="Escribe algo bonito…"
            enterKeyHint="send"
            autoComplete="off"
          />
          {/* Sin esto, tocar «enviar» quita el foco antes del envío y la barra se cierra sin mandar nada. */}
          <button type="submit" style={send(canSend && draft.trim().length > 0)} onPointerDown={(e) => e.preventDefault()} aria-label="Enviar">
            ➤
          </button>
        </form>
      )}
    </>
  );
}

const SIZE = 52;

const quickButton: CSSProperties = {
  position: 'fixed',
  // A medio camino entre el borde derecho del joystick (152 px) y el izquierdo de la mano (100vw − 128 px).
  left: `calc(50% + 12px - ${SIZE / 2}px)`,
  // Abajo, a la misma altura que el borde inferior del joystick y de la mano.
  bottom: 'max(24px, env(safe-area-inset-bottom))',
  width: SIZE,
  height: SIZE,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.overlay,
  color: COLORS.overlayText,
  touchAction: 'manipulation',
};

const bar: CSSProperties = {
  position: 'fixed',
  top: 'max(12px, env(safe-area-inset-top))',
  left: 12,
  right: 12,
  zIndex: 5,
  display: 'flex',
  gap: 8,
  padding: 6,
  borderRadius: 16,
  background: PALETTE.dusk,
  border: `1px solid ${COLORS.overlayLine}`,
};

const input: CSSProperties = {
  flex: 1,
  minWidth: 0,
  padding: '10px 12px',
  borderRadius: 12,
  border: 'none',
  outline: 'none',
  background: alpha(PALETTE.pink, 0.08),
  color: COLORS.overlayText,
  // 16 px o más: con menos, iOS hace zoom en la página al enfocar.
  font: `16px ${SANS}`,
};

const send = (enabled: boolean): CSSProperties => ({
  width: 44,
  borderRadius: 12,
  border: 'none',
  background: enabled ? COLORS.candle : alpha(PALETTE.pink, 0.2),
  color: enabled ? COLORS.onCandle : COLORS.muted,
  fontSize: 18,
});
