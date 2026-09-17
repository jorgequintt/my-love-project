// Compañero de prueba: entra a una sala, reporta un teléfono listo, ofrece la mano siempre y baila a tiempo.
// Uso: npm run bot -- --role=ella --room=nosotros --url=ws://localhost:8787
import { PLACEHOLDER_SONG, pulseDuration, pulseTime } from '../../shared/src/dance.ts';
import { MAIN_ROOM, REPORT_HEARTBEAT_MS, SERVER_PORT, type ClientReport, type DanceStartMessage, type Role, type ServerMessage } from '../../shared/src/protocol.ts';
import { tokenFor } from './auth.ts';

const args = Object.fromEntries(
  process.argv
    .slice(2)
    .filter((arg) => arg.startsWith('--'))
    .map((arg) => arg.slice(2).split('=') as [string, string]),
);
const role = (args.role ?? 'ella') as Role;
const room = args.room ?? MAIN_ROOM;
const url = args.url ?? `ws://localhost:${SERVER_PORT}`;

const token = tokenFor(role);
if (!token) {
  console.error(`No hay contraseña para ${role}. Defínela con: npm run password -- ${role} <contraseña>`);
  process.exit(1);
}

const report: ClientReport = {
  view: 'lobby',
  preload: { progress: 1, stage: 'listo', done: true, error: null },
  audio: 'running',
  ready: true,
  visible: true,
  orientation: 'portrait',
  rttMs: 0,
  fps: null,
  device: { userAgent: 'bot de pruebas', screen: '375×667', pixelRatio: 2, touch: true, cores: 2, memoryGb: null, webgl: 'webgl', gpu: 'bot', maxTextureSize: 4096, network: null },
};

const socket = new WebSocket(url);
const send = (message: object) => socket.readyState === WebSocket.OPEN && socket.send(JSON.stringify(message));

let clockOffset = 0;
let bestRtt = Infinity;
let dance: DanceStartMessage | null = null;
const pressed = new Set<number>();
let seq = 0;

socket.addEventListener('open', () => {
  console.log(`bot ${role} conectado a ${url}, sala ${room}`);
  send({ type: 'hello', token, room });
  setInterval(() => send({ type: 'report', report }), REPORT_HEARTBEAT_MS);
  setInterval(() => send({ type: 'ping', id: seq, sentAt: performance.now() }), 1000);
  setInterval(() => send({ type: 'input', seq: seq++, input: { move: { x: 0, z: 0 }, offerHand: true } }), 200);
});

socket.addEventListener('message', (event) => {
  const message = JSON.parse(String(event.data)) as ServerMessage;
  switch (message.type) {
    case 'welcome':
      console.log(`puesto ${message.seat}, fase ${message.phase}`);
      report.view = message.phase;
      send({ type: 'report', report });
      if (message.dance) dance = message.dance;
      break;
    case 'phase':
      console.log(`fase ${message.phase}`);
      report.view = message.phase;
      send({ type: 'report', report });
      break;
    case 'chat':
      console.log(`chat: ${message.message.text}`);
      break;
    case 'pong': {
      const rtt = performance.now() - message.sentAt;
      if (rtt < bestRtt) {
        bestRtt = rtt;
        clockOffset = message.serverTime - (message.sentAt + rtt / 2);
      }
      break;
    }
    case 'danceStart':
      dance = message;
      pressed.clear();
      console.log('empieza el baile');
      break;
    case 'danceStop':
      dance = null;
      console.log('termina el baile');
      break;
    case 'pulse':
      console.log(`compás ${message.pulse}: ${message.success ? 'paso juntos' : 'sin paso'}`, message.offsets);
      break;
  }
});

socket.addEventListener('close', () => {
  console.log('conexión cerrada');
  process.exit(0);
});

// Toca exactamente en el primer tiempo de cada compás, medido en tiempo de canción.
setInterval(() => {
  if (!dance) return;
  const songNow = (performance.now() + clockOffset - dance.startsAt) / 1000;
  const pulse = Math.floor((songNow - PLACEHOLDER_SONG.firstDownbeat) / pulseDuration(PLACEHOLDER_SONG));
  if (pulse < PLACEHOLDER_SONG.countInPulses || pressed.has(pulse)) return;
  pressed.add(pulse);
  send({ type: 'press', songTime: pulseTime(PLACEHOLDER_SONG, pulse) });
}, 20);
