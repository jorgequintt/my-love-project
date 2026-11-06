/**
 * Llamar (SV-25): cuando alguno llama (el propio al tocar el botón; el del otro, cuando llegan sus controles), Couple
 * avisa aquí y lo escuchan el silbido, el aro, el aviso de dónde está y los pajaritos.
 */
type Listener = (seat: 0 | 1) => void;
const listeners = new Set<Listener>();

export function onCall(listener: Listener) {
  listeners.add(listener);
  return () => void listeners.delete(listener);
}

export function emitCall(seat: 0 | 1) {
  listeners.forEach((listener) => listener(seat));
}
