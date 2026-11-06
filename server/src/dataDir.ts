import { SERVER_PORT } from '../../shared/src/protocol.ts';
// Dónde se guardan el mundo, los chats y las estadísticas.
// `npm start` (lo que se publica) usa data-prod/; el servidor de desarrollo, data/. Así las pruebas no ensucian lo de verdad.
export const PRODUCTION = process.env.MLP_ENV === 'prod';
export const DATA_DIR = new URL(PRODUCTION ? '../data-prod/' : '../data/', import.meta.url);

// En qué puerto escucha el servidor (los hostings, o producción junto al de desarrollo, lo eligen con PORT). La Ella
// bot se conecta a este mismo: con el fijo, una bot lanzada en producción entraba al servidor de desarrollo.
export const PORT = Number(process.env.PORT) || SERVER_PORT;
