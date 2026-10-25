import { finalFormation, type DanceConfig, type DanceStyle, type Formation } from './dance.ts';

// La vuelta de la cámara en el baile del claro: arranca detrás de la pareja (ángulo 0, hacia +z desde el centro) y
// termina de perfil. Los ángulos van como en sceneShot: la cámara queda en (sin a, cos a) desde el centro.
const ORBIT_NATURAL = 1.4;

// Dónde termina: perpendicular a la línea que los une; de los dos lados (y sus vueltas), el más cercano a unos 80°.
export function orbitEndAngle(endHeading: number) {
  const profile = endHeading + Math.PI / 2;
  return profile + Math.round((ORBIT_NATURAL - profile) / Math.PI) * Math.PI;
}

/**
 * Bailando bajo la glorieta: la cámara termina de perfil, y detrás de las caras (del otro lado del centro) no tiene
 * que quedar una columna. Gira apenas el comienzo (hasta media separación entre columnas) para que el perfil final
 * caiga justo en el medio entre dos. `columns` y `rotation`: cuántas columnas y cómo está girada la glorieta.
 */
export function alignWithColumns(start: Formation, config: DanceConfig, style: DanceStyle, columns: number, rotation: number): Formation {
  const spacing = (Math.PI * 2) / columns;
  const end = orbitEndAngle(finalFormation(start, config, style).heading);
  const gap = rotation + spacing / 2;
  const target = gap + Math.round((end - gap) / spacing) * spacing;
  return { center: start.center, heading: start.heading + (target - end) };
}
