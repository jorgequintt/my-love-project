import { FABLE } from '@shared/dance.ts';

/**
 * Las luces del claro de la luna (velas, faroles de papel, faroles de gancho y la glorieta): si el baile tiene el
 * momento «Encender las luces», están apagadas hasta que llega, y se encienden de a una —de adentro hacia afuera,
 * dando la vuelta, al compás de la canción—, cada una como una llama que prende; la glorieta, al final.
 *
 * Es un estado compartido: lo arma la experiencia (o el editor mientras prueba), lo dispara el momento y la escena lo
 * lee cuadro a cuadro. Después del baile quedan encendidas toda la noche.
 */
export const gladeLights = {
  // Si se apagan hasta el momento: en la experiencia sí; en el editor, solo mientras se prueba.
  armed: false,
  // Cuándo empezó a encenderse (performance.now()), o null si todavía no.
  start: null as number | null,
  // En qué segundo de la línea de tiempo empezó (el de la canción, en el claro): para caer en los tiempos.
  at: 0,
  // Cuánto tarda de la primera a la última (s), y si cada una cae en un tiempo de la canción.
  duration: 14,
  onBeat: true,
  // Ya bailaron (es de noche): encendidas, pase lo que pase.
  alwaysOn: false,
  // En el editor, «Detener» las vuelve a apagar para probar de nuevo; en el juego, una vez encendidas quedan así.
  resetOnStop: false,
};

const BEAT = 60 / FABLE.bpm;

/**
 * Cuánto brilla (0–1) una luz que va en el lugar `order` (0: la primera, 1: la última) en el momento `now`.
 * `seed` (0–1) cambia un poco el parpadeo de cada una.
 */
export function lightLevel(order: number, seed: number, now: number) {
  if (!gladeLights.armed || gladeLights.alwaysOn) return 1;
  if (gladeLights.start === null) return 0;
  let offset = order * gladeLights.duration;
  if (gladeLights.onBeat) {
    const songTime = gladeLights.at + offset;
    const snapped = FABLE.firstDownbeat + Math.round((songTime - FABLE.firstDownbeat) / BEAT) * BEAT;
    offset = Math.max(0, snapped - gladeLights.at);
  }
  return catchFlame((now - gladeLights.start) / 1000 - offset, seed);
}

// Una llama que prende: un chispazo, se achica, vuelve a subir, titila una vez más y se asienta, en un segundo.
function catchFlame(t: number, seed: number) {
  if (t <= 0) return 0;
  if (t >= 1.1) return 1;
  const dip = 0.25 + 0.2 * seed;
  const keys: [number, number][] = [
    [0, 0],
    [0.08, 0.55],
    [0.18, dip],
    [0.34, 0.8],
    [0.46, 0.45 + 0.15 * seed],
    [0.7, 0.92],
    [1.1, 1],
  ];
  for (let i = 1; i < keys.length; i++) {
    const [t1, v1] = keys[i];
    if (t <= t1) {
      const [t0, v0] = keys[i - 1];
      const u = (t - t0) / (t1 - t0);
      return v0 + (v1 - v0) * u * u * (3 - 2 * u);
    }
  }
  return 1;
}
