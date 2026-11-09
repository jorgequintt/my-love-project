import { useEffect, useState, type CSSProperties } from 'react';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { onGoldenCaught } from '../experience/golden';
import { SANS } from './theme';

/** El cartel cuando alguien atrapa al conejito dorado: corto, dorado, y se va solo. */
export function GoldenToast({ own }: { own: Seat | null }) {
  const [who, setWho] = useState<Seat | null>(null);
  useEffect(() => {
    let timer = 0;
    const off = onGoldenCaught((seat) => {
      setWho(seat);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setWho(null), 4000);
    });
    return () => {
      off();
      window.clearTimeout(timer);
    };
  }, []);
  if (who === null) return null;
  const text = who === own ? '¡Atrapaste al conejito dorado!' : `¡${DISPLAY_NAMES[who === 0 ? 'el' : 'ella']} atrapó al conejito dorado!`;
  return (
    <div style={toast} aria-live="polite">
      <span style={{ fontSize: 22 }}>🐰✨</span>
      {text}
    </div>
  );
}

const toast: CSSProperties = {
  position: 'fixed',
  top: 'calc(max(12px, env(safe-area-inset-top)) + 54px)',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 6,
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  padding: '10px 18px',
  borderRadius: 999,
  background: 'linear-gradient(180deg, #ffe08a, #e8b44a)',
  color: '#4a2e10',
  font: `700 15px ${SANS}`,
  whiteSpace: 'nowrap',
  boxShadow: '0 4px 18px rgba(255, 210, 110, 0.45)',
  pointerEvents: 'none',
};
