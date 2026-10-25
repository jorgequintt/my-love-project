import { SERVER_PORT } from '@shared/protocol.ts';

// En desarrollo, Vite sirve el cliente y el servidor corre aparte en su puerto.
// Compilado, el mismo servidor sirve el juego: se le habla en la misma dirección (sirve igual para un túnel o un hosting).
const base = import.meta.env.DEV ? `${location.protocol}//${location.hostname}:${SERVER_PORT}` : location.origin;

export const serverHttpUrl = (path: string) => `${base}${path}`;
export const serverWsUrl = () => base.replace(/^http/, 'ws');
