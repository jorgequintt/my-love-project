import { useSyncExternalStore } from 'react';
import type { Connection } from './Connection';

// Vuelve a renderizar cuando cambia lo que la interfaz muestra de la conexión (estado, fase, chat, reportes).
export function useConnection(connection: Connection) {
  useSyncExternalStore(connection.subscribe, connection.getVersion);
  return connection;
}
