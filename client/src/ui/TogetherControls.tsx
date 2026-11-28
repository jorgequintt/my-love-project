import { SEAT_ENTRY_SECONDS, SEAT_UPRIGHT, SEAT_SHOULDER, seatedPair, seatingAnchor } from '@shared/seating.ts';
import type { BenchSpot } from '@shared/benches.ts';
import { AUTO_APPROACH_REACH } from '@shared/approach.ts';
import { BED_ENTRY_SECONDS } from '../couple/bedEntry';
import { useEffect, useState, type CSSProperties } from 'react';
import type { KeepStore } from '../keep/store';
import { PICNIC_SIT_S, lanternHands } from '../couple/together';
import { PICNIC_SPREAD_S } from '../couple/picnicSpread';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { BED_POSES, BED_REACH, FIRE_REACH, TOGETHER_REACH, TUMBAR_LOCK_S, PICNIC_LIE, PICNIC_MEAL, PICNIC_SIT, canChainTogether, isProposedTogether, isTogetherEnabled, type TogetherKind } from '@shared/together.ts';
import type { Item } from '@shared/world/types.ts';
import { campfire, eatMarshmallow } from '../couple/campfire';
import { biteSandwich, hasSandwich } from '../couple/picnicFood';
import { coupleView } from '../couple/Couple';
import type { Connection } from '../net/Connection';
import { useContextAction } from './ContextActions';
import { useConnection } from '../net/useConnection';
import { COLORS, PALETTE, SANS, alpha } from './theme';

/**
 * Las interacciones de los dos (docs/juntos.md, JU-15): un botón «Juntos» encima de «Saltar» abre el menú (con ícono y
 * texto; las que no se pueden ahora, apagadas). Al otro le llega la invitación (JU-10, JU-11: tiene que aceptar).
 * Mientras dura, el botón para soltarse, si le toca (cargarla: solo Él la baja).
 */
type Option = { kind: TogetherKind; icon: string; label: string; only?: Seat };
const OPTIONS: Option[] = [
  { kind: 'manos', icon: '🤝', label: 'Tomarnos de las manos' },
  { kind: 'beso', icon: '💋', label: 'Beso' },
  { kind: 'abrazo', icon: '🤗', label: 'Abrazo' },
  { kind: 'picnic', icon: '🧺', label: 'Picnic' },
  { kind: 'cargar', icon: '💞', label: 'Cargarla', only: 0 },
  { kind: 'tumbar', icon: '💥', label: 'Tumbarlo', only: 1 },
  { kind: 'tumbar', icon: '💥', label: 'Que me tumbe', only: 0 },
  { kind: 'cama', icon: '🛏️', label: 'Un ratito juntos' },
  { kind: 'fogata', icon: '🔥', label: 'Fogata' },
  { kind: 'farolitos', icon: '🏮', label: 'Farolitos' },
];
const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];
// Lo que dice la invitación, y el botón para aceptarla.
const INVITE: Partial<Record<TogetherKind, [string, string]>> = {
  manos: ['quiere tomarte de las dos manos', 'De las manos ♡'],
  beso: ['quiere besarte', 'Besar 💋'],
  abrazo: ['quiere abrazarte', 'Abrazar 🤗'],
  picnic: ['quiere hacer un picnic contigo', 'Acostarnos 🧺'],
  cama: ['te invita a un ratito de calma, abrazados', 'Contigo ♡'],
  fogata: ['quiere tostar malvaviscos contigo', 'Vamos 🔥'],
  sentados: ['quiere sentarse contigo', 'Sentarnos ♡'],
  regazo: ['te quiere en sus piernas', 'Sí ♡'],
  tumbar: ['quiere que te lances encima y lo llenes de besos', '¡Al ataque! 💥'],
  farolitos: ['quiere soltar farolitos contigo', 'Sí ✨'],
};
const LEAVE: Partial<Record<TogetherKind, string>> = { manos: 'Soltarnos', abrazo: 'Soltar', picnic: 'Levantarnos', cama: 'Levantarnos', cargar: 'Bajarla', tumbar: 'Levantarme', fogata: 'Levantarnos', farolitos: 'Listo', regazo: 'Levantarnos', sentados: 'Levantarnos' };

const canTogetherHere = (net: Connection) => net.seat !== null && !net.solo && net.connected[net.seat === 0 ? 1 : 0];

