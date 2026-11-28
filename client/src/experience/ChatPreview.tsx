import { useMemo, useState } from 'react';
import { LoadingChat } from '../ui/LoadingChat';
import { QuickChat } from '../ui/QuickChat';
import { previewConnection } from './previewConnection';
import { COLORS, PALETTE, SANS, screen } from '../ui/theme';

/** Isolated conversation for checking typography and small viewports, with no game-room writes. */
export function ChatPreview() {
  const [loading, setLoading] = useState(true);
  const { net } = useMemo(() => {
    const preview = previewConnection();
    preview.net.seat = 0;
    preview.net.chat = [
      { id: 1, seat: 1, text: 'Ya estoy aquí ♡', sentAt: Date.now() - 60000 },
      { id: 2, seat: 0, text: 'Yo también. Un ratito y nos vemos en la casita.', sentAt: Date.now() - 30000 },
    ];
    return preview;
  }, []);
  return <>
    <div style={{ ...screen, alignItems: 'center', justifyContent: 'center', background: loading ? screen.background : `radial-gradient(ellipse at 30% 40%, #536b58, ${PALETTE.dusk})` }}>
      <nav aria-label="Prueba de chat" style={{ position: 'absolute', top: 16, display: 'flex', gap: 8 }}>
        {[true, false].map(value => <button key={String(value)} style={{ minHeight: 44, padding: '8px 14px', borderRadius: 14, border: `1px solid ${COLORS.line}`, background: value === loading ? COLORS.candle : COLORS.surface, color: value === loading ? COLORS.onCandle : COLORS.text, font: `600 13px ${SANS}` }} onClick={() => setLoading(value)}>{value ? 'Durante la carga' : 'Dentro del juego'}</button>)}
      </nav>
      <div style={{ position: 'absolute', top: '25%', textAlign: 'center', color: COLORS.muted, paddingInline: 24, fontSize: 13 }}>
        <div style={{ color: COLORS.text, fontSize: 18, marginBottom: 12 }}>{loading ? 'Preparando nuestro rincón…' : 'Un ratito en la casita'}</div>
        {loading ? 'Descargando el jardín · 68 %' : 'Toca el botón del chat para escribir'}
        <p style={{ fontSize: 11, opacity: .6 }}>Vista de prueba · Los mensajes se quedan aquí</p>
      </div>
    </div>
    {loading ? <LoadingChat net={net} /> : <QuickChat net={net} />}
  </>;
}
