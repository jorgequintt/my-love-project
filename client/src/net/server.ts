import { SERVER_PORT } from '@shared/protocol.ts';

// Por ahora el servidor corre en la misma máquina que sirve el cliente, en su propio puerto.
export const serverHttpUrl = (path: string) => `${location.protocol}//${location.hostname}:${SERVER_PORT}${path}`;
export const serverWsUrl = () => `${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.hostname}:${SERVER_PORT}`;
