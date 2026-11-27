import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { cottageRoom, insideRoom, roomLocal } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import type { KeepStore } from '../keep/store';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { FURNITURE, furnitureEntry } from './furniture';
import { decorLayout } from './layout';
import { FIND_HOME, PLACES, type PlaceId } from '@shared/world/places.ts';
import { GATHERING, MATERIALS, RECIPES, materialCount, materialLabel, ownedCounts, placedCounts, type MaterialId } from '../finds/finds';
import { DEFAULT_PAINT, FLOORS, PAINT_COLORS, PAINT_TARGETS, WALL_PATTERNS, type PaintTarget } from './paint';

/**
 * Decorar la casita desde adentro (SC-21, SC-22, SC-29a): un botón «Decorar» que solo aparece adentro, y una hoja abajo
 * con «Pintar», «Muebles» y «Mover». Todo se guarda en lo que queda (sin conexión también) y lo ve el otro.
 */
type Tab = 'pintar' | 'muebles' | 'mover' | 'libreta' | 'manualidades';
const TABS: { id: Tab; label: string }[] = [
  { id: 'pintar', label: 'Pintar' },
  { id: 'muebles', label: 'Muebles' },
  { id: 'mover', label: 'Mover' },
  { id: 'libreta', label: 'Libreta' },
  { id: 'manualidades', label: 'Manualidades' },
];

// Dónde queda quien maneja este teléfono, en el espacio de la casa (la puerta hacia +z).
function ownLocal(house: Item, seat: 0 | 1) {
  const room = cottageRoom(house);
  const x = coupleView.x[seat];
  const z = coupleView.z[seat];
  const { lx, lz } = roomLocal(room, x, z);
  return { inside: insideRoom(room, x, z), lx: lx / house.s, lz: lz / house.s, yaw: coupleView.yaw[seat] - house.r };
}

