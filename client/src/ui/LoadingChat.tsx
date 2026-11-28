import type { CSSProperties } from 'react';
import { Chat } from '../lobby/Chat';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { useVisualViewport } from './useVisualViewport';
import { COLORS, PALETTE, SANS, alpha } from './theme';

/**
 * El chat mientras se descarga el juego (Jorge, 27 nov: «que ella pueda chatear conmigo mientras se le descarga el
 * juego; eso era muy útil mientras esperábamos»): abierto abajo, sobre la cortina de carga, en cuanto hay conexión con
 * el servidor. Al entrar al jardín se va; ahí siguen la barra rápida y el chat completo.
 */
export function LoadingChat({ net }: { net: Connection }) {
  useConnection(net);
  const view = useVisualViewport(true);
  const other = net.seat === 0 ? 1 : 0;
  return (
    <section aria-label="Chat durante la carga" style={{ ...panel, bottom: `calc(${view.bottom}px + max(12px, env(safe-area-inset-bottom)))`, height: Math.min(300, view.height * .44), maxHeight: Math.max(116, view.height - 24) }}>
      <header style={header}>
        <span style={heart} aria-hidden="true">♡</span>
        <div><div style={title}>Mientras nos encontramos</div><div style={subtitle}>Pueden escribirse mientras carga el juego</div></div>
      </header>
      <Chat
        messages={net.chat}
        seat={net.seat}
        canSend={net.status === 'online'}
        onSend={(text) => net.send({ type: 'chat', text })}
        onDraft={(draft) => net.typed(draft)}
        onTyping={(focused) => !focused && net.stopTyping()}
        otherTyping={net.seat !== null && net.typing[other]}
      />
    </section>
  );
}

// Abajo, encima de la cortina (que está en zIndex 10); el texto de la cortina queda arriba, al medio de la pantalla.
const panel: CSSProperties = {
  position: 'fixed',
  left: '50%',
  transform: 'translateX(-50%)',
  width: 'calc(100% - 24px)',
  maxWidth: 460,
  boxSizing: 'border-box',
  bottom: 'max(12px, env(safe-area-inset-bottom))',
  font: `15px ${SANS}`,
  color: COLORS.text,
  zIndex: 11,
  display: 'flex',
  flexDirection: 'column',
  borderRadius: 22,
  boxShadow: '0 16px 45px #100c1855',
  background: `linear-gradient(150deg, ${alpha(PALETTE.violet, .98)}, ${PALETTE.dusk})`,
  border: `1px solid ${COLORS.line}`,
  overflow: 'hidden',
};
const header: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '14px 16px 10px', flexShrink: 0 };
const heart: CSSProperties = { display: 'grid', placeItems: 'center', width: 34, height: 34, borderRadius: 12, background: alpha(PALETTE.candle, .12), color: COLORS.candle, fontSize: 24, flexShrink: 0 };
const title: CSSProperties = { font: `600 14px ${SANS}`, color: COLORS.text };
const subtitle: CSSProperties = { font: `11px ${SANS}`, lineHeight: 1.5, marginTop: 3, color: COLORS.muted };
