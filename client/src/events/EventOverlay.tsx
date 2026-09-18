import { useSyncExternalStore, type CSSProperties } from 'react';
import { useFrame } from '@react-three/fiber';
import { COLORS, PALETTE, SERIF, alpha } from '../ui/theme';
import { OVERLAY_FADE_MS, type EffectsStore, type OverlayEntry, type OverlayStore } from './director';

// Textos y fotos de los eventos, sobre la escena. No interceptan toques: se puede seguir caminando.
export function EventOverlay({ overlay }: { overlay: OverlayStore }) {
  const entries = useSyncExternalStore(overlay.subscribe, overlay.getEntries);
  return (
    <div style={root}>
      {entries.map((entry) => (
        <Layer key={entry.id} entry={entry} />
      ))}
    </div>
  );
}

function Layer({ entry }: { entry: OverlayEntry }) {
  const { layer, leaving } = entry;
  if (layer.kind === 'photo') {
    const polaroid = layer.frame === 'polaroid';
    return (
      <div style={{ ...centered, animation: 'eventFadeIn 1.2s ease both', opacity: leaving ? 0 : 1, transition: `opacity ${OVERLAY_FADE_MS}ms ease` }}>
        <figure style={polaroid ? polaroidFrame : cleanFrame}>
          <img src={layer.src} alt="" style={photo} />
          {layer.caption && <figcaption style={polaroid ? polaroidCaption : cleanCaption}>{layer.caption}</figcaption>}
        </figure>
      </div>
    );
  }
  const title = layer.style === 'title';
  return (
    <div style={{ ...textPosition(layer.position), opacity: leaving ? 0 : 1, transition: `opacity ${OVERLAY_FADE_MS}ms ease` }}>
      <div style={title ? titleText : letterText}>
        {layer.lines.map((line, i) => (
          // La clave incluye el texto: en susurro, cada línea nueva entra con su propio fundido.
          <p key={`${i}:${line}`} style={{ margin: title ? 0 : '0 0 0.55em', animation: 'eventFadeIn 1.4s ease both' }}>
            {line}
          </p>
        ))}
      </div>
    </div>
  );
}

// Actualiza los efectos 3D de los eventos cada cuadro. Va dentro del Canvas.
export function EffectsLayer({ effects }: { effects: EffectsStore }) {
  useFrame((_, dt) => effects.update(Math.min(dt, 0.1)));
  return <primitive object={effects.group} />;
}

const root: CSSProperties = { position: 'fixed', inset: 0, zIndex: 2, pointerEvents: 'none' };

const centered: CSSProperties = { position: 'absolute', inset: 0, display: 'grid', placeItems: 'center', padding: 24 };

const textPosition = (position: string): CSSProperties => ({
  position: 'absolute',
  left: 20,
  right: 20,
  ...(position === 'top' ? { top: '14%' } : position === 'bottom' ? { bottom: '24%' } : { top: '50%', transform: 'translateY(-50%)' }),
  display: 'flex',
  justifyContent: 'center',
});

const letterText: CSSProperties = {
  maxWidth: 520,
  textAlign: 'center',
  font: `italic 21px/1.45 ${SERIF}`,
  color: PALETTE.pink,
  textShadow: `0 1px 12px ${alpha(PALETTE.dusk, 0.9)}, 0 0 2px ${alpha(PALETTE.dusk, 0.8)}`,
};

const titleText: CSSProperties = { ...letterText, font: `italic 34px/1.2 ${SERIF}` };

const polaroidFrame: CSSProperties = {
  margin: 0,
  padding: '12px 12px 0',
  background: '#f6ece9',
  boxShadow: `0 12px 40px ${alpha(PALETTE.dusk, 0.6)}`,
  transform: 'rotate(-2.5deg)',
  maxWidth: 'min(82vw, 420px)',
};
const cleanFrame: CSSProperties = { margin: 0, maxWidth: 'min(90vw, 520px)' };
const photo: CSSProperties = { display: 'block', width: '100%', maxHeight: '62vh', objectFit: 'contain' };
const polaroidCaption: CSSProperties = { padding: '10px 4px 14px', textAlign: 'center', font: `italic 17px ${SERIF}`, color: PALETTE.dusk };
const cleanCaption: CSSProperties = { marginTop: 10, textAlign: 'center', font: `italic 17px ${SERIF}`, color: COLORS.text, textShadow: `0 1px 8px ${PALETTE.dusk}` };

// La animación de entrada se declara una vez.
if (typeof document !== 'undefined' && !document.getElementById('event-overlay-style')) {
  const style = document.createElement('style');
  style.id = 'event-overlay-style';
  style.textContent = `@keyframes eventFadeIn { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }`;
  document.head.appendChild(style);
}