export function TogetherControls({ net, hidden, busyElsewhere = hidden, bed, fire, seats = [], keep }: { net: Connection; hidden: boolean; busyElsewhere?: boolean; bed: Item | null; fire: { x: number; z: number } | null; seats?: readonly BenchSpot[]; keep?: KeepStore }) {
  useConnection(net);
  const [open, setOpen] = useState(false);
  const [wish, setWish] = useState('');
  const [unavailable, setUnavailable] = useState('');
  useEffect(() => net.onMessage(message => { if (message.type === 'interactionUnavailable') setUnavailable(message.reason); }), [net]);
  useEffect(() => { if (!unavailable) return; const timer = window.setTimeout(() => setUnavailable(''), 4500); return () => clearTimeout(timer); }, [unavailable]);
  // La distancia entre los dos cambia sin avisar a la interfaz: se mira unas veces por segundo.
  const [, setTick] = useState(0);
  useEffect(() => {
    const timer = window.setInterval(() => setTick((n) => n + 1), 400);
    return () => window.clearInterval(timer);
  }, []);

  // Mientras dura una, los botones de caminar se esconden (ver index.html).
  const busy = !!net.together;
  const carryMovement = net.together?.kind === 'cargar' && net.seat === 0;
  useEffect(() => {
    document.body.dataset.juntos = busy ? '1' : '0';
    document.body.dataset.cargando = carryMovement ? '1' : '0';
    return () => { delete document.body.dataset.juntos; delete document.body.dataset.cargando; };
  }, [busy, carryMovement]);

  const distanceTo = (at: { x: number; z: number }) => () => net.seat === null ? Infinity : Math.hypot(coupleView.x[net.seat] - at.x, coupleView.z[net.seat] - at.z);
  const bedNearby = !!bed && [0, 1].every(i => Math.hypot(coupleView.x[i] - bed.x, coupleView.z[i] - bed.z) <= AUTO_APPROACH_REACH) && net.seat !== null && Math.hypot(coupleView.x[net.seat] - bed.x, coupleView.z[net.seat] - bed.z) <= BED_REACH + 1.5;
  const canRest = net.seat !== null && !net.solo && net.connected[net.seat === 0 ? 1 : 0] && bedNearby;
  useContextAction(!hidden && !net.together && !net.proposal && canRest
    ? { id: 'descansar-juntos', icon: '♡', label: 'Un ratito juntos', priority: 8, distance: distanceTo(bed!), run: () => net.send({ type: 'propose', kind: 'cama' }) }
    : null);
  const bodies = [0, 1].map(i => ({ pos: { x: coupleView.x[i], z: coupleView.z[i] }, seat: coupleView.seat[i] }));
  const lapSeating = seatedPair(seats, bodies);
  const lapReady = !!lapSeating;
  useContextAction(!busyElsewhere && !net.together && !net.proposal && canTogetherHere(net) && lapReady
    ? { id: 'en-mis-piernas', icon: '🛋️', label: net.seat === 0 ? 'En mis piernas' : 'En tus piernas', priority: 9, distance: distanceTo(seatingAnchor(lapSeating!)), run: () => net.send({ type: 'propose', kind: 'regazo' }) } : null);
  const fireNearby = !!fire && net.seat !== null && Math.hypot(coupleView.x[net.seat] - fire.x, coupleView.z[net.seat] - fire.z) <= FIRE_REACH && [0, 1].every(i => Math.hypot(coupleView.x[i] - fire.x, coupleView.z[i] - fire.z) <= AUTO_APPROACH_REACH);
  useContextAction(!hidden && !busy && !net.proposal && canTogetherHere(net) && fireNearby ? { id: 'fogata-juntos', icon: '🔥', label: 'Fogata juntos', priority: 7, distance: distanceTo(fire!), run: () => net.send({ type: 'propose', kind: 'fogata' }) } : null);
  const me = net.seat;
  if (me === null || net.solo) return null;
  const other: Seat = me === 0 ? 1 : 0;
  const proposal = net.proposal;
  const together = net.together;

  if (unavailable) return <div style={toast} role="status">{unavailable}</div>;

  if (proposal && isProposedTogether(proposal.kind)) {
    if (proposal.from === other) {
      const [question, accept] = INVITE[proposal.kind] ?? ['te invita', 'Sí ♡'];
      return (
        <div style={card}>
          <p style={cardText}>
            {name(other)} {proposal.kind === 'regazo' && proposal.from === 1 ? 'quiere sentarse en tus piernas' : question}
          </p>
          <div style={row}>
            <button style={secondary} onClick={() => net.send({ type: 'respond', accept: false })}>
              Ahora no
            </button>
            <button style={primary} onClick={() => net.send({ type: 'respond', accept: true })}>
              {accept}
            </button>
          </div>
        </div>
      );
    }
    return (
      <div style={card}>
        <p style={cardText}>Esperando a {name(other)}…</p>
        <button style={secondary} onClick={() => net.send({ type: 'respond', accept: false })}>
          Cancelar
        </button>
      </div>
    );
  }

  if (together) {
    const t = (net.serverNow() - together.startedAt) / 1000;
    const label = LEAVE[together.kind];
    if (together.approach && t < 0) return <div style={leaveRow} onPointerDown={e => e.stopPropagation()}><span style={{ ...leaveInRow, border: 'none', background: COLORS.overlay }} role="status">Acercándonos…</span><button style={leaveInRow} onClick={() => net.send({ type: 'togetherEnd' })}>Cancelar</button></div>;
    const mine = together.kind === 'cargar' ? me === 0 : together.kind === 'tumbar' ? me === 0 && t > TUMBAR_LOCK_S : together.kind !== 'beso';
    if (together.kind === 'sentados' || together.kind === 'regazo') {
      const settled = t >= SEAT_ENTRY_SECONDS;
      return <div style={{ ...leaveRow, width: 'calc(100vw - 24px)', maxWidth: 430, justifyContent: 'center', flexWrap: 'wrap' }} onPointerDown={e => e.stopPropagation()}>
        <button style={leaveInRow} onClick={() => net.send({ type: 'togetherEnd' })}>Levantarnos</button>
        {together.kind === 'sentados' && <button style={leaveInRow} aria-pressed={together.variant === SEAT_SHOULDER} disabled={!settled} onClick={() => net.send({ type: 'togetherVariant', variant: together.variant === SEAT_SHOULDER ? SEAT_UPRIGHT : SEAT_SHOULDER })}>{together.variant === SEAT_SHOULDER ? 'Enderezarnos' : me === 0 ? 'En mi hombro' : 'En tu hombro'}</button>}
        <button style={{ ...leaveInRow, background: COLORS.candle, color: COLORS.onCandle, opacity: settled ? 1 : .45 }} disabled={!settled} onClick={() => net.send({ type: 'propose', kind: together.kind === 'regazo' ? 'sentados' : 'regazo' })}>
          {together.kind === 'regazo' ? 'Sentarnos al lado' : me === 0 ? 'En mis piernas' : 'En tus piernas'}
        </button>
      </div>;
    }
    if (together.kind === 'farolitos' && keep) {
      // Cada uno escribe su deseo (secreto: el otro no lo ve) y suelta su farolito.
      const mine = lanternHands.released[me];
      const theirs = lanternHands.released[other];
      const release = () => {
        const text = wish.trim();
        if (!text) return;
        keep.set('farolito', keep.newKey('f'), {
          texto: text,
          por: me,
          x: Math.round(coupleView.x[me] * 100) / 100,
          z: Math.round(coupleView.z[me] * 100) / 100,
          at: Date.now(),
          sesion: together.startedAt,
        });
        setWish('');
      };
      return (
        <div style={cardTop} onPointerDown={(e) => e.stopPropagation()}>
          {!mine ? (
            <>
              <p style={cardText}>Pide un deseo 🏮</p>
              <input style={wishField} value={wish} maxLength={140} placeholder="Tu deseo (es secreto)…" onChange={(e) => setWish(e.target.value)} />
              <div style={row}>
                <button style={secondary} onClick={() => net.send({ type: 'togetherEnd' })}>
                  Ahora no
                </button>
                <button style={{ ...primary, opacity: wish.trim() ? 1 : 0.5 }} disabled={!wish.trim()} onClick={release}>
                  Soltar 🏮
                </button>
              </div>
            </>
          ) : (
            <>
              <p style={cardText}>{theirs ? 'Mira cómo suben juntos ✨' : `Esperando el de ${name(other)}…`}</p>
              <button style={secondary} onClick={() => net.send({ type: 'togetherEnd' })}>
                {label}
              </button>
            </>
          )}
        </div>
      );
    }
    if (together.kind === 'fogata') {
      // Tostar (se mantiene), comer, y un aviso cortito de cómo salió.
      const event = campfire.lastEvent && performance.now() - campfire.lastEvent.at < 2200 ? campfire.lastEvent : null;
      const ready = campfire.doneness[me] > 0.2;
      const hold = (on: boolean) => () => {
        campfire.toasting = on;
      };
      return (
        <>
          {event && <div style={toast}>{event.kind === 'burnt' ? '¡Se quemó! 😂' : event.perfect ? '¡Perfecto! 😋' : 'Mmm 😊'}</div>}
          <div style={{ ...leaveRow, width: 'calc(100vw - 24px)', maxWidth: 430, justifyContent: 'center', flexWrap: 'wrap' }}>
            <button style={leaveInRow} onClick={() => net.send({ type: 'togetherEnd' })}>
              {label}
            </button>
            <button
              style={{ ...leaveInRow, background: COLORS.candle, color: COLORS.onCandle, touchAction: 'none' }}
              onPointerDown={hold(true)}
              onPointerUp={hold(false)}
              onPointerCancel={hold(false)}
              onPointerLeave={hold(false)}
            >
              Tostar 🔥
            </button>
            <button style={{ ...leaveInRow, opacity: ready ? 1 : 0.45 }} disabled={!ready} onClick={() => eatMarshmallow(net, me)}>
              Comer 😋
            </button>
            <button style={leaveInRow} disabled={t < SEAT_ENTRY_SECONDS} onClick={() => net.send({ type: 'propose', kind: 'regazo' })}>{me === 0 ? 'En mis piernas' : 'En tus piernas'}</button>
          </div>
        </>
      );
    }
    if (together.kind === 'picnic') {
      // Después de extender la manta quedan sentados; de ahí, acostarse o sacar sándwiches (y comer: cada toque, un
      // mordisco); acostados, volver a sentarse (Jorge, 27 nov).
      const settled = t > PICNIC_SPREAD_S + PICNIC_SIT_S;
      const variant = (next: number) => () => net.send({ type: 'togetherVariant', variant: next });
      const warm = { ...leaveInRow, background: COLORS.candle, color: COLORS.onCandle };
      return (
        <div style={leaveRow} onPointerDown={(e) => e.stopPropagation()}>
          <button style={leaveInRow} onClick={() => net.send({ type: 'togetherEnd' })}>
            {label}
          </button>
          {settled && together.variant === PICNIC_MEAL && (
            <button style={{ ...warm, opacity: hasSandwich(me) ? 1 : 0.6, touchAction: 'manipulation' }} onClick={() => biteSandwich(net, me)}>
              Comer 🥪
            </button>
          )}
          {settled && together.variant === PICNIC_SIT && (
            <button style={warm} onClick={variant(PICNIC_MEAL)}>
              Sándwiches 🥪
            </button>
          )}
          {settled && together.variant !== PICNIC_LIE && (
            <button style={leaveInRow} onClick={variant(PICNIC_LIE)}>
              Acostarnos
            </button>
          )}
          {settled && together.variant === PICNIC_LIE && (
            <button style={warm} onClick={variant(PICNIC_SIT)}>
              Sentarnos
            </button>
          )}
        </div>
      );
    }
    if (together.kind === 'cama') {
      return <BedMoment variant={together.variant} disabled={t < BED_ENTRY_SECONDS || together.gettingUpAt !== undefined} gettingUp={together.gettingUpAt !== undefined}
        onVariant={variant => net.send({ type: 'togetherVariant', variant })}
        onLeave={() => net.send({ type: 'togetherEnd' })} />;
    }

    if (canChainTogether(together, 'beso') || canChainTogether(together, 'abrazo')) {
      // De las manos (o abrazados): besarse o abrazarse sin soltarse, o soltarse.
      const next = OPTIONS.filter((option) => canChainTogether(together, option.kind));
      return (
        <div style={leaveRow} onPointerDown={(e) => e.stopPropagation()}>
          <button style={leaveInRow} onClick={() => net.send({ type: 'togetherEnd' })}>
            {label}
          </button>
          {next.map((option) => (
            <button key={option.kind} style={{ ...leaveInRow, background: COLORS.candle, color: COLORS.onCandle }} onClick={() => net.send({ type: 'propose', kind: option.kind as 'beso' })}>
              {option.label === 'Tomarnos de las manos' ? 'De las manos' : option.label} {option.icon}
            </button>
          ))}
        </div>
      );
    }
    if (!label || !mine) return null;
    return (
      <button style={leave} onClick={() => net.send({ type: 'togetherEnd' })}>
        {label}
      </button>
    );
  }

  if (hidden) return null;
  const distance = Math.hypot(coupleView.x[0] - coupleView.x[1], coupleView.z[0] - coupleView.z[1]);
  const here = net.connected[other];
  // La cama solo aparece en el menú junto a la cama (los dos cerca).
  const nearBed = bedNearby;
  const nearFire = fireNearby;
  const choose = (option: Option) => {
    setOpen(false);
    if (option.kind === 'cargar' || (option.kind === 'tumbar' && me === 1)) net.send({ type: 'together', kind: option.kind });
    else net.send({ type: 'propose', kind: option.kind as 'beso' });
  };

  return (
    <>
      <button style={openButton(open)} onClick={() => setOpen(!open)} aria-label="Juntos">
        ♡
      </button>
      {open && (
        <div style={menu} onPointerDown={(e) => e.stopPropagation()}>
          {OPTIONS.filter((option) => isTogetherEnabled(option.kind) && (option.only === undefined || option.only === me) && (option.kind !== 'cama' || nearBed) && (option.kind !== 'fogata' || nearFire)).map((option) => {
            const near = here && (option.kind === 'cama' ? nearBed : option.kind === 'fogata' ? nearFire : distance <= TOGETHER_REACH[option.kind]);
            return (
              <button key={option.kind + option.label} style={menuItem(near)} disabled={!near} onClick={() => choose(option)}>
                <span style={{ fontSize: 20 }}>{option.icon}</span>
                <span>
                  {option.label}
                </span>
              </button>
            );
          })}
          <p style={hint}>{!here ? `${name(other)} no está` : distance > 3 ? `Acércate a ${name(other)}` : ' '}</p>
        </div>
      )}
    </>
  );
}

