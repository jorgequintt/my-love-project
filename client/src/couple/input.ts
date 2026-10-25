import type { BodyInput, Vec2 } from '@shared/simulation.ts';

type KeyMap = { up: string; down: string; left: string; right: string; hand: string[] };

// Screen up moves away from the camera (-Z), screen right moves towards +X.
const KEYMAPS: [KeyMap, KeyMap] = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', hand: ['KeyE', 'Space'] },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', hand: ['Enter', 'ShiftRight'] },
];

const CONTROL_CODES = new Set(KEYMAPS.flatMap((m) => [m.up, m.down, m.left, m.right, ...m.hand]));

const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

/**
 * Qué se puede hacer con los bancos ahora mismo, para los botones: la escena lo calcula cada cuadro
 * para quien maneja este teléfono, y la interfaz se entera solo cuando cambia.
 */
export type SeatStatus = { canSit: number | null; seated: boolean; beside: boolean; cuddling: boolean };
const NO_SEAT: SeatStatus = { canSit: null, seated: false, beside: false, cuddling: false };

export class InputState {
  touchTarget: 0 | 1 = 1;
  touchMove: Vec2 = { x: 0, z: 0 };
  touchHand = false;
  devHands: [boolean, boolean] = [false, false];
  // Lo que pide quien maneja este teléfono: sentarse en ese lugar (o null, de pie) y acurrucarse.
  seatRequest: number | null = null;
  cuddle = false;
  private seatStatus: SeatStatus = NO_SEAT;
  private readonly seatListeners = new Set<() => void>();
  private readonly keys = new Set<string>();
  private presses: { player: 0 | 1; timeStamp: number }[] = [];

  getSeatStatus = () => this.seatStatus;

  subscribeSeat = (listener: () => void) => {
    this.seatListeners.add(listener);
    return () => {
      this.seatListeners.delete(listener);
    };
  };

  setSeatStatus(next: SeatStatus) {
    const now = this.seatStatus;
    if (now.canSit === next.canSit && now.seated === next.seated && now.beside === next.beside && now.cuddling === next.cuddling) return;
    this.seatStatus = next;
    for (const listener of this.seatListeners) listener();
  }

  sit(spot: number | null) {
    this.seatRequest = spot;
    if (spot === null) this.cuddle = false;
  }

  press(player: 0 | 1, timeStamp: number) {
    this.presses.push({ player, timeStamp });
  }

  drainPresses() {
    const presses = this.presses;
    this.presses = [];
    return presses;
  }

  attach() {
    const down = (e: KeyboardEvent) => {
      // Escribiendo en el chat, las teclas son texto, no movimiento.
      if (!CONTROL_CODES.has(e.code) || isTyping(e)) return;
      e.preventDefault();
      this.keys.add(e.code);
      const player = KEYMAPS.findIndex((m) => m.hand.includes(e.code));
      if (player !== -1 && !e.repeat) this.press(player as 0 | 1, e.timeStamp);
    };
    const up = (e: KeyboardEvent) => this.keys.delete(e.code);
    const clear = () => this.keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    // Al empezar a escribir se sueltan las teclas que estuvieran apretadas, para que nadie siga caminando solo.
    window.addEventListener('focusin', clear);
    return () => {
      window.removeEventListener('focusin', clear);
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }

  read(index: 0 | 1): BodyInput {
    const map = KEYMAPS[index];
    const pressed = (code: string) => (this.keys.has(code) ? 1 : 0);
    const move = {
      x: pressed(map.right) - pressed(map.left),
      z: pressed(map.down) - pressed(map.up),
    };
    let offerHand = map.hand.some((code) => this.keys.has(code)) || this.devHands[index];
    if (index === this.touchTarget) {
      move.x += this.touchMove.x;
      move.z += this.touchMove.z;
      offerHand ||= this.touchHand;
      return { move, offerHand, seat: this.seatRequest, cuddle: this.cuddle };
    }
    return { move, offerHand };
  }
}
