import type { ComponentType } from 'react';
import type { MinigameFinish, MinigameId, MinigameOutcome } from '@shared/minigames/catalog.ts';
import type { MinigameEvent, Seat } from '@shared/protocol.ts';
import type { Sfx } from './sfx';

// Lo último que se supo de cada jugador que no se controla aquí.
export class RemoteFeed {
  readonly data: [number[] | null, number[] | null] = [null, null];
  readonly receivedAt: [number, number] = [0, 0];
  // Los eventos, en orden (confiables, a diferencia del progreso). Al volver a una partida, empieza con los
  // de los dos; después se suman los que llegan del otro. Cada juego los recorre con su propio índice.
  readonly events: MinigameEvent[] = [];

  push(seat: Seat, data: number[]) {
    this.data[seat] = data;
    this.receivedAt[seat] = performance.now();
  }

  pushEvent(event: MinigameEvent) {
    this.events.push(event);
  }

  // Volvió la conexión: se suman los del otro que se perdieron mientras tanto (el servidor manda todos).
  mergeEvents(log: MinigameEvent[], mine: Seat) {
    const other = mine === 0 ? 1 : 0;
    const known = this.events.filter((e) => e.seat === other).length;
    this.events.push(...log.filter((e) => e.seat === other).slice(known));
  }

  // Sin noticias hace rato: se dibuja como fantasma, igual que en el jardín.
  stale(seat: Seat, now = performance.now()) {
    return now - this.receivedAt[seat] > 1500;
  }
}

export type MinigameContext = {
  seed: string;
  limitSeconds: number;
  // Segundos de juego desde el «¡ya!» (negativos durante la cuenta regresiva). Igual en los dos teléfonos.
  now: () => number;
  // Los puestos que se juegan en este dispositivo: el propio en red, los dos sin servidor.
  local: readonly Seat[];
  remote: RemoteFeed;
  // Al entrar a una partida ya empezada (recargó, se cortó): lo último que se supo de cada puesto.
  // Cada juego retoma el propio desde ahí; null si se empieza de cero.
  resume: readonly [number[] | null, number[] | null];
  // Modelos chibi ya descargados, por puesto.
  models: readonly [string, string];
  report: (seat: Seat, data: number[]) => void;
  // Un evento confiable para el otro teléfono (ver RemoteFeed.events).
  event: (seat: Seat, data: number[]) => void;
  // Cuántas veces jugaron ya este juego (para turnarse los papeles).
  plays: number;
  finish: (seat: Seat, finish: MinigameFinish) => void;
  // Alguien llegó a la meta en un juego que se corta con el primero: hay que terminar con lo que haya.
  stopped: () => boolean;
  sfx: Sfx;
  // La escena ya se dibujó: se puede levantar la cortina.
  sceneReady: () => void;
  // El resultado, en cuanto se sabe (null mientras tanto): el que ganó baila y el otro se lamenta.
  outcome: () => MinigameOutcome | null;
};

export type MinigameComponent = ComponentType<{ ctx: MinigameContext }>;

export type MinigameRegistry = Record<MinigameId, MinigameComponent>;
