import type { CSSProperties } from 'react';
import { Chat } from '../lobby/Chat';
import type { Connection } from '../net/Connection';
import { useConnection } from '../net/useConnection';
import { COLORS, PALETTE, SANS, alpha } from './theme';

/**
 * El chat mientras se descarga el juego (Jorge, 27 nov: «que ella pueda chatear conmigo mientras se le descarga el
 * juego; eso era muy útil mientras esperábamos»): abierto abajo, sobre la cortina de carga, en cuanto hay conexión con
 * el servidor. Al entrar al jardín se va; ahí siguen la barra rápida y el chat completo.
 */
export function LoadingChat({ net }: { net: Connection }) {
  useConnection(net);
  const other = net.seat === 0 ? 1 : 0;
  return (
    <div style={panel}>
      <div style={header}>Mientras se descarga, pueden escribirse</div>
      <Chat
        messages={net.chat}
        seat={net.seat}
        canSend={net.status === 'online'}
        onSend={(text) => net.send({ type: 'chat', text })}
        onDraft={(draft) => net.typed(draft)}
        onTyping={(focused) => !focused && net.stopTyping()}
        otherTyping={net.seat !== null && net.typing[other]}
      />
    </div>
  );
}

// Abajo, encima de la cortina (que está en zIndex 10); el texto de la cortina queda arriba, al medio de la pantalla.
const panel: CSSProperties = {
  position: 'fixed',
  left: 12,
  right: 12,
  bottom: 'max(12px, env(safe-area-inset-bottom))',
  height: 'min(42%, 320px)',
  minHeight: 220,
  zIndex: 11,
  display: 'flex',
  flexDirection: 'column',
  borderRadius: 16,
  background: alpha(PALETTE.dusk, 0.96),
  border: `1px solid ${COLORS.line}`,
  overflow: 'hidden',
};
const header: CSSProperties = { padding: '10px 16px 0', font: `600 13px ${SANS}`, color: COLORS.muted };
