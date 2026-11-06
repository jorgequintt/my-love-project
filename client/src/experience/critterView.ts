import type { CritterSnapshot } from '@shared/critters.ts';

/**
 * Los animalitos como se ven ahora: los del servidor, o (sin conexión, SC-11) los que mueve el propio teléfono.
 * Lo escribe `Critters` cada cuadro; lo leen los brazos de quien carga uno y el botón de la mano.
 */
export const critterView: { list: CritterSnapshot[] | null } = { list: null };
