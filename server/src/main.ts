import { createServer, type IncomingMessage, type ServerResponse } from 'node:http';
import { WebSocketServer } from 'ws';
import { MAIN_ROOM, ROLE_SEAT, SERVER_PORT, type ClientMessage, type LoginResponse, type RoomSummary } from '../../shared/src/protocol.ts';
import { hasPasswords, login, verifyToken } from './auth.ts';
import { Client, Room } from './Room.ts';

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
const CORS = { 'access-control-allow-origin': '*', 'access-control-allow-headers': 'content-type', 'access-control-allow-methods': 'GET, POST' };

const json = (response: ServerResponse, body: unknown, status = 200) => {
  response.writeHead(status, { 'content-type': 'application/json', ...CORS });
  response.end(JSON.stringify(body));
};

async function readBody(request: IncomingMessage, limit = 4096) {
  let body = '';
  for await (const chunk of request) {
    body += chunk;
    if (body.length > limit) throw new Error('cuerpo demasiado grande');
  }
  return body;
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
  if (request.url === '/login' && request.method === 'POST') return void handleLogin(request, response);
  if (request.url === '/health') return json(response, { ok: true, rooms: rooms.size });
  if (request.url === '/rooms') {
    const list: RoomSummary[] = [...rooms.values()].map((room) => ({ id: room.id, connected: room.connected }));
    return json(response, list);
  }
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

http.listen(SERVER_PORT, '0.0.0.0', () => {
  console.log(`Servidor en ws://0.0.0.0:${SERVER_PORT}`);
  if (!hasPasswords()) console.warn('Faltan contraseñas. Defínelas con: npm run password -- <el|ella> <contraseña>');
});
