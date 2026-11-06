import { useEffect, useState, type CSSProperties } from 'react';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import type { KeepChange } from '@shared/keep.ts';
import type { Connection } from '../net/Connection';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import type { KeepStore } from './store';

/**
 * «Mientras no estabas» (SC-70): al entrar, un aviso con lo que hizo el otro desde la última vez que se entró en este
 * teléfono (notitas, cartas, muebles, pintura, flores, regalitos, adornos). Se espera a tener lo del servidor (o unos
 * segundos sin conexión). Se toca para cerrar; se va solo.
 */
const WAIT_MS = 5000;
const SHOW_MS = 12_000;

export function Summary({ keep, net, seat, room }: { keep: KeepStore; net: Connection; seat: Seat; room: string }) {
  const [text, setText] = useState<string | null>(null);
  const storageKey = `mlp.visto.${room}.${seat}`;

  useEffect(() => {
    let lastSeen = Date.now();
    try {
      lastSeen = Number(localStorage.getItem(storageKey)) || Date.now();
    } catch {
      // Sin almacenamiento: no hay «última vez».
    }
    const show = () => {
      const other: Seat = seat === 0 ? 1 : 0;
      const summary = summarize(keep.changesSince(lastSeen, other));
      if (summary) setText(`Mientras no estabas, ${DISPLAY_NAMES[other === 0 ? 'el' : 'ella']} ${summary} ♡`);
    };
    // Cuando ya se tiene lo del servidor (o sin conexión, después de un rato).
    const timer = window.setTimeout(show, WAIT_MS);
    const off = net.onMessage((message) => {
      if (message.type === 'keepChanges') {
        window.clearTimeout(timer);
        window.setTimeout(show, 600);
        off();
      }
    });
    // Ahora sí, se está: se anota cada tanto y al salir.
    const mark = () => {
      try {
        localStorage.setItem(storageKey, String(Date.now()));
      } catch {
        // Nada.
      }
    };
    const every = window.setInterval(mark, 20_000);
    // Al cerrar, o al pasar a segundo plano (la app instalada del iPhone no siempre avisa que se cierra).
    const hidden = () => document.visibilityState === 'hidden' && mark();
    window.addEventListener('pagehide', mark);
    document.addEventListener('visibilitychange', hidden);
    return () => {
      window.clearTimeout(timer);
      off();
      window.clearInterval(every);
      window.removeEventListener('pagehide', mark);
      document.removeEventListener('visibilitychange', hidden);
    };
  }, [keep, net, seat, storageKey]);

  useEffect(() => {
    if (!text) return;
    const timer = window.setTimeout(() => setText(null), SHOW_MS);
    return () => window.clearTimeout(timer);
  }, [text]);

  if (!text) return null;
  return (
    <button style={card} onClick={() => setText(null)}>
      {text}
    </button>
  );
}

// Lo que hizo, en una frase.
export function summarize(changes: KeepChange[]) {
  const sets = changes.filter((c): c is Extract<KeepChange, { op: 'set' }> => c.op === 'set');
  const newOnes = (kind: string, field: string) => new Set(sets.filter((c) => c.kind === kind && field in c.fields).map((c) => c.key)).size;
  const parts: string[] = [];
  const count = (n: number, one: string, many: string) => n > 0 && parts.push(n === 1 ? one : many.replace('#', String(n)));
  count(newOnes('notita', 'texto'), 'te dejó una notita', 'te dejó # notitas');
  count(newOnes('carta', 'titulo'), 'te escribió una carta (está en el buzón)', 'te escribió # cartas (están en el buzón)');
  count(newOnes('mueble', 'item'), 'puso algo en la casita', 'puso # cosas en la casita');
  if (sets.some((c) => c.kind === 'pintura')) parts.push('pintó la casita');
  count(newOnes('planta', 'tipo'), 'plantó una flor', 'plantó # flores');
  count(newOnes('encontrado', 'por'), 'encontró un regalito', 'encontró # regalitos');
  count(newOnes('hecho', 'item'), 'armó un adorno', 'armó # adornos');
  if (parts.length === 0) return null;
  return parts.length === 1 ? parts[0] : `${parts.slice(0, -1).join(', ')} y ${parts[parts.length - 1]}`;
}

const card: CSSProperties = {
  position: 'fixed',
  top: 'calc(max(12px, env(safe-area-inset-top)) + 40px)',
  left: 16,
  right: 16,
  margin: '0 auto',
  maxWidth: 360,
  zIndex: 7,
  padding: '12px 16px',
  borderRadius: 16,
  border: `1px solid ${alpha(PALETTE.pink, 0.5)}`,
  background: alpha(PALETTE.dusk, 0.9),
  color: COLORS.text,
  font: `500 14px ${SANS}`,
  lineHeight: 1.4,
  textAlign: 'center',
};
