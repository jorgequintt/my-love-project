import type { LoginResponse, Role } from '@shared/protocol.ts';
import { serverHttpUrl, serverReady } from '../net/server';

export type Session = { role: Role; token: string };

const STORAGE_KEY = 'session';

// Queda guardada en el teléfono: ella escribe su contraseña una sola vez.
export function loadSession(): Session | null {
  try {
    const stored = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? 'null') as Session | null;
    return stored && (stored.role === 'el' || stored.role === 'ella') && typeof stored.token === 'string' ? stored : null;
  } catch {
    return null;
  }
}

export function saveSession(session: Session | null) {
  try {
    if (session) localStorage.setItem(STORAGE_KEY, JSON.stringify(session));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Sin almacenamiento, la sesión dura mientras la página siga abierta.
  }
}

export async function login(password: string): Promise<Session> {
  let response: Response;
  await serverReady;
  try {
    response = await fetch(serverHttpUrl('/login'), {
      method: 'POST',
      headers: { 'content-type': 'application/json' },
      body: JSON.stringify({ password }),
    });
  } catch {
    throw new Error('No hay conexión. Inténtalo de nuevo en un momento.');
  }
  const body = (await response.json()) as LoginResponse;
  if ('error' in body) throw new Error(body.error);
  return body;
}
