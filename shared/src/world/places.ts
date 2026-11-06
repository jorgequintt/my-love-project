/**
 * Los lugares del bosque (docs/bosque.md, BQ-20 a BQ-30): dónde están, cómo se llaman y qué se encuentra en cada uno
 * (SC-65, BQ-61). Los usan el generador del bosque y el juego de encontrar (fase 12).
 */
export type PlaceId = 'casita' | 'prado' | 'islita' | 'hongos' | 'jardin' | 'laguito' | 'arbol' | 'pinar' | 'tronco' | 'mirador' | 'luciernagas';

export const PLACES: Record<PlaceId, { x: number; z: number; r: number; name: string }> = {
  casita: { x: -45, z: 0, r: 14, name: 'La casita' },
  prado: { x: -35, z: 70, r: 17, name: 'El prado de las flores' },
  islita: { x: -72, z: 15, r: 3, name: 'La islita del sauce' },
  hongos: { x: -55, z: -60, r: 12, name: 'El bosque de los hongos' },
  jardin: { x: 50, z: 55, r: 15, name: 'El jardín secreto' },
  laguito: { x: 55, z: -20, r: 11, name: 'El laguito' },
  arbol: { x: 75, z: 15, r: 7, name: 'El árbol viejo' },
  pinar: { x: 50, z: -70, r: 4, name: 'El pinar del búho' },
  tronco: { x: -15, z: -70, r: 5, name: 'El tronco caído' },
  mirador: { x: 0, z: -100, r: 7, name: 'El mirador' },
  luciernagas: { x: -5, z: 95, r: 10, name: 'El campo de luciérnagas' },
};

// Dónde aparece cada mueble (BQ-61 *borrador*). Los de la casita se tienen desde el principio.
export const FIND_HOME: Record<string, PlaceId> = {
  sillon: 'casita',
  'alfombra-redonda': 'casita',
  florero: 'casita',
  puf: 'prado',
  planta: 'prado',
  'alfombra-corazon': 'prado',
  tocador: 'jardin',
  'mesa-te': 'jardin',
  'lampara-pie': 'hongos',
  'mesita-noche': 'hongos',
  'silla-mimbre': 'laguito',
  estante: 'arbol',
  comoda: 'arbol',
  gramofono: 'pinar',
  osito: 'luciernagas',
};
