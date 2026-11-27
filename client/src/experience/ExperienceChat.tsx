import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { Chat } from '../lobby/Chat';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { Screen } from '../ui/Screen';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';

/**
 * Chat dentro de la experiencia, sin tapar la escena: un botón pequeño arriba a la derecha.
 * Lo que se escribe aparece como burbuja sobre cada personaje (ver `ChatBubbles`); tocar el
 * botón abre la conversación completa para revisar los últimos mensajes.
 */
export function ExperienceChat({ net, top }: { net: Connection; top: string }) {
  useConnection(net);
  const [open, setOpen] = useState(false);
  const [unread, setUnread] = useState(0);
  const openRef = useRef(open);
  openRef.current = open;

  useEffect(
    () =>
      net.onMessage((message) => {
        if (message.type !== 'chat' || message.message.seat === net.seat || openRef.current) return;
        setUnread((count) => count + 1);
      }),
    [net],
  );

  const show = () => {
    setOpen(true);
    setUnread(0);
  };

  return (
    <>
      <button style={{ ...chatButton, top }} onClick={show} aria-label="Abrir chat">
        <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinejoin="round" aria-hidden="true">
          <path d="M4 5h16v11H9l-5 4z" />
        </svg>
        {unread > 0 && <span style={badge} />}
      </button>

      {open && (
        <Screen style={{ background: alpha(PALETTE.dusk, 0.55), zIndex: 5 }}>
          {/* Tocar la escena por encima cierra el chat. */}
          <div style={{ flex: 1 }} onClick={() => setOpen(false)} />
          <div style={sheet}>
            <div style={sheetHeader}>
              <span>Chat</span>
              <button style={closeChat} onClick={() => setOpen(false)} aria-label="Cerrar chat">
                ✕
              </button>
            </div>
            <Chat
              messages={net.chat}
              seat={net.seat}
              canSend={net.status === 'online'}
              onSend={(text) => net.send({ type: 'chat', text })}
              onDraft={(draft) => net.typed(draft)}
              onTyping={(focused) => !focused && net.stopTyping()}
              otherTyping={net.seat !== null && net.typing[net.seat === 0 ? 1 : 0]}
            />
          </div>
        </Screen>
      )}
    </>
  );
}

const chatButton: CSSProperties = {
  position: 'fixed',
  right: 16,
  zIndex: 3,
  width: 38,
  height: 34,
  display: 'grid',
  placeItems: 'center',
  borderRadius: 8,
  border: `1px solid ${COLORS.overlayLine}`,
  background: COLORS.overlay,
  color: COLORS.overlayText,
};

const badge: CSSProperties = {
  position: 'absolute',
  top: -3,
  right: -3,
  width: 10,
  height: 10,
  borderRadius: '50%',
  background: COLORS.candle,
};

const sheet: CSSProperties = {
  margin: '0 12px 12px',
  height: 'min(45%, 380px)',
  minHeight: 230,
  display: 'flex',
  flexDirection: 'column',
  borderRadius: 16,
  background: alpha(PALETTE.dusk, 0.96),
  border: `1px solid ${COLORS.line}`,
  overflow: 'hidden',
};

const sheetHeader: CSSProperties = {
  display: 'flex',
  justifyContent: 'space-between',
  alignItems: 'center',
  padding: '8px 8px 0 16px',
  font: `600 13px ${SANS}`,
  color: COLORS.muted,
};

const closeChat: CSSProperties = { border: 'none', background: 'none', color: COLORS.muted, fontSize: 16, padding: 8 };
