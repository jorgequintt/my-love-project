import { SERVER_PORT } from '../../shared/src/protocol.ts';
// Dónde se guardan el mundo, los chats y las estadísticas.
// `npm start` (lo que se publica) usa data-prod/; el servidor de desarrollo, data/. Así las pruebas no ensucian lo de verdad.
// MLP_DATA elige otra carpeta (junto a src/), por ejemplo la del servidor de prueba de una rama (JU-70).
export const PRODUCTION = process.env.MLP_ENV === 'prod';
const CUSTOM = process.env.MLP_DATA?.replace(/[^a-z0-9-]/gi, '');
export const DATA_DIR = new URL(CUSTOM ? `../${CUSTOM}/` : PRODUCTION ? '../data-prod/' : '../data/', import.meta.url);

// En qué puerto escucha el servidor (los hostings, o producción junto al de desarrollo, lo eligen con PORT). La Ella
// bot se conecta a este mismo: con el fijo, una bot lanzada en producción entraba al servidor de desarrollo.
export const PORT = Number(process.env.PORT) || SERVER_PORT;
