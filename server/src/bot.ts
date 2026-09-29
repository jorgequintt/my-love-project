// Compañero de prueba desde la terminal. Uso: npm run bot -- --role=ella --room=nosotros --url=ws://localhost:8787
import { MAIN_ROOM, SERVER_PORT, type Role } from '../../shared/src/protocol.ts';
import { startPartnerBot } from './partnerBot.ts';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith('--'))
    .map((arg) => arg.slice(2).split('=') as [string, string]),
);

try {
  startPartnerBot({
    role: (args.role ?? 'ella') as Role,
    room: args.room ?? MAIN_ROOM,
    url: args.url ?? `ws://localhost:${SERVER_PORT}`,
    log: console.log,
  });
} catch (error) {
  console.error(error instanceof Error ? error.message : error);
  process.exit(1);
}
