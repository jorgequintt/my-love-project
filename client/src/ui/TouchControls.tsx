import { useRef, useState, type CSSProperties, type PointerEvent, type RefObject } from 'react';
import type { InputState } from '../couple/input';
import { COLORS, PALETTE, alpha } from './theme';

const JOYSTICK_RADIUS = 48;

export function Joystick({ input }: { input: InputState }) {
  const base = useRef<HTMLDivElement>(null);
  const knob = useRef<HTMLDivElement>(null);
  const pointerId = useRef<number | null>(null);

  const track = (e: PointerEvent<HTMLDivElement>) => {
    const rect = base.current!.getBoundingClientRect();
    const dx = e.clientX - (rect.left + rect.width / 2);
    const dy = e.clientY - (rect.top + rect.height / 2);
    const length = Math.hypot(dx, dy);
    const clamp = length > JOYSTICK_RADIUS ? JOYSTICK_RADIUS / length : 1;
    knob.current!.style.transform = `translate(${dx * clamp}px, ${dy * clamp}px)`;
    input.touchMove = { x: (dx * clamp) / JOYSTICK_RADIUS, z: (dy * clamp) / JOYSTICK_RADIUS };
  };

  const release = (e: PointerEvent<HTMLDivElement>) => {
    if (e.pointerId !== pointerId.current) return;
    pointerId.current = null;
    knob.current!.style.transform = '';
    input.touchMove = { x: 0, z: 0 };
  };

  return (
    <div
      ref={base}
      role="button"
      aria-label="Moverse"
      data-juntos-hide
      data-carry-move
      style={joystickBase}
      onPointerDown={(e) => {
        pointerId.current = e.pointerId;
        e.currentTarget.setPointerCapture(e.pointerId);
        track(e);
      }}
      onPointerMove={(e) => {
        if (e.pointerId === pointerId.current) track(e);
      }}
      onPointerUp={release}
      onPointerCancel={release}
    >
      <div ref={knob} style={joystickKnob} />
    </div>
  );
}

type HandButtonProps = {
  input: InputState;
  label: string;
  ringRef: RefObject<HTMLDivElement | null>;
};

export function HandButton({ input, label, ringRef }: HandButtonProps) {
  const [pressed, setPressed] = useState(false);
  const set = (value: boolean) => {
    input.touchHand = value;
    setPressed(value);
  };

  return (
    <div
      role="button"
      aria-pressed={pressed}
      data-juntos-hide
      style={handButton(pressed)}
      onPointerDown={(e) => {
        e.currentTarget.setPointerCapture(e.pointerId);
        input.press(input.touchTarget, e.timeStamp);
        set(true);
      }}
      onPointerUp={() => set(false)}
      onPointerCancel={() => set(false)}
    >
      <div ref={ringRef} style={beatRing} />
      {label}
    </div>
  );
}

/** Saltar y llamar (SV-23, SV-25): dos botones chicos encima del de la mano. El otro también lo ve (y lo oye). */
export function EmoteButtons({ input }: { input: InputState }) {
  return (
    <>
      <div role="button" data-juntos-hide style={emoteButton(EMOTE_RIGHT + EMOTE_SIZE + 10)} onPointerDown={() => input.doEmote('call')}>
        Llamar
      </div>
      <div role="button" data-juntos-hide style={emoteButton(EMOTE_RIGHT)} onPointerDown={() => input.doEmote('jump')}>
        Saltar
      </div>
    </>
  );
}

const EMOTE_SIZE = 50;
const EMOTE_RIGHT = 28;
const emoteButton = (right: number): CSSProperties => ({
  ...noTouchDefaults,
  // Encima del botón de la mano (104 px), con un respiro.
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 116px)',
  right,
  width: EMOTE_SIZE,
  height: EMOTE_SIZE,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  font: '600 12px system-ui, sans-serif',
  color: COLORS.overlayText,
  background: COLORS.overlay,
  border: `1px solid ${alpha(PALETTE.pink, 0.45)}`,
});

const beatRing: CSSProperties = {
  position: 'absolute',
  inset: -6,
  borderRadius: '50%',
  border: `2px solid ${COLORS.candle}`,
  opacity: 0,
  pointerEvents: 'none',
};

const noTouchDefaults: CSSProperties = {
  position: 'fixed',
  bottom: 'max(24px, env(safe-area-inset-bottom))',
  touchAction: 'none',
  userSelect: 'none',
  WebkitUserSelect: 'none',
};

const joystickBase: CSSProperties = {
  ...noTouchDefaults,
  left: 24,
  width: JOYSTICK_RADIUS * 2 + 32,
  height: JOYSTICK_RADIUS * 2 + 32,
  borderRadius: '50%',
  background: COLORS.overlay,
  border: `1px solid ${COLORS.overlayLine}`,
  display: 'grid',
  placeItems: 'center',
};

const joystickKnob: CSSProperties = {
  width: 52,
  height: 52,
  borderRadius: '50%',
  background: alpha(PALETTE.pink, 0.85),
  pointerEvents: 'none',
};

const handButton = (pressed: boolean): CSSProperties => ({
  ...noTouchDefaults,
  right: 24,
  width: 104,
  height: 104,
  borderRadius: '50%',
  display: 'grid',
  placeItems: 'center',
  font: '600 16px system-ui, sans-serif',
  color: pressed ? COLORS.onCandle : COLORS.overlayText,
  background: pressed ? COLORS.candle : COLORS.overlay,
  border: `1px solid ${alpha(PALETTE.pink, 0.6)}`,
});
