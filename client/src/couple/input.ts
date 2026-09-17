import type { BodyInput, Vec2 } from '@shared/simulation.ts';

type KeyMap = { up: string; down: string; left: string; right: string; hand: string[] };

// Screen up moves away from the camera (-Z), screen right moves towards +X.
const KEYMAPS: [KeyMap, KeyMap] = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', hand: ['KeyE', 'Space'] },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', hand: ['Enter', 'ShiftRight'] },
];

const CONTROL_CODES = new Set(KEYMAPS.flatMap((m) => [m.up, m.down, m.left, m.right, ...m.hand]));

const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

export class InputState {
  touchTarget: 0 | 1 = 1;
  touchMove: Vec2 = { x: 0, z: 0 };
  touchHand = false;
  devHands: [boolean, boolean] = [false, false];
  private readonly keys = new Set<string>();
  private presses: { player: 0 | 1; timeStamp: number }[] = [];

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
    }
    return { move, offerHand };
  }
}