// Encima de «Saltar» (que está encima de la mano).
const EMOTE_SIZE = 50;
const openButton = (active: boolean): CSSProperties => ({
  position: 'fixed',
  right: 28,
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 176px)',
  width: EMOTE_SIZE,
  height: EMOTE_SIZE,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  font: `700 22px ${SANS}`,
  color: active ? COLORS.onCandle : PALETTE.pink,
  background: active ? COLORS.candle : COLORS.overlay,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  touchAction: 'manipulation',
  zIndex: 3,
});
const menu: CSSProperties = {
  position: 'fixed',
  right: 16,
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 236px)',
  display: 'flex',
  flexDirection: 'column',
  gap: 6,
  padding: 8,
  borderRadius: 18,
  background: alpha(PALETTE.dusk, 0.92),
  border: `1px solid ${alpha(PALETTE.pink, 0.4)}`,
  zIndex: 4,
  maxHeight: 'calc(100vh - 300px - env(safe-area-inset-top))',
  overflowY: 'auto',
  width: 'min(240px, calc(100vw - 32px))',
  boxSizing: 'border-box',
};
const menuItem = (enabled: boolean): CSSProperties => ({
  display: 'flex',
  alignItems: 'center',
  gap: 10,
  minWidth: 150,
  minHeight: 44,
  flexShrink: 0,
  padding: '6px 14px',
  borderRadius: 12,
  border: 'none',
  background: enabled ? alpha(PALETTE.pink, 0.16) : 'transparent',
  color: COLORS.text,
  opacity: enabled ? 1 : 0.4,
  font: `600 15px ${SANS}`,
  textAlign: 'left',
});
const hint: CSSProperties = { margin: '2px 4px 0', color: COLORS.muted, font: `12px ${SANS}`, minHeight: 14 };

