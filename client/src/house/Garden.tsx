import { inCottageGarden } from '@shared/world/cottageGarden.ts';
import { useEffect, useMemo, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { Group, Mesh, MeshLambertMaterial } from 'three';
import type { Seat } from '@shared/protocol.ts';
import { cottageRoom, insideRoom } from '@shared/world/cottage.ts';
import type { AssetType, Item } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import { GATHERING, materialCount } from '../finds/finds';
import type { KeepStore } from '../keep/store';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { useContextAction } from '../ui/ContextActions';
import { assetGeometry } from '../world/builders';
import { fading } from '../world/WorldScene';

/**
 * El jardín de la casita (SC-23): alrededor de la casa se plantan flores (cada una cuesta una flor de las que se juntan
 * en el bosque). Quedan para siempre y las ve el otro. En lo que queda: 'planta' { tipo, x, z, v }.
 */
export const GARDEN_FLOWERS: { type: AssetType; label: string; hex: string }[] = [
  { type: 'flower-rose', label: 'Rosa', hex: '#e8a3bd' },
  { type: 'flower-candle', label: 'Vela', hex: '#ffd68c' },
  { type: 'flower-pink', label: 'Pálida', hex: '#f6d0dc' },
  { type: 'flower-lavender', label: 'Lavanda', hex: '#a08abb' },
  { type: 'flower-wine', label: 'Vino', hex: '#9c4a64' },
];
// Dónde se puede plantar: alrededor de la casa (m desde su centro), afuera.
const GARDEN_FROM = 4.5;
const GARDEN_TO = 13;
const material = fading(new MeshLambertMaterial({ vertexColors: true }));

export function GardenPlants({ keep }: { keep: KeepStore }) {
  const version = useSyncExternalStore(keep.subscribe, keep.getVersion);
  const group = useMemo(() => new Group(), []);
  useEffect(() => {
    const made: Mesh[] = [];
    for (const thing of Object.values(keep.all('planta'))) {
      const type = String(thing.fields.tipo) as AssetType;
      if (!GARDEN_FLOWERS.some((f) => f.type === type)) continue;
      const mesh = new Mesh(assetGeometry(type, Number(thing.fields.v) || 0), material);
      mesh.position.set(Number(thing.fields.x) || 0, 0, Number(thing.fields.z) || 0);
      mesh.rotation.y = (Number(thing.fields.x) * 7.3) % 6.28;
      mesh.scale.setScalar(1.15);
      group.add(mesh);
      made.push(mesh);
    }
    return () => made.forEach((mesh) => group.remove(mesh));
  }, [keep, version, group]);
  return <primitive object={group} />;
}

export function GardenUI({ keep, seat, house }: { keep: KeepStore; seat: Seat; house: Item }) {
  useSyncExternalStore(keep.subscribe, keep.getVersion);
  const [inGarden, setInGarden] = useState(false);
  const [choosing, setChoosing] = useState(false);
  useEffect(() => {
    const room = cottageRoom(house);
    const timer = window.setInterval(() => {
      const x = coupleView.x[seat];
      const z = coupleView.z[seat];
      const d = Math.hypot(x - house.x, z - house.z);
      const next = d > GARDEN_FROM && d < GARDEN_TO && !insideRoom(room, x, z) && !inCottageGarden(house, { x, z });
      setInGarden(next);
      if (!next) setChoosing(false);
    }, 300);
    return () => window.clearInterval(timer);
  }, [house, seat]);

  // «Plantar una flor» sale en el lugar de las acciones (ContextActions); al tocarlo, se eligen las flores aquí.
  useContextAction(inGarden && !choosing ? { id: 'plantar', icon: '🌷', label: 'Plantar una flor', priority: 2, run: () => setChoosing(true) } : null);

  if (!inGarden || !choosing) return null;
  // Sin recolección, plantar es gratis.
  const flowers = GATHERING ? materialCount(keep, 'flores') : Infinity;
  const plant = (type: AssetType) => {
    const yaw = coupleView.yaw[seat];
    const x = coupleView.x[seat] + Math.sin(yaw) * 0.6;
    const z = coupleView.z[seat] + Math.cos(yaw) * 0.6;
    if (GATHERING) keep.add('flores', -1);
    keep.set('planta', keep.newKey('p'), { tipo: type, x: Math.round(x * 100) / 100, z: Math.round(z * 100) / 100, v: Math.floor(Math.random() * 3) });
  };

  return (
    <div style={wrap} data-juntos-hide onPointerDown={(e) => e.stopPropagation()}>
      <div style={row}>
        {GARDEN_FLOWERS.map((f) => (
          <button key={f.type} aria-label={f.label} title={f.label} style={swatch(f.hex)} disabled={flowers < 1} onClick={() => plant(f.type)} />
        ))}
        <button style={small} onClick={() => setChoosing(false)}>
          Listo
        </button>
      </div>
      {flowers < 1 && <div style={hint}>Junta flores en el bosque para plantar</div>}
    </div>
  );
}

const wrap: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 274px)',
  transform: 'translateX(-50%)',
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  zIndex: 3,
};
const pill: CSSProperties = {
  minHeight: 40,
  padding: '8px 18px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.overlay,
  color: COLORS.overlayText,
  font: `600 14px ${SANS}`,
  whiteSpace: 'nowrap',
};
const row: CSSProperties = { display: 'flex', gap: 8, padding: 8, borderRadius: 999, background: COLORS.panel, border: `1px solid ${COLORS.line}` };
const swatch = (hex: string): CSSProperties => ({ width: 44, height: 44, borderRadius: '50%', background: hex, border: `2px solid ${alpha('#ffffff', 0.5)}` });
const small: CSSProperties = { ...pill, minHeight: 44, padding: '0 14px', background: 'transparent' };
const hint: CSSProperties = { padding: '4px 10px', borderRadius: 10, background: COLORS.overlay, color: COLORS.overlayText, font: `12px ${SANS}` };
