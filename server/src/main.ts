import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { gzipSync } from 'node:zlib';
import { appendFileSync, existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { WebSocketServer } from 'ws';
import { MAIN_ROOM, ROLE_SEAT, type ClientMessage, type LoginResponse, type RoomSummary } from '../../shared/src/protocol.ts';
import { hasPasswords, login, verifyToken } from './auth.ts';
import { getWorld, MEDIA_MAX_BYTES, onWorldChange, readMedia, saveMedia, saveWorld } from './worldStore.ts';
import { Client, Room } from './Room.ts';
import { hasClientBuild, serveClient } from './static.ts';
import { DATA_DIR, PORT, PRODUCTION } from './dataDir.ts';

// Una sala vacía se conserva un rato: si los dos recargan a la vez, no pierden dónde estaban.
const EMPTY_ROOM_TTL_MS = 5 * 60 * 1000;

// Intentos fallidos de contraseña permitidos por dirección antes de hacerla esperar.
const LOGIN_MAX_FAILURES = 8;
const LOGIN_WINDOW_MS = 10 * 60 * 1000;
const ROOM_ID = /^[\w-]{1,40}$/;

const rooms = new Map<string, Room>();
const loginFailures = new Map<string, number[]>();

function roomFor(id: string) {
  let room = rooms.get(id);
  if (!room) {
    room = new Room(id);
    rooms.set(id, room);
    console.log(`[sala ${id}] creada`);
  }
  return room;
}

function handle(client: Client, message: ClientMessage) {
  switch (message.type) {
    case 'ping':
      client.send({ type: 'pong', id: message.id, sentAt: message.sentAt, serverTime: performance.now() });
      return;
    case 'netSim':
      client.link.configure(message.sim);
      console.log(`[sala ${client.room?.id ?? '-'}] red simulada del puesto ${client.seat}:`, message.sim);
      return;
    case 'hello': {
      const role = verifyToken(message.token);
      if (!role) {
        client.send({ type: 'authError' });
        client.socket.close(4001, 'sin autorización');
        return;
      }
      const roomId = typeof message.room === 'string' && ROOM_ID.test(message.room) ? message.room : MAIN_ROOM;
      const seat = ROLE_SEAT[role];
      const room = roomFor(roomId);
      if (client.room !== room || client.seat !== seat) client.room?.leave(client);
      room.join(client, seat, message.params);
      console.log(`[sala ${roomId}] entra ${role}`);
      return;
    }
    default:
      client.room?.handle(client, message);
  }
}

// El cliente se sirve desde otro puerto: otro origen.
const CORS = {
  'access-control-allow-origin': '*',
  'access-control-allow-headers': 'content-type, authorization, x-filename, x-base-revision, x-have-revision',
  'access-control-allow-methods': 'GET, POST, PUT',
};

// Respuestas grandes (el mundo) viajan comprimidas: pesan cuatro veces menos por la red de Cuba.
const json = (response: ServerResponse, body: unknown, status = 200, request?: IncomingMessage) => {
  const text = JSON.stringify(body);
  if (request && text.length > 2048 && String(request.headers['accept-encoding'] ?? '').includes('gzip')) {
    response.writeHead(status, { 'content-type': 'application/json', 'content-encoding': 'gzip', vary: 'accept-encoding', ...CORS });
    return response.end(gzipSync(text));
  }
  response.writeHead(status, { 'content-type': 'application/json', ...CORS });
  response.end(text);
};

async function readBytes(request: IncomingMessage, limit: number) {
  const chunks: Buffer[] = [];
  let size = 0;
  for await (const chunk of request as AsyncIterable<Buffer>) {
    size += chunk.length;
    if (size > limit) throw new Error('cuerpo demasiado grande');
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

const readBody = async (request: IncomingMessage, limit = 4096) => (await readBytes(request, limit)).toString('utf8');

// El token viaja en la cabecera, o en la URL cuando lo pide una etiqueta <img> o <audio>, que no pueden mandar cabeceras.
function roleOf(request: IncomingMessage, url: URL) {
  const header = request.headers.authorization;
  return verifyToken(header?.startsWith('Bearer ') ? header.slice(7) : url.searchParams.get('token'));
}

const WORLD_MAX_BYTES = 8 * 1024 * 1024;

async function handleWorldSave(request: IncomingMessage, response: ServerResponse) {
  let value: unknown;
  try {
    value = JSON.parse(await readBody(request, WORLD_MAX_BYTES));
  } catch {
    return json(response, { error: 'El documento no se pudo leer.' }, 400);
  }
  const base = request.headers['x-base-revision'];
  const result = saveWorld(value, typeof base === 'string' ? Number(base) : null);
  if (!result.ok) return json(response, { error: result.error }, result.status);
  console.log(`[mundo] guardado, versión ${result.doc.revision}`);
  return json(response, { revision: result.doc.revision, updatedAt: result.doc.updatedAt });
}

async function handleMediaUpload(request: IncomingMessage, response: ServerResponse) {
  let data: Buffer;
  try {
    data = await readBytes(request, MEDIA_MAX_BYTES);
  } catch {
    return json(response, { error: 'El archivo pesa demasiado (máximo 15 MB).' }, 413);
  }
  const name = decodeURIComponent(String(request.headers['x-filename'] ?? 'archivo'));
  const media = saveMedia(data, String(request.headers['content-type'] ?? ''), name);
  if (!media) return json(response, { error: 'Formato no admitido. Usa JPG, PNG, WebP, MP3, M4A, AAC o WAV.' }, 415);
  console.log(`[mundo] archivo subido: ${media.name} (${Math.round(media.bytes / 1024)} KB)`);
  return json(response, media);
}

const VOICE_ID = /^[a-z0-9]{8,48}$/;
const VOICE_MAX_BYTES = 3 * 1024 * 1024;
const VOICE_DIR = new URL('voz/', DATA_DIR);
const VOICE_TYPES: Record<string, string> = { 'audio/mp4': 'm4a', 'audio/aac': 'aac', 'audio/webm': 'webm', 'audio/ogg': 'ogg', 'audio/mpeg': 'mp3', 'audio/wav': 'wav' };

function readVoice(id: string) {
  for (const [type, ext] of Object.entries(VOICE_TYPES)) {
    const file = new URL(`${id}.${ext}`, VOICE_DIR);
    if (existsSync(file)) return { data: readFileSync(file), contentType: type };
  }
  return null;
}

async function handleVoiceUpload(id: string, request: IncomingMessage, response: ServerResponse) {
  const type = String(request.headers['content-type'] ?? '').split(';')[0].trim();
  const ext = VOICE_TYPES[type];
  if (!ext) return json(response, { error: 'Formato de audio no admitido.' }, 415);
  let data: Buffer;
  try {
    data = await readBytes(request, VOICE_MAX_BYTES);
  } catch {
    return json(response, { error: 'La nota de voz pesa demasiado (máximo 3 MB).' }, 413);
  }
  // Ya estaba (el teléfono la reenvía si no supo que llegó): no se toca.
  if (!readVoice(id)) {
    mkdirSync(VOICE_DIR, { recursive: true });
    writeFileSync(new URL(`${id}.${ext}`, VOICE_DIR), data);
    console.log(`[voz] nota subida: ${id} (${Math.round(data.length / 1024)} KB)`);
  }
  return json(response, { ok: true });
}

// Lo que cuenta cada teléfono (ver client/src/net/remoteLog.ts): a la consola y a telefono-log.txt.
const PHONE_LOG = new URL('telefono-log.txt', DATA_DIR);
async function handlePhoneLog(role: string, request: IncomingMessage, response: ServerResponse) {
  let entries: unknown;
  try {
    entries = JSON.parse(await readBody(request, 256 * 1024));
  } catch {
    return json(response, { error: 'No se pudo leer.' }, 400);
  }
  if (!Array.isArray(entries)) return json(response, { error: 'No se pudo leer.' }, 400);
  const lines: string[] = [];
  for (const entry of entries.slice(0, 300)) {
    if (typeof entry !== 'object' || entry === null) continue;
    const { at, event, detail } = entry as { at?: unknown; event?: unknown; detail?: unknown };
    const time = new Date(typeof at === 'number' ? at : Date.now()).toLocaleTimeString('es', { hour12: false });
    lines.push(`[teléfono ${role}] ${time} ${String(event).slice(0, 200)}${typeof detail === 'string' ? ` · ${detail.slice(0, 1500)}` : ''}`);
  }
  if (lines.length) {
    console.log(lines.join('\n'));
    try {
      appendFileSync(PHONE_LOG, `${lines.join('\n')}\n`);
    } catch {
      // Solo la consola.
    }
  }
  return json(response, { ok: true });
}

async function handleLogin(request: IncomingMessage, response: ServerResponse) {
  const address = request.socket.remoteAddress ?? '?';
  const now = Date.now();
  const failures = (loginFailures.get(address) ?? []).filter((at) => now - at < LOGIN_WINDOW_MS);
  if (failures.length >= LOGIN_MAX_FAILURES) {
    return json(response, { error: 'Demasiados intentos. Espera unos minutos.' } satisfies LoginResponse, 429);
  }
  let password = '';
  try {
    password = String(JSON.parse(await readBody(request)).password ?? '');
  } catch {
    return json(response, { error: 'Solicitud inválida.' } satisfies LoginResponse, 400);
  }
  const result = login(password);
  if (!result) {
    loginFailures.set(address, [...failures, now]);
    console.log(`[ingreso] contraseña incorrecta desde ${address}`);
    return json(response, { error: 'Esa contraseña no es.' } satisfies LoginResponse, 401);
  }
  loginFailures.delete(address);
  console.log(`[ingreso] ${result.role} desde ${address}`);
  return json(response, result satisfies LoginResponse);
}

const http = createServer((request, response) => {
  if (request.method === 'OPTIONS') return response.writeHead(204, CORS).end();
  const url = new URL(request.url ?? '/', 'http://localhost');
  // Notas de voz (SC-61): de los dos, guardadas por su nombre (lo inventa el teléfono que graba, así se puede grabar sin
  // conexión y subir después).
  if (url.pathname.startsWith('/voz/')) {
    const role = roleOf(request, url);
    if (!role) return json(response, { error: 'Sin autorización.' }, 401);
    const id = url.pathname.slice('/voz/'.length);
    if (!VOICE_ID.test(id)) return json(response, { error: 'Nombre inválido.' }, 400);
    if (request.method === 'GET') {
      const voice = readVoice(id);
      if (!voice) return response.writeHead(404, CORS).end();
      response.writeHead(200, { 'content-type': voice.contentType, 'cache-control': 'private, max-age=31536000, immutable', ...CORS });
      return response.end(voice.data);
    }
    if (request.method === 'PUT') return void handleVoiceUpload(id, request, response);
    return response.writeHead(404, CORS).end();
  }
  if (url.pathname === '/world' || url.pathname.startsWith('/media')) {
    const role = roleOf(request, url);
    if (!role) return json(response, { error: 'Sin autorización.' }, 401);
    if (url.pathname === '/world' && request.method === 'GET') {
      // El teléfono ya tiene esta versión guardada: no se le vuelve a mandar el mundo entero.
      const world = getWorld();
      if (request.headers['x-have-revision'] === String(world.revision)) return json(response, { unchanged: true, revision: world.revision }, 200, request);
      return json(response, world, 200, request);
    }
    if (url.pathname.startsWith('/media/') && request.method === 'GET') {
      const media = readMedia(url.pathname.slice('/media/'.length));
      if (!media) return response.writeHead(404, CORS).end();
      // El nombre es el hash del contenido: nunca cambia, se puede guardar para siempre.
      response.writeHead(200, { 'content-type': media.contentType, 'cache-control': 'private, max-age=31536000, immutable', ...CORS });
      return response.end(media.data);
    }
    // Modificar el mundo es solo de Él.
    if (role !== 'el') return json(response, { error: 'Solo Él puede editar el mundo.' }, 403);
    if (url.pathname === '/world' && request.method === 'PUT') return void handleWorldSave(request, response);
    if (url.pathname === '/media' && request.method === 'POST') return void handleMediaUpload(request, response);
    return response.writeHead(404, CORS).end();
  }
  if (request.url === '/login' && request.method === 'POST') return void handleLogin(request, response);
  if (request.url === '/health') return json(response, { ok: true, rooms: rooms.size });
  if (url.pathname === '/log' && request.method === 'POST') {
    const role = roleOf(request, url);
    if (!role) return json(response, { error: 'Sin autorización.' }, 401);
    return void handlePhoneLog(role, request, response);
  }
  if (request.url === '/rooms') {
    const list: RoomSummary[] = [...rooms.values()].map((room) => ({ id: room.id, connected: room.connected }));
    return json(response, list);
  }
  if (request.method === 'GET' && serveClient(request, response, url.pathname)) return;
  response.writeHead(404).end();
});

const sockets = new WebSocketServer({ server: http });

sockets.on('connection', (socket) => {
  const client = new Client(socket);

  socket.on('message', (data) => {
    let message: ClientMessage;
    try {
      message = JSON.parse(String(data));
    } catch {
      return;
    }
    client.link.deliver('in', () => handle(client, message));
  });

  socket.on('close', () => {
    const room = client.room;
    if (!room) return;
    room.leave(client);
    if (!room.empty) return;
    setTimeout(() => {
      if (room.empty && rooms.get(room.id) === room) {
        room.dispose();
        rooms.delete(room.id);
        console.log(`[sala ${room.id}] cerrada`);
      }
    }, EMPTY_ROOM_TTL_MS);
  });
});

// Cuando Jorge guarda en el editor, cada sala toma el mundo nuevo.
onWorldChange((doc) => {
  for (const room of rooms.values()) room.setWorld(doc);
});


http.listen(PORT, '0.0.0.0', () => {
  console.log(`Servidor ${PRODUCTION ? 'de producción (data-prod/)' : 'de desarrollo (data/)'} en http://localhost:${PORT}${hasClientBuild() ? ', también sirve el juego compilado' : ''}`);
  if (!hasPasswords()) console.warn('Faltan contraseñas. Defínelas con: npm run password -- <el|ella> <contraseña>');
});
