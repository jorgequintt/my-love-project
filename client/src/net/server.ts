import { SERVER_PORT } from '@shared/protocol.ts';

// En desarrollo, Vite sirve el cliente y el servidor corre aparte en su puerto.
// Compilado, el mismo servidor sirve el juego: se le habla en la misma dirección (sirve igual para un túnel o un hosting).
// En desarrollo el puerto del servidor se puede cambiar con VITE_SERVER_PORT (otra copia del proyecto al lado).
const devPort = Number(import.meta.env.VITE_SERVER_PORT) || SERVER_PORT;
const base = import.meta.env.DEV ? `${location.protocol}//${location.hostname}:${devPort}` : location.origin;

export const serverHttpUrl = (path: string) => `${base}${path}`;
export const serverWsUrl = () => base.replace(/^http/, 'ws');
