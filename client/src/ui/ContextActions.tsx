import { orderContextActions } from './contextOrder';
import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { COLORS, PALETTE, SANS, alpha } from './theme';

/**
 * Lo que se puede hacer donde uno está (CV-12; Jorge, 27 nov: «plantar una flor, acostarse y decorar están todos en
 * lugares distintos»): sentarse, acostarse, decorar, plantar una flor, leer una notita, abrir un regalito, el buzón, el
 * cofre… Cada parte del juego avisa aquí lo suyo, y sale siempre en el mismo lugar: un botón amarillo con ícono, entre el
 * joystick y la mano, al medio. Si hay varias, la del objeto más cercano, y «⋯» para elegir otra.
 */
export type ContextAction = { id: string; icon: string; label: string; priority: number; distance?: () => number; run: () => void };

const actions = new Map<string, ContextAction>();
const listeners = new Set<() => void>();
let version = 0;
const changed = () => {
  version++;
  for (const listener of listeners) listener();
};
const subscribe = (listener: () => void) => {
  listeners.add(listener);
  return () => {
    listeners.delete(listener);
  };
};

/** Ofrece una acción mientras `action` no sea null (con la misma `id`, se actualiza). */
export function useContextAction(action: ContextAction | null) {
  const run = useRef(action?.run);
  run.current = action?.run;
  const distance = useRef(action?.distance);
  distance.current = action?.distance;
  const measured = action?.distance !== undefined;
  const id = action?.id;
  const label = action?.label;
  const icon = action?.icon;
  const priority = action?.priority;
  useEffect(() => {
    if (!id || label === undefined || icon === undefined || priority === undefined) return;
    actions.set(id, { id, label, icon, priority, ...(measured ? { distance: () => distance.current?.() ?? Infinity } : {}), run: () => run.current?.() });
    changed();
    return () => {
      actions.delete(id);
      changed();
    };
  }, [id, label, icon, priority, measured]);
}

export function ContextSlot() {
  const actionVersion = useSyncExternalStore(subscribe, () => version);
  const [, setTick] = useState(0);
  useEffect(() => {
    if (!actions.size) return;
    const timer = window.setInterval(() => setTick(n => n + 1), 250);
    return () => window.clearInterval(timer);
  }, [actionVersion]);
  const [more, setMore] = useState(false);
  const list = orderContextActions([...actions.values()]);
  useEffect(() => {
    if (list.length < 2) setMore(false);
  }, [list.length]);
  if (list.length === 0) return null;
  const [first, ...rest] = list;
  return (
    <div style={slot} data-juntos-hide onPointerDown={(e) => e.stopPropagation()}>
      {more && (
        <div style={menu}>
          {rest.map((action) => (
            <button
              key={action.id}
              style={menuItem}
              onClick={() => {
                setMore(false);
                action.run();
              }}
            >
              <span style={{ fontSize: 18 }}>{action.icon}</span>
              {action.label}
            </button>
          ))}
        </div>
      )}
      {rest.length > 0 && (
        <button style={moreButton} aria-label="Más" onClick={() => setMore(!more)}>
          ⋯
        </button>
      )}
      <button style={main} onClick={() => first.run()}>
        <span style={{ fontSize: 20, lineHeight: 1 }}>{first.icon}</span>
        <span style={mainLabel}>{first.label}</span>
      </button>
    </div>
  );
}

// Justo encima del botón del chat (Jorge, 27 nov: «queda muy al centro de la pantalla»): entre el joystick y la mano
// del iPhone 7 caben unos 95 px, así que el ícono arriba y el nombre chiquito abajo, en dos líneas si hace falta.
const slot: CSSProperties = {
  position: 'fixed',
  // El mismo centro que el botón del chat (a medio camino entre el joystick, que termina en 152 px, y la mano, que
  // empieza en 100vw − 128 px): en el iPhone 7 quedan 95 px, el botón mide 80.
  left: 'calc(50% + 12px)',
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 60px)',
  transform: 'translateX(-50%)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 4,
  zIndex: 3,
};
const main: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  justifyContent: 'center',
  gap: 2,
  width: 80,
  minHeight: 52,
  padding: '5px 6px',
  borderRadius: 16,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.candle,
  color: COLORS.onCandle,
  touchAction: 'manipulation',
};
const mainLabel: CSSProperties = { font: `600 11px/1.15 ${SANS}`, textAlign: 'center', overflow: 'hidden', display: '-webkit-box', WebkitLineClamp: 2, WebkitBoxOrient: 'vertical' };
const moreButton: CSSProperties = { width: 40, height: 26, borderRadius: 999, border: `1px solid ${alpha(PALETTE.pink, 0.5)}`, background: COLORS.overlay, color: COLORS.overlayText, font: `700 14px ${SANS}`, lineHeight: 1, touchAction: 'manipulation' };
const menu: CSSProperties = { position: 'absolute', bottom: '100%', left: '50%', transform: 'translateX(-50%)', marginBottom: 6, whiteSpace: 'nowrap', display: 'flex', flexDirection: 'column', gap: 4, padding: 6, borderRadius: 16, background: alpha(PALETTE.dusk, 0.94), border: `1px solid ${alpha(PALETTE.pink, 0.4)}` };
const menuItem: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '6px 14px', borderRadius: 12, border: 'none', background: alpha(PALETTE.pink, 0.14), color: COLORS.text, font: `600 14px ${SANS}`, textAlign: 'left' };
