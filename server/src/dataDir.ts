// Dónde se guardan el mundo, los chats y las estadísticas.
// `npm start` (lo que se publica) usa data-prod/; el servidor de desarrollo, data/. Así las pruebas no ensucian lo de verdad.
export const PRODUCTION = process.env.MLP_ENV === 'prod';
export const DATA_DIR = new URL(PRODUCTION ? '../data-prod/' : '../data/', import.meta.url);
