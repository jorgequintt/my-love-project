import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { existsSync, readFileSync, writeFileSync } from 'node:fs';
import type { Role } from '../../shared/src/protocol.ts';

// Fuera del repositorio (.gitignore). Se crea y modifica con: npm run password -- <el|ella> <contraseña>
const SECRETS_PATH = new URL('../secrets.json', import.meta.url);
const ROLES: Role[] = ['el', 'ella'];

type Secrets = { secret: string; passwords: Partial<Record<Role, string>> };

function readSecrets(): Secrets | null {
  if (!existsSync(SECRETS_PATH)) return null;
  return JSON.parse(readFileSync(SECRETS_PATH, 'utf8')) as Secrets;
}

const hashWith = (password: string, salt: string) => scryptSync(password, Buffer.from(salt, 'base64url'), 32).toString('base64url');

const sameText = (a: string, b: string) => {
  const bufferA = Buffer.from(a);
  const bufferB = Buffer.from(b);
  return bufferA.length === bufferB.length && timingSafeEqual(bufferA, bufferB);
};

// El token depende del hash guardado: cambiar la contraseña cierra las sesiones abiertas con la anterior.
const sign = (secrets: Secrets, role: Role, stored: string) => createHmac('sha256', secrets.secret).update(`${role}:${stored}`).digest('base64url');

export function setPassword(role: Role, password: string) {
  const secrets = readSecrets() ?? { secret: randomBytes(32).toString('base64url'), passwords: {} };
  const salt = randomBytes(16).toString('base64url');
  secrets.passwords[role] = `${salt}:${hashWith(password, salt)}`;
  writeFileSync(SECRETS_PATH, `${JSON.stringify(secrets, null, 2)}\n`, { mode: 0o600 });
}

export function login(password: string): { role: Role; token: string } | null {
  const secrets = readSecrets();
  if (!secrets) return null;
  for (const role of ROLES) {
    const stored = secrets.passwords[role];
    if (!stored) continue;
    const [salt, hash] = stored.split(':');
    if (sameText(hashWith(password, salt), hash)) return { role, token: `${role}.${sign(secrets, role, stored)}` };
  }
  return null;
}

export function verifyToken(token: unknown): Role | null {
  const secrets = readSecrets();
  if (!secrets || typeof token !== 'string') return null;
  const [role, signature] = token.split('.') as [Role, string];
  const stored = ROLES.includes(role) ? secrets.passwords[role] : undefined;
  return stored && signature && sameText(signature, sign(secrets, role, stored)) ? role : null;
}

// Para el bot de pruebas, que corre en la misma máquina que el servidor.
export function tokenFor(role: Role) {
  const secrets = readSecrets();
  const stored = secrets?.passwords[role];
  return secrets && stored ? `${role}.${sign(secrets, role, stored)}` : null;
}

export const hasPasswords = () => ROLES.every((role) => readSecrets()?.passwords[role]);