const bottom = 'calc(max(24px, env(safe-area-inset-bottom)) + 68px)';
const leave: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom,
  transform: 'translateX(calc(-50% + 12px))',
  padding: '11px 22px',
  borderRadius: 999,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
  background: COLORS.overlay,
  color: COLORS.overlayText,
  font: `600 15px ${SANS}`,
  touchAction: 'manipulation',
  zIndex: 3,
};
// 16 px o más: con menos, iOS hace zoom al enfocar.
const wishField: CSSProperties = { width: '100%', boxSizing: 'border-box', padding: '10px 12px', borderRadius: 12, border: `1px solid ${COLORS.overlayLine}`, background: alpha(PALETTE.pink, 0.08), color: COLORS.text, font: `16px ${SANS}`, outline: 'none' };
const toast: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 130px)',
  transform: 'translateX(-50%)',
  padding: '8px 16px',
  borderRadius: 999,
  background: alpha(PALETTE.dusk, 0.9),
  border: `1px solid ${alpha(PALETTE.pink, 0.5)}`,
  color: COLORS.text,
  font: `600 15px ${SANS}`,
  zIndex: 4,
  pointerEvents: 'none',
};
// Varios botones en fila (la cama, la fogata): más compactos, y un poco más arriba para no tocar el joystick ni la mano.
// (Justo encima del chat: más arriba tapaban a los personajes, Jorge 27 nov. Durante una interacción el joystick y la
// mano no están.)
const leaveRow: CSSProperties = { position: 'fixed', left: '50%', bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 64px)', transform: 'translateX(-50%)', display: 'flex', gap: 6, zIndex: 3 };
const leaveInRow: CSSProperties = { ...leave, position: 'static', transform: 'none', whiteSpace: 'nowrap', padding: '10px 13px', font: `600 14px ${SANS}` };
const card: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom,
  transform: 'translateX(-50%)',
  width: 'min(84vw, 300px)',
  padding: '14px 16px',
  borderRadius: 18,
  background: alpha(PALETTE.dusk, 0.94),
  border: `1px solid ${alpha(PALETTE.pink, 0.5)}`,
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'center',
  gap: 10,
  zIndex: 4,
};
const cardText: CSSProperties = { margin: 0, color: COLORS.text, font: `600 15px ${SANS}`, textAlign: 'center' };
const row: CSSProperties = { display: 'flex', gap: 8 };
const primary: CSSProperties = {
  padding: '10px 18px',
  borderRadius: 999,
  border: 'none',
  background: COLORS.candle,
  color: COLORS.onCandle,
  font: `600 15px ${SANS}`,
};
const secondary: CSSProperties = { ...primary, background: 'transparent', color: COLORS.overlayText, border: `1px solid ${COLORS.overlayLine}` };
// Arriba (el teclado tapa la parte de abajo).
const cardTop: CSSProperties = { ...card, bottom: 'auto', top: 'calc(max(12px, env(safe-area-inset-top)) + 56px)' };

