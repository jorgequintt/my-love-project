import './Chat.css';
import { useEffect, useRef, useState, type CSSProperties, type FormEvent } from 'react';
import { CHAT_MAX_LENGTH, DISPLAY_NAMES, type ChatMessage, type Seat } from '@shared/protocol.ts';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { TypingDots } from '../ui/TypingDots';

type Props = {
  messages: ChatMessage[];
  seat: Seat | null;
  canSend: boolean;
  onSend: (text: string) => void;
  onTyping?: (typing: boolean) => void;
  // Cada cambio del borrador (para avisarle al otro que se escribe) y si el otro está escribiendo.
  onDraft?: (draft: string) => void;
  otherTyping?: boolean;
  autoFocus?: boolean;
};

const time = (at: number) => new Date(at).toLocaleTimeString('es', { hour: '2-digit', minute: '2-digit' });

export function Chat({ messages, seat, canSend, onSend, onTyping, onDraft, otherTyping, autoFocus }: Props) {
  const [draft, setDraft] = useState('');
  const list = useRef<HTMLDivElement>(null);

  // Siempre al último mensaje, también cuando el teclado achica la pantalla.
  useEffect(() => {
    const node = list.current;
    if (!node) return;
    const scroll = () => node.scrollTo({ top: node.scrollHeight });
    scroll();
    window.visualViewport?.addEventListener('resize', scroll);
    return () => window.visualViewport?.removeEventListener('resize', scroll);
  }, [messages.length, otherTyping]);

  const submit = (event: FormEvent) => {
    event.preventDefault();
    const text = draft.trim();
    if (!text || !canSend) return;
    onSend(text);
    setDraft('');
    onDraft?.('');
  };

  return (
    <div style={container}>
      <div className="casita-chat-history" ref={list} style={scroller} role="log" aria-label="Mensajes" aria-live="polite">
        {messages.length === 0 && <div style={empty}><span style={{ display: 'block', fontSize: 22, color: COLORS.candle, marginBottom: 8 }} aria-hidden="true">♡</span>Un pequeño hola para empezar.</div>}
        {messages.map((message, index) => {
          const mine = message.seat === seat;
          const previous = messages[index - 1];
          const grouped = previous?.seat === message.seat && message.sentAt - previous.sentAt < 5 * 60 * 1000;
          return (
            <div
              key={message.id}
              style={{
                ...bubbleRow,
                justifyContent: mine ? 'flex-end' : 'flex-start',
                marginTop: grouped ? 3 : 12,
              }}
            >
              <div style={bubble(mine)}>
                {!grouped && <div style={author(mine)}>{`${mine ? 'Tú' : DISPLAY_NAMES[message.seat === 0 ? 'el' : 'ella']} · ${time(message.sentAt)}`}</div>}
                {message.text}
              </div>
            </div>
          );
        })}
        {otherTyping && (
          <div style={{ ...bubbleRow, marginTop: 8 }}>
            <div style={{ ...bubble(false), padding: '10px 14px' }}>
              <TypingDots color={COLORS.text} />
            </div>
          </div>
        )}
      </div>
      <form style={composer} onSubmit={submit}>
        <input
          style={field}
          aria-label="Mensaje"
          value={draft}
          onChange={(e) => {
            setDraft(e.target.value);
            onDraft?.(e.target.value);
          }}
          maxLength={CHAT_MAX_LENGTH}
          placeholder={canSend ? 'Escribe un mensaje' : 'Conectando…'}
          enterKeyHint="send"
          autoFocus={autoFocus}
          onFocus={() => onTyping?.(true)}
          onBlur={() => onTyping?.(false)}
        />
        {/* Sin esto, tocar Enviar quita el foco: el teclado se cierra y la pantalla salta antes del clic. */}
        <button
          style={send(canSend && draft.trim().length > 0)}
          onPointerDown={(e) => e.preventDefault()}
          disabled={!canSend || !draft.trim()}
          aria-label="Enviar"
        >
          <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true"><path d="m5 12 14-7-5 14-3-6-6-1Z" /><path d="m11 13 8-8" /></svg>
        </button>
      </form>
    </div>
  );
}

// El historial se encoge con el teclado; el campo y Enviar conservan su espacio.
const container: CSSProperties = {
  flex: '1 1 auto',
  minHeight: 0,
  font: `15px ${SANS}`,
  color: COLORS.text,
  lineHeight: 1.45,
  display: 'flex',
  flexDirection: 'column',
};
const scroller: CSSProperties = {
  flex: 1,
  display: 'flex',
  flexDirection: 'column',
  minHeight: 0,
  overflowY: 'auto',
  padding: '4px 16px 12px',
  WebkitOverflowScrolling: 'touch',
};
const empty: CSSProperties = {
  textAlign: 'center',
  color: COLORS.muted,
  margin: 'auto',
  padding: '20px 12px',
  maxWidth: 230,
  fontSize: 13,
  lineHeight: 1.5,
};
const bubbleRow: CSSProperties = { display: 'flex', flexShrink: 0 };
const bubble = (mine: boolean): CSSProperties => ({
  maxWidth: '78%',
  padding: '8px 12px',
  borderRadius: 16,
  borderBottomRightRadius: mine ? 4 : 16,
  borderBottomLeftRadius: mine ? 16 : 4,
  background: mine ? alpha(PALETTE.candle, 0.92) : alpha(PALETTE.pink, 0.1),
  color: mine ? COLORS.onCandle : COLORS.text,
  whiteSpace: 'pre-wrap',
  overflowWrap: 'anywhere',
  lineHeight: 1.35,
});
const author = (mine: boolean): CSSProperties => ({
  fontSize: 11,
  marginBottom: 2,
  opacity: mine ? 0.7 : 0.55,
});
const composer: CSSProperties = {
  flexShrink: 0,
  display: 'flex',
  gap: 8,
  padding: '10px 12px 12px',
  alignItems: 'center',
  borderTop: `1px solid ${COLORS.line}`,
};
// 16px o más: con menos, Safari hace zoom al enfocar el campo.
const field: CSSProperties = {
  flex: 1,
  minWidth: 0,
  font: `16px ${SANS}`,
  padding: '10px 14px',
  borderRadius: 20,
  border: `1px solid ${COLORS.line}`,
  background: COLORS.surface,
  color: COLORS.text,
  outline: 'none',
};
const send = (enabled: boolean): CSSProperties => ({
  width: 44,
  height: 44,
  flexShrink: 0,
  display: 'grid',
  placeItems: 'center',
  touchAction: 'manipulation',
  borderRadius: '50%',
  border: 'none',
  font: `18px ${SANS}`,
  background: enabled ? COLORS.accent : alpha(PALETTE.candle, 0.3),
  color: COLORS.onAccent,
});
