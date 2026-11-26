import type { CSSProperties } from 'react';

// Los tres puntitos de «está escribiendo», que suben y bajan uno detrás del otro.
const KEYFRAMES = `@keyframes mlp-typing {
  0%, 60%, 100% { transform: translateY(0); opacity: 0.45; }
  30% { transform: translateY(-3px); opacity: 1; }
}`;

export function TypingDots({ size = 6, color = 'currentColor' }: { size?: number; color?: string }) {
  return (
    <span style={row} role="status" aria-label="Está escribiendo">
      <style>{KEYFRAMES}</style>
      {[0, 1, 2].map((i) => (
        <span key={i} style={{ ...dot, width: size, height: size, background: color, animationDelay: `${i * 0.18}s` }} />
      ))}
    </span>
  );
}

const row: CSSProperties = { display: 'inline-flex', alignItems: 'center', gap: 4, height: 14 };
const dot: CSSProperties = { borderRadius: '50%', animation: 'mlp-typing 1.2s ease-in-out infinite' };
