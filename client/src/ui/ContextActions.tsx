import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { COLORS, PALETTE, SANS, alpha } from './theme';

/**
 * Lo que se puede hacer donde uno está (CV-12; Jorge, 27 nov: «plantar una flor, acostarse y decorar están todos en
 * lugares distintos»): sentarse, acostarse, decorar, plantar una flor, leer una notita, abrir un regalito, el buzón, el
 * cofre… Cada parte del juego avisa aquí lo suyo, y sale siempre en el mismo lugar: un botón amarillo con ícono, entre el
 * joystick y la mano, al medio. Si hay varias, la más importante, y «⋯» para elegir otra.
 */
export type ContextAction = { id: string; icon: string; label: string; priority: number; run: () => void };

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
  const id = action?.id;
  const label = action?.label;
  const icon = action?.icon;
  const priority = action?.priority;
  useEffect(() => {
    if (!id || label === undefined || icon === undefined || priority === undefined) return;
    actions.set(id, { id, label, icon, priority, run: () => run.current?.() });
    changed();
    return () => {
      actions.delete(id);
      changed();
    };
  }, [id, label, icon, priority]);
}

export function ContextSlot() {
  useSyncExternalStore(subscribe, () => version);
  const [more, setMore] = useState(false);
  const list = [...actions.values()].sort((a, b) => b.priority - a.priority);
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
      <div style={{ display: 'flex', gap: 6 }}>
        <button style={main} onClick={() => first.run()}>
          <span style={{ fontSize: 18 }}>{first.icon}</span>
          {first.label}
        </button>
        {rest.length > 0 && (
          <button style={moreButton} aria-label="Más" onClick={() => setMore(!more)}>
            ⋯
          </button>
        )}
      </div>
    </div>
  );
}

// Al medio, justo encima del joystick y de la mano (entre los dos no cabe con «⋯»).
const slot: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 186px)',
  transform: 'translateX(-50%)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  zIndex: 3,
};
const main: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  gap: 8,
  minHeight: 44,
  padding: '8px 16px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.candle,
  color: COLORS.onCandle,
  font: `600 15px ${SANS}`,
  whiteSpace: 'nowrap',
  touchAction: 'manipulation',
};
const moreButton: CSSProperties = { ...main, padding: '8px 12px', background: COLORS.overlay, color: COLORS.overlayText };
const menu: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 4, padding: 6, borderRadius: 16, background: alpha(PALETTE.dusk, 0.94), border: `1px solid ${alpha(PALETTE.pink, 0.4)}` };
const menuItem: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, minHeight: 40, padding: '6px 14px', borderRadius: 12, border: 'none', background: alpha(PALETTE.pink, 0.14), color: COLORS.text, font: `600 14px ${SANS}`, textAlign: 'left' };
