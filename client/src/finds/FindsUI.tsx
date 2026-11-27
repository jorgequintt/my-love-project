import { useEffect, useRef, useState, type CSSProperties } from 'react';
import type { Seat } from '@shared/protocol.ts';
import { PLACES } from '@shared/world/places.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import { onCall } from '../experience/calls';
import { furnitureEntry } from '../house/furniture';
import type { KeepStore } from '../keep/store';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { onForest } from './events';
import { GATHERING, availableFinds, dayNumber, materialLabel, type MaterialId, type Spot } from './finds';

/**
 * Encontrar y juntar (SC-65, SC-81, SC-85), para quien juega en este teléfono: recoger el regalito cercano, sumar los
 * materiales que va dando el bosque, y los secretos de saltar y llamar (cada uno da su regalo una vez por día, para los
 * dos). Avisos cortitos arriba, para que se sienta el premio.
 */
const NEAR_FIND = 1.3;
const FLUSH_MS = 2500;
const CREEK_EVERY_MS = 12_000;

type Secret = { id: string; trigger: 'call' | 'jump' | 'arrive'; at: { x: number; z: number }; reach: number; night?: boolean; material: MaterialId; amount: number; message: string };
// SC-81 (*borrador*): dónde, cómo y qué da.
const SECRETS: Secret[] = [
  { id: 'ardilla', trigger: 'call', at: PLACES.arbol, reach: 5, material: 'pinas', amount: 5, message: 'Una ardilla salió del árbol y te trajo 5 piñas' },
  { id: 'circulo-hongos', trigger: 'jump', at: PLACES.prado, reach: 2.6, material: 'flores', amount: 6, message: '¡Brotaron flores del círculo de hongos!' },
  { id: 'hiedra', trigger: 'call', at: { x: PLACES.jardin.x, z: PLACES.jardin.z - 12 }, reach: 4, material: 'petalos', amount: 8, message: 'La hiedra se abrió un poquito: pétalos de rosa' },
  { id: 'buho', trigger: 'call', at: PLACES.pinar, reach: 9, night: true, material: 'plumas', amount: 4, message: 'Un búho te contestó y dejó caer plumas' },
  { id: 'tronco', trigger: 'jump', at: PLACES.tronco, reach: 4.5, material: 'pinas', amount: 3, message: 'Había piñas escondidas en el tronco' },
  { id: 'islita', trigger: 'arrive', at: PLACES.islita, reach: 2.6, material: 'piedritas', amount: 6, message: 'Piedritas de colores en la islita del sauce' },
];
const isNight = () => {
  const hour = new Date().getHours();
  return hour >= 19 || hour < 6;
};