export function DecorPanel({ house, keep, seat }: { house: Item; keep: KeepStore; seat: 0 | 1 }) {
  useSyncExternalStore(keep.subscribe, keep.getVersion);
  const [inside, setInside] = useState(false);
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('pintar');
  const [target, setTargetState] = useState<PaintTarget>('pared-fondo');
  const targetRef = useRef<PaintTarget>('pared-fondo');
  const setTarget = (next: PaintTarget) => {
    targetRef.current = next;
    setTargetState(next);
  };
  const [near, setNear] = useState<string | null>(null);

  // Adentro o afuera, y qué mueble queda más cerca (para «Mover»), unas veces por segundo.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const me = ownLocal(house, seat);
      setInside(me.inside);
      let best: string | null = null;
      let bestDistance = 1.8;
      for (const placed of decorLayout(keep.all('mueble'))) {
        const d = Math.hypot(placed.x - me.lx, placed.z - me.lz);
        if (d < bestDistance) {
          best = placed.key;
          bestDistance = d;
        }
      }
      setNear(best);
    }, 300);
    return () => window.clearInterval(timer);
  }, [house, keep, seat]);

  useEffect(() => {
    if (!inside) setOpen(false);
  }, [inside]);

  const paint = keep.get('pintura', target)?.fields ?? DEFAULT_PAINT[target];
  const owned = ownedCounts(keep);
  const placed = placedCounts(keep);
  const libreta = (Object.entries(PLACES) as [PlaceId, (typeof PLACES)[PlaceId]][])
    .filter(([id]) => id !== 'casita')
    .map(([id, place]) => {
      const items = Object.entries(FIND_HOME)
        .filter(([, home]) => home === id)
        .map(([item]) => ({ id: item, label: furnitureEntry(item)?.label ?? item, have: (owned[item] ?? 0) > 0 }));
      return { name: place.name, items, found: items.filter((i) => i.have).length };
    })
    .filter((place) => place.items.length > 0);
  const kind = PAINT_TARGETS.find((t) => t.id === target)?.kind ?? 'wall';
  const nearThing = near ? keep.get('mueble', near) : null;
  const nearLabel = nearThing ? (furnitureEntry(String(nearThing.fields.item))?.label ?? 'Mueble') : null;

  // Delante de quien decora, a un metro, mirándolo.
  const inFront = () => {
    const me = ownLocal(house, seat);
    return { x: me.lx + Math.sin(me.yaw) * 1, z: me.lz + Math.cos(me.yaw) * 1, r: me.yaw + Math.PI };
  };

  // Con lo guardado en este momento (no lo del último dibujo): dos toques seguidos no se pisan.
  const setPaint = (fields: { color?: string; patron?: string }) => {
    const which = targetRef.current;
    const now = keep.get('pintura', which)?.fields ?? DEFAULT_PAINT[which];
    keep.set('pintura', which, { color: String(now.color), patron: String(now.patron), ...fields });
  };

  if (!inside) return null;
  if (!open) {
    return (
      <button style={openButton} onClick={() => setOpen(true)}>
        Decorar
      </button>
    );
  }

  return (
    <div style={sheet} onPointerDown={(e) => e.stopPropagation()}>
      <div style={header}>
        <div style={tabRow}>
          {TABS.map((t) => (
            <button key={t.id} style={tabButton(tab === t.id)} onClick={() => setTab(t.id)}>
              {t.label}
            </button>
          ))}
        </div>
        <button style={closeButton} aria-label="Cerrar" onClick={() => setOpen(false)}>
          ✕
        </button>
      </div>

      {tab === 'pintar' && (
        <div style={body}>
          <div style={chips}>
            {PAINT_TARGETS.map((t) => (
              <button key={t.id} style={chip(target === t.id)} onClick={() => setTarget(t.id)}>
                {t.label}
              </button>
            ))}
          </div>
          <div style={swatches}>
            {PAINT_COLORS.map((c) => (
              <button key={c.id} aria-label={c.label} title={c.label} style={swatch(c.hex, paint.color === c.id)} onClick={() => setPaint({ color: c.id })} />
            ))}
          </div>
          {kind !== 'solid' && (
            <div style={chips}>
              {(kind === 'floor' ? FLOORS : WALL_PATTERNS).map((p) => (
                <button key={p.id} style={chip(paint.patron === p.id)} onClick={() => setPaint({ patron: p.id })}>
                  {p.label}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {tab === 'muebles' && (
        <div style={{ ...body, ...grid }}>
          {/* Lo que se tiene (SC-21): lo del principio, lo encontrado en el bosque y lo armado; cada uno se pone tantas
              veces como se tenga. */}
          {FURNITURE.filter((f) => (owned[f.id] ?? 0) > 0).map((f) => {
            const left = (owned[f.id] ?? 0) - (placed[f.id] ?? 0);
            return (
              <button
                key={f.id}
                style={{ ...tile, opacity: left > 0 ? 1 : 0.45 }}
                disabled={left <= 0}
                onClick={() => {
                  const at = inFront();
                  keep.set('mueble', keep.newKey('m'), { item: f.id, x: round(at.x), z: round(at.z), r: round(at.r) });
                }}
              >
                {f.label}
                {left > 1 ? ` (${left})` : ''}
              </button>
            );
          })}
        </div>
      )}

      {tab === 'libreta' && (
        <div style={body}>
          {/* La libretita (SC-80): lo que falta, por lugar, para saber dónde buscar. */}
          {libreta.map((place) => (
            <div key={place.name}>
              <p style={{ ...note, color: COLORS.text, fontWeight: 600 }}>
                {place.name}: {place.found} de {place.items.length}
              </p>
              <div style={chips}>
                {place.items.map((it) => (
                  <span key={it.id} style={chip(it.have)}>
                    {it.have ? it.label : '? ? ?'}
                  </span>
                ))}
              </div>
            </div>
          ))}
          <p style={note}>Cada día el bosque esconde regalitos nuevos.</p>
        </div>
      )}

      {tab === 'manualidades' && (
        <div style={body}>
          {/* La mesita de manualidades (SC-85): los materiales que se juntan en el bosque se vuelven adornos. */}
          {GATHERING && <div style={chips}>
            {MATERIALS.map((m) => (
              <span key={m.id} style={chip(false)}>
                {materialCount(keep, m.id)} {m.label}
              </span>
            ))}
          </div>}
          {RECIPES.map((recipe) => {
            const can = !GATHERING || Object.entries(recipe.needs).every(([m, n]) => materialCount(keep, m as MaterialId) >= (n ?? 0));
            return (
              <div key={recipe.item} style={recipeRow}>
                <div style={{ flex: 1 }}>
                  <div style={{ fontWeight: 600 }}>{recipe.label}</div>
                  {GATHERING && <div style={{ ...note, fontSize: 12 }}>{Object.entries(recipe.needs).map(([m, n]) => `${n} ${materialLabel(m)}`).join(' · ')}</div>}
                </div>
                <button
                  style={{ ...action, opacity: can ? 1 : 0.45 }}
                  disabled={!can}
                  onClick={() => {
                    if (GATHERING) for (const [m, n] of Object.entries(recipe.needs)) keep.add(m, -(n ?? 0));
                    keep.set('hecho', keep.newKey('h'), { item: recipe.item });
                    setTab('muebles');
                  }}
                >
                  Hacer
                </button>
              </div>
            );
          })}
        </div>
      )}

      {tab === 'mover' && (
        <div style={body}>
          {near && nearLabel ? (
            <>
              <p style={note}>{nearLabel}</p>
              <div style={chips}>
                <button style={action} onClick={() => keep.set('mueble', near, { r: round(Number(nearThing!.fields.r) + Math.PI / 4) })}>
                  ↺ Girar
                </button>
                <button style={action} onClick={() => keep.set('mueble', near, { r: round(Number(nearThing!.fields.r) - Math.PI / 4) })}>
                  Girar ↻
                </button>
                <button
                  style={action}
                  onClick={() => {
                    const at = inFront();
                    keep.set('mueble', near, { x: round(at.x), z: round(at.z) });
                  }}
                >
                  Traer aquí
                </button>
                <button style={{ ...action, borderColor: alpha(PALETTE.pink, 0.3) }} onClick={() => keep.remove('mueble', near)}>
                  Guardar
                </button>
              </div>
            </>
          ) : (
            <p style={note}>Acércate a un mueble para moverlo.</p>
          )}
        </div>
      )}
    </div>
  );
}

const round = (v: number) => Math.round(v * 100) / 100;

const openButton: CSSProperties = {
  position: 'fixed',
  top: 'calc(max(12px, env(safe-area-inset-top)) + 44px)',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 3,
  minHeight: 40,
  padding: '8px 18px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.candle,
  color: COLORS.onCandle,
  font: `600 14px ${SANS}`,
};
const sheet: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: 6,
  maxHeight: '52vh',
  overflowY: 'auto',
  padding: '10px 16px max(16px, env(safe-area-inset-bottom))',
  background: COLORS.panel,
  borderTop: `1px solid ${COLORS.line}`,
  borderRadius: '18px 18px 0 0',
  color: COLORS.text,
  font: `14px ${SANS}`,
};
const header: CSSProperties = { display: 'flex', gap: 6, alignItems: 'center', marginBottom: 10 };
// Las pestañas se deslizan de lado si no entran (en el iPhone son cinco).
const tabRow: CSSProperties = { display: 'flex', gap: 6, flex: 1, overflowX: 'auto', scrollbarWidth: 'none' };
const recipeRow: CSSProperties = { display: 'flex', alignItems: 'center', gap: 10, padding: '8px 0', borderBottom: `1px solid ${COLORS.line}` };
const tabButton = (active: boolean): CSSProperties => ({
  flex: '0 0 auto',
  padding: '0 14px',
  minHeight: 44,
  borderRadius: 12,
  border: `1px solid ${active ? PALETTE.candle : COLORS.line}`,
  background: active ? alpha(PALETTE.candle, 0.18) : 'transparent',
  color: active ? PALETTE.candle : COLORS.text,
  font: `600 14px ${SANS}`,
});
const closeButton: CSSProperties = { width: 44, height: 44, borderRadius: 12, border: `1px solid ${COLORS.line}`, background: 'transparent', color: COLORS.text, fontSize: 16 };
const body: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 };
const chips: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };
const chip = (active: boolean): CSSProperties => ({
  minHeight: 36,
  padding: '6px 12px',
  borderRadius: 999,
  border: `1px solid ${active ? PALETTE.candle : COLORS.line}`,
  background: active ? alpha(PALETTE.candle, 0.2) : COLORS.surface,
  color: COLORS.text,
  font: `500 13px ${SANS}`,
});
const swatches: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 8 };
const swatch = (hex: string, active: boolean): CSSProperties => ({
  width: 40,
  height: 40,
  borderRadius: '50%',
  background: hex,
  border: active ? `3px solid ${PALETTE.candle}` : `2px solid ${alpha('#ffffff', 0.35)}`,
  boxShadow: active ? `0 0 0 2px ${alpha(PALETTE.candle, 0.35)}` : 'none',
});
const grid: CSSProperties = { display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 8 };
const tile: CSSProperties = {
  minHeight: 56,
  padding: 8,
  borderRadius: 12,
  border: `1px solid ${COLORS.line}`,
  background: COLORS.surface,
  color: COLORS.text,
  font: `500 12px ${SANS}`,
  lineHeight: 1.25,
};
const action: CSSProperties = { ...chip(false), minHeight: 44, padding: '8px 14px' };
const note: CSSProperties = { margin: 0, color: COLORS.muted };
