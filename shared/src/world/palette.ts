// Colores base de la paleta «Crepúsculo» que el mundo necesita también en el servidor
// (la interfaz completa vive en client/src/ui/theme.ts y parte de estos mismos valores).
export const PALETTE_DUSK = {
  violet: '#45345c',
  rose: '#d9a9c8',
  candle: '#eab48f',
  // Los mismos tonos, llevados a la noche: la cúpula del cielo se oscurece para que los farolitos,
  // las velas y las guirnaldas —que no reciben luz de la escena, brillan con su propio color— resalten
  // por contraste en vez de perderse contra un cielo ya de por sí claro.
  // `dusk` es el mismo fondo más oscuro de toda la app (`PALETTE.dusk` en ui/theme.ts): el cielo, en su
  // punto más alto, se funde con la identidad visual del resto de la experiencia.
  dusk: '#241a30',
  roseDeep: '#5b4754',
};