export function FindsUI({ keep, seat, spots, world }: { keep: KeepStore; seat: Seat; spots: Spot[]; world: WorldDoc }) {
  const [near, setNear] = useState<string | null>(null);
  const [toasts, setToasts] = useState<{ id: number; text: string }[]>([]);
  const pending = useRef<Partial<Record<MaterialId, number>>>({});
  const lastCreek = useRef(0);
  const toastId = useRef(0);

  const toast = (text: string) => {
    const id = ++toastId.current;
    setToasts((list) => [...list.slice(-1), { id, text }]);
    window.setTimeout(() => setToasts((list) => list.filter((t) => t.id !== id)), 2800);
  };

  // Un secreto: si hoy todavía no dio su regalo (para ninguno de los dos), lo da.
  const trySecret = (secret: Secret) => {
    if (!GATHERING) return;
    const key = `${secret.id}-${dayNumber()}`;
    if (keep.get('secreto', key)) return;
    if (secret.night && !isNight()) return;
    keep.set('secreto', key, { por: seat });
    keep.add(secret.material, secret.amount);
    toast(`${secret.message} ♡`);
  };
  const here = () => ({ x: coupleView.x[seat], z: coupleView.z[seat] });

  const within = (secret: Secret) => Math.hypot(here().x - secret.at.x, here().z - secret.at.z) < secret.reach;

  // Lo que da el bosque (solo lo propio) y los gestos.
  useEffect(() => {
    const offForest = onForest((event) => {
      if (event.kind === 'material' && !GATHERING) return;
      if (event.kind === 'material') pending.current[event.material] = (pending.current[event.material] ?? 0) + event.amount;
      else if (event.seat === seat) for (const secret of SECRETS) if (secret.trigger === 'jump' && within(secret)) trySecret(secret);
    });
    const offCall = onCall((caller) => {
      if (caller !== seat) return;
      for (const secret of SECRETS) if (secret.trigger === 'call' && within(secret)) trySecret(secret);
    });
    // Los materiales se suman de a poco (un cambio cada tanto, no uno por pétalo).
    const flush = window.setInterval(() => {
      const batch = pending.current;
      pending.current = {};
      const parts: string[] = [];
      for (const [material, amount] of Object.entries(batch) as [MaterialId, number][]) {
        if (!amount) continue;
        keep.add(material, amount);
        parts.push(`+${amount} ${materialLabel(material)}`);
      }
      if (parts.length) toast(parts.join(' · '));
    }, FLUSH_MS);
    return () => {
      offForest();
      offCall();
      window.clearInterval(flush);
    };
  }, [keep, seat]);

  // Qué regalito queda cerca, el arroyo y la islita, unas veces por segundo.
  useEffect(() => {
    const creek = world.ponds.filter((pond) => pond.shallow);
    const timer = window.setInterval(() => {
      // El primer día que se juega: desde ahí se cuentan los regalitos que se juntan.
      if (keep.loaded && !keep.get('juego', 'inicio')) keep.set('juego', 'inicio', { dia: dayNumber() });
      const me = here();
      let best: string | null = null;
      let bestDistance = NEAR_FIND;
      for (const find of availableFinds(spots, keep)) {
        const d = Math.hypot(find.spot.x - me.x, find.spot.z - me.z);
        if (d < bestDistance) {
          best = find.id;
          bestDistance = d;
        }
      }
      setNear(best);
      const now = Date.now();
      if (GATHERING && now - lastCreek.current > CREEK_EVERY_MS && creek.some((pond) => Math.hypot(pond.x - me.x, pond.z - me.z) < pond.radius)) {
        lastCreek.current = now;
        pending.current.piedritas = (pending.current.piedritas ?? 0) + 1;
      }
      for (const secret of SECRETS) if (secret.trigger === 'arrive' && within(secret)) trySecret(secret);
    }, 250);
    return () => window.clearInterval(timer);
  }, [keep, seat, spots, world]);

  const pick = () => {
    const find = availableFinds(spots, keep).find((f) => f.id === near);
    if (!find) return;
    if (find.item) {
      keep.set('encontrado', find.id, { item: find.item, por: seat });
      toast(`¡Encontraste: ${furnitureEntry(find.item)?.label ?? 'algo lindo'}! Ya está en la casita ♡`);
    } else if (find.material) {
      keep.set('encontrado', find.id, { material: find.material, cantidad: find.amount, por: seat });
      keep.add(find.material, find.amount);
      toast(`¡Un regalito! +${find.amount} ${materialLabel(find.material)}`);
    }
    setNear(null);
  };

  return (
    <>
      {near && (
        <button style={pill} onPointerDown={(e) => e.stopPropagation()} onClick={pick}>
          Abrir el regalito
        </button>
      )}
      <div style={toastStack} aria-live="polite">
        {toasts.map((t) => (
          <div key={t.id} style={toastStyle}>
            {t.text}
          </div>
        ))}
      </div>
    </>
  );
}

const pill: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 226px)',
  transform: 'translateX(-50%)',
  minHeight: 44,
  padding: '10px 20px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: PALETTE.pink,
  color: COLORS.onCandle,
  font: `700 15px ${SANS}`,
  whiteSpace: 'nowrap',
  zIndex: 3,
};
const toastStack: CSSProperties = {
  position: 'fixed',
  top: 'calc(max(12px, env(safe-area-inset-top)) + 96px)',
  left: 16,
  right: 16,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 6,
  pointerEvents: 'none',
  zIndex: 5,
};
const toastStyle: CSSProperties = {
  maxWidth: 340,
  padding: '8px 14px',
  borderRadius: 14,
  background: alpha(PALETTE.dusk, 0.82),
  border: `1px solid ${alpha(PALETTE.pink, 0.4)}`,
  color: COLORS.text,
  font: `500 13px ${SANS}`,
  textAlign: 'center',
};
