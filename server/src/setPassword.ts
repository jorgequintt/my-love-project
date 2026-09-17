// Uso: npm run password -- <el|ella> <contraseña>
import { setPassword } from './auth.ts';

const [role, ...words] = process.argv.slice(2);
const password = words.join(' ');
if ((role !== 'el' && role !== 'ella') || password.length === 0) {
  console.error('Uso: npm run password -- <el|ella> <contraseña>');
  process.exit(1);
}
setPassword(role, password);
console.log(`Contraseña de ${role} guardada en server/secrets.json. Las sesiones abiertas de ${role} deberán volver a ingresar.`);
