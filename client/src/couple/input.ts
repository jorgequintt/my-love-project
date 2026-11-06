import type { BodyInput, Vec2 } from '@shared/simulation.ts';

type KeyMap = { up: string; down: string; left: string; right: string; hand: string[] };

// Screen up moves away from the camera (-Z), screen right moves towards +X.
const KEYMAPS: [KeyMap, KeyMap] = [
  { up: 'KeyW', down: 'KeyS', left: 'KeyA', right: 'KeyD', hand: ['KeyE', 'Space'] },
  { up: 'ArrowUp', down: 'ArrowDown', left: 'ArrowLeft', right: 'ArrowRight', hand: ['Enter', 'ShiftRight'] },
];

const CONTROL_CODES = new Set([...KEYMAPS.flatMap((m) => [m.up, m.down, m.left, m.right, ...m.hand]), 'KeyJ', 'KeyK']);

const isTyping = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement;

/**
 * Qué se puede hacer con los bancos ahora mismo, para los botones: la escena lo calcula cada cuadro
 * para quien maneja este teléfono, y la interfaz se entera solo cuando cambia.
 */
// lie: el lugar (el cercano, o donde está) es la cama: «Acostarse» en vez de «Sentarse» (SC-25).
export type SeatStatus = { canSit: number | null; seated: boolean; beside: boolean; cuddling: boolean; lie: boolean };
const NO_SEAT: SeatStatus = { canSit: null, seated: false, beside: false, cuddling: false, lie: false };

export class InputState {
  // Hacia dónde mira la cámara (radianes; 0: hacia el norte, como siempre). El joystick y las teclas mueven según la
  // pantalla, así que se giran con ella: arriba es siempre «hacia adelante en la pantalla».
  cameraYaw = 0;
  touchTarget: 0 | 1 = 1;
  touchMove: Vec2 = { x: 0, z: 0 };
  touchHand = false;
  // Saltar y girar: cada toque sube la cuenta (par: saltar, impar: girar).
  emote = 0;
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
    if (now.canSit === next.canSit && now.seated === next.seated && now.beside === next.beside && now.cuddling === next.cuddling && now.lie === next.lie) return;
    this.seatStatus = next;
    for (const listener of this.seatListeners) listener();
  }

  sit(spot: number | null) {
    this.seatRequest = spot;
    if (spot === null) this.cuddle = false;
  }

  // Un salto o un llamado (con los botones, o J y K en el teclado). Pares: salto; impares: llamado.
  doEmote(kind: 'jump' | 'call') {
    const next = this.emote + 1;
    this.emote = kind === 'jump' ? (next % 2 === 0 ? next : next + 1) : next % 2 === 1 ? next : next + 1;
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
      if (!e.repeat && e.code === 'KeyJ') this.doEmote('jump');
      if (!e.repeat && e.code === 'KeyK') this.doEmote('call');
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
      return { move: this.toWorld(move), offerHand, seat: this.seatRequest, cuddle: this.cuddle, emote: this.emote };
    }
    return { move: this.toWorld(move), offerHand };
  }

  // De la pantalla al mundo: derecha de la pantalla = (cos, −sen); abajo de la pantalla = (sen, cos).
  private toWorld(move: Vec2): Vec2 {
    const cos = Math.cos(this.cameraYaw);
    const sin = Math.sin(this.cameraYaw);
    return { x: move.x * cos + move.z * sin, z: -move.x * sin + move.z * cos };
  }
}
