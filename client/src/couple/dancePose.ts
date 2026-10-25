import saved from './dancePose.json';

/**
 * Cómo se ponen los brazos, las manos y las caras en el baile del claro. Lo ajusta Jorge en el editor de poses
 * (?modelos=pose), que lo cambia en vivo y lo guarda en dancePose.json.
 *
 * Distancias en alturas de cuerpo (de quien mueve la mano, salvo donde se dice). Codos: hacia dónde apunta el codo,
 * [arriba, adelante, afuera], en alturas de cuerpo desde el hombro. Manos: giro extra de la mano en grados [x, y, z].
 * Beso: grados de inclinación hacia adelante de espalda, pecho y cabeza (negativo: hacia atrás); `turn` gira la
 * cabeza hacia su izquierda y `tilt` la ladea. `gap` es la distancia entre los dos (m) y `side` corre a ella hacia la
 * izquierda de él (m), para que los labios coincidan.
 */
export type DancePose = typeof saved;
export type ArmName = 'elLeft' | 'elRight' | 'ellaLeft' | 'ellaRight';
export type Triple = [number, number, number];

// El que usan todos, en cada cuadro. El editor lo cambia en el lugar.
export const dancePose: DancePose = structuredClone(saved);
export const savedDancePose: DancePose = saved;
