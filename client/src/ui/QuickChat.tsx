import { useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { flushSync } from 'react-dom';
import { CHAT_MAX_LENGTH } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { COLORS, PALETTE, SANS, alpha } from './theme';
import { TypingDots } from './TypingDots';
import { useVisualViewport } from './useVisualViewport';

/**
 * Escribir sin abrir el chat: un botón entre el joystick y la mano abre el teclado con el campo justo encima, como en
 * las apps de mensajes (JU-20), y los últimos mensajes encima del campo. Mientras se escribe, lo demás (joystick y
 * botones) queda tapado. Lo que se manda sale como burbuja sobre la cabeza; la conversación completa sigue en el botón
 * de arriba.
 */
export function QuickChat({ net }: { net: Connection }) {
  useConnection(net);
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState('');
  const field = useRef<HTMLInputElement>(null);
  const canSend = net.status === 'online';
  const recent = net.chat.slice(-RECENT);
  const otherTyping = net.seat !== null && net.typing[net.seat === 0 ? 1 : 0];
  const view = useVisualViewport(open);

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
        <>
          {/* Mientras se escribe, lo demás queda tapado; tocar fuera cierra el teclado (el borrador queda). */}
          <div
            style={backdrop}
            onPointerDown={(e) => {
              e.preventDefault();
              field.current?.blur();
            }}
          />
          {/* Pegado al teclado: arriba, los últimos mensajes; abajo, el campo. Tocar cualquier parte que no sea el campo
              no le quita el foco: si no, la barra se cerraba sin mandar nada cuando el dedo caía apenas fuera del botón. */}
          <div style={{ ...dock, bottom: view.bottom, maxHeight: Math.max(64, view.height - 12), paddingBottom: view.bottom > 80 ? 12 : 'max(12px, env(safe-area-inset-bottom))' }} onPointerDown={keepFocus} onMouseDown={keepFocus}>
            {/* Los últimos mensajes, para contestar sin abrir la conversación entera (SV-19). */}
            {(recent.length > 0 || otherTyping) && (
              <div style={recentList}>
                {recent.map((message) => {
                  const mine = message.seat === net.seat;
                  return (
                    <div key={message.id} style={{ display: 'flex', justifyContent: mine ? 'flex-end' : 'flex-start' }}>
                      <span style={recentBubble(mine)}>{message.text}</span>
                    </div>
                  );
                })}
                {otherTyping && (
                  <div style={{ display: 'flex' }}>
                    <span style={{ ...recentBubble(false), padding: '8px 12px' }}>
                      <TypingDots color={COLORS.overlayText} />
                    </span>
                  </div>
                )}
              </div>
            )}
            <form style={bar} onSubmit={submit}>
              <input
                aria-label="Mensaje"
                ref={field}
                style={input}
                value={draft}
                onChange={(e) => {
                  setDraft(e.target.value);
                  net.typed(e.target.value);
                }}
                // Al cerrar el teclado (o tocar fuera) se va la barra; el borrador queda para la próxima.
                onBlur={() => {
                  setOpen(false);
                  net.stopTyping();
                }}
                maxLength={CHAT_MAX_LENGTH}
                placeholder="Escribe algo bonito…"
                enterKeyHint="send"
                autoComplete="off"
              />
              {/* Manda al soltar el dedo (el clic normal). Apoyar el dedo no le quita el foco al campo. */}
              <button type="submit" style={send(canSend && draft.trim().length > 0)} onPointerDown={(e) => e.preventDefault()} aria-label="Enviar">
                ➤
              </button>
            </form>
          </div>
        </>
      )}
    </>
  );
}

// Lo que no es el campo de texto no se lleva el foco.
const keepFocus = (e: { target: EventTarget; preventDefault: () => void }) => {
  if (!(e.target instanceof HTMLInputElement)) e.preventDefault();
};

const SIZE = 52;
// Cuántos mensajes recientes se ven mientras se escribe.
const RECENT = 3;
const recentList: CSSProperties = { minHeight: 0, overflowY: 'auto', flexShrink: 1, display: 'flex', flexDirection: 'column', gap: 4, marginBottom: 8, padding: '0 4px' };
const recentBubble = (mine: boolean): CSSProperties => ({
  maxWidth: '80%',
  padding: '5px 10px',
  borderRadius: 12,
  background: mine ? alpha(PALETTE.candle, 0.95) : alpha(PALETTE.dusk, 0.95),
  border: mine ? 'none' : `1px solid ${COLORS.overlayLine}`,
  color: mine ? COLORS.onCandle : COLORS.overlayText,
  font: `13px ${SANS}`,
  lineHeight: 1.3,
  overflowWrap: 'anywhere',
});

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

// Lo que tapa el juego mientras se escribe.
const backdrop: CSSProperties = { position: 'fixed', inset: 0, zIndex: 5, background: alpha(PALETTE.dusk, 0.72) };

// Pegado al borde de arriba del teclado (o abajo de la pantalla, si todavía no subió).
const dock: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  boxSizing: 'border-box',
  display: 'flex',
  flexDirection: 'column',
  zIndex: 6,
  padding: '8px 10px 8px',
};

const bar: CSSProperties = {
  flexShrink: 0,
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

// Ancho, y tan alto como la barra: un blanco cómodo para el pulgar.
const send = (enabled: boolean): CSSProperties => ({
  width: 56,
  minHeight: 44,
  borderRadius: 12,
  border: 'none',
  background: enabled ? COLORS.candle : alpha(PALETTE.pink, 0.2),
  color: enabled ? COLORS.onCandle : COLORS.muted,
  fontSize: 18,
  touchAction: 'manipulation',
});