// Uses the same action menu and palette as the rest of the game. The middle stays free for chat.
const bedStand: CSSProperties = {
  position: 'fixed', left: 24, bottom: 'max(24px, env(safe-area-inset-bottom))',
  width: 104, height: 104, borderRadius: '50%', border: `1px solid ${COLORS.overlayLine}`,
  background: COLORS.overlay, color: COLORS.overlayText, font: `600 14px ${SANS}`, touchAction: 'manipulation', zIndex: 3,
};

export function BedMoment({ variant, disabled = false, gettingUp = false, onVariant, onLeave }: { variant: number; disabled?: boolean; gettingUp?: boolean; onVariant: (variant: number) => void; onLeave: () => void }) {
  const [open, setOpen] = useState(false);
  return <>
    <button style={bedStand} disabled={gettingUp} onClick={onLeave}>{gettingUp ? 'Levantándonos…' : 'Levantarnos'}</button>
    <button style={openButton(open)} onClick={() => setOpen(!open)} aria-label="Posiciones en la cama" aria-expanded={open}>♡</button>
    {open && <div style={menu} aria-label="Posiciones en la cama" onPointerDown={e => e.stopPropagation()}>
      {BED_POSES.map((pose, i) => <button key={pose} aria-pressed={variant === i} disabled={disabled}
        style={{ ...menuItem(!disabled), background: variant === i ? alpha(PALETTE.candle, 0.22) : 'transparent' }}
        onClick={() => { onVariant(i); setOpen(false); }}>
        <span style={{ fontSize: 20 }}>{['♡', '☾', '∞'][i]}</span>
        <span>{['En tu pecho', 'Cucharita', 'Frente a frente'][i]}</span>
      </button>)}
    </div>}
  </>;
}
