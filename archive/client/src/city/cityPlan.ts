import { DEFAULT_CITY_CONFIG, generateCity, type BlockCoord, type CityPlan } from 'citygrid';

const SEED = 'fable';
const COLUMNS = 17;
const ROWS = 57;
// La plaza es un claro circular en el centro del plano; la ciudad es el anillo que la rodea.
// A esta distancia las alturas reales de Manhattan todavía dejan ver el cielo sobre el skyline.
const PLAZA_RADIUS = 1000;
// Más allá de este radio la niebla ya oculta la ciudad: no se generan edificios.
const CITY_RADIUS = 2200;

export type PlacedCity = {
  plan: CityPlan;
  // Centro de la plaza en coordenadas de la ciudad; en la escena es el origen.
  origin: { x: number; z: number };
  plazaRadius: number;
};

export function createCityPlan(): PlacedCity {
  const { blockLength, blockDepth, avenueWidth, streetWidth } = DEFAULT_CITY_CONFIG;
  const spanX = blockLength + avenueWidth;
  const spanZ = blockDepth + streetWidth;
  const origin = {
    x: (COLUMNS * spanX - avenueWidth) / 2,
    z: (ROWS * spanZ - streetWidth) / 2,
  };

  const emptyBlocks: BlockCoord[] = [];
  for (let col = 0; col < COLUMNS; col++) {
    for (let row = 0; row < ROWS; row++) {
      const x0 = col * spanX;
      const z0 = row * spanZ;
      // Distancia del centro de la plaza al punto más cercano de la manzana, para que ninguna invada el claro.
      const nearestX = Math.min(Math.max(origin.x, x0), x0 + blockLength);
      const nearestZ = Math.min(Math.max(origin.z, z0), z0 + blockDepth);
      const nearest = Math.hypot(nearestX - origin.x, nearestZ - origin.z);
      const center = Math.hypot(x0 + blockLength / 2 - origin.x, z0 + blockDepth / 2 - origin.z);
      if (nearest < PLAZA_RADIUS || center > CITY_RADIUS) emptyBlocks.push({ col, row });
    }
  }

  // Los rascacielos quedan en la parte trasera del anillo, así el skyline se eleva hacia el horizonte.
  // El distrito principal queda justo enfrente de la vista inicial (-Z).
  const economicCenters = [
    { x: origin.x - 280, z: origin.z - 1780, strength: 1, radius: 500 },
    { x: origin.x + 1680, z: origin.z + 380, strength: 0.8, radius: 465 },
    { x: origin.x - 1380, z: origin.z + 1280, strength: 0.65, radius: 435 },
  ];

  const plan = generateCity({ seed: SEED, columns: COLUMNS, rows: ROWS, emptyBlocks, economicCenters });
  return { plan, origin, plazaRadius: PLAZA_RADIUS };
}
