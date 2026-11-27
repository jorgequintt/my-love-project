import type { Seat } from '@shared/protocol.ts';

/** Alguien atrapó al conejito dorado: lo escuchan el cartel (y quien quiera celebrarlo). */
type Listener = (seat: Seat) => void;
const listeners = new Set<Listener>();
export const onGoldenCaught = (listener: Listener) => {
  listeners.add(listener);
  return () => void listeners.delete(listener);
};
export const emitGoldenCaught = (seat: Seat) => listeners.forEach((listener) => listener(seat));
