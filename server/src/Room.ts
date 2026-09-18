import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { WebSocket } from 'ws';
import { createDance, dancePhase, expirePulses, formationAt, partnerPoses, PLACEHOLDER_SONG, registerPress, type DanceState } from '../../shared/src/dance.ts';
import type { WorldDoc } from '../../shared/src/world/types.ts';
import { spawnOf, worldCollision, ZoneTracker } from '../../shared/src/world/world.ts';
import { getWorld } from './worldStore.ts';
import {
  CHAT_MAX_LENGTH,
  DANCE_LEAD_MS,
  DEFAULT_BODY_PARAMS,
  IDLE_INPUT,
  PRESS_ARRIVAL_GRACE_S,
  SNAPSHOT_EVERY_TICKS,
  TICK_RATE,
  ZONE_LEAD_MS,
  type BodySnapshot,
  type ChatMessage,
  type ClientMessage,
  type ClientReport,
  type DanceStartMessage,
  type ReportMessage,
  type RoomPhase,
  type Seat,
  type ServerMessage,
} from '../../shared/src/protocol.ts';
import { createCouple, stepCouple, type BodyInput, type BodyParams, type CoupleState, type World } from '../../shared/src/simulation.ts';
import { Link } from './link.ts';

export class Client {
  readonly socket: WebSocket;
  readonly link = new Link();
  room: Room | null = null;
  seat: Seat | null = null;

  constructor(socket: WebSocket) {
    this.socket = socket;
  }

  send(message: ServerMessage) {
    const data = JSON.stringify(message);
    this.link.deliver('out', () => {
      if (this.socket.readyState === this.socket.OPEN) this.socket.send(data);
    });
  }
}

type DanceSession = {
  state: DanceState;
  message: DanceStartMessage;
  announced: Set<number>;
};

// El chat sobrevive a reinicios del servidor: es lo que se dijeron mientras esperaban.
const DATA_DIR = new URL('../data/', import.meta.url);
const CHAT_HISTORY = 500;

type StoredReport = { report: ClientReport; receivedAt: number };

const finite = (value: unknown, fallback = 0) => (typeof value === 'number' && Number.isFinite(value) ? value : fallback);
const clampUnit = (value: unknown) => Math.min(Math.max(finite(value), -1), 1);

/**
 * Una sala es una pareja: dos puestos, la sala de espera (chat y estado de cada teléfono) y la experiencia,
 * con su simulación autoritativa. Él decide cuándo pasar de una a la otra.
 * Cada teléfono predice localmente para responder al instante; el servidor decide dónde están de verdad,
 * si están tomados de la mano y qué pasos del baile se ganaron.
 */
export class Room {
  readonly id: string;
  private readonly seats: [Client | null, Client | null] = [null, null];
  private readonly inputs: [BodyInput, BodyInput] = [IDLE_INPUT, IDLE_INPUT];
  private params: [BodyParams, BodyParams] = DEFAULT_BODY_PARAMS;
  private doc: WorldDoc = getWorld();
  private world: World = worldCollision(this.doc);
  private readonly zones = new ZoneTracker();
  private state: CoupleState;
  private phase: RoomPhase = 'lobby';
  private readonly chat: ChatMessage[];
  private readonly reports: [StoredReport | null, StoredReport | null] = [null, null];
  private dance: DanceSession | null = null;
  private tick = 0;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(id: string) {
    this.id = id;
    this.state = this.spawn();
    this.chat = this.loadChat();
    this.timer = setInterval(() => this.step(), 1000 / TICK_RATE);
  }

  get empty() {
    return this.seats.every((client) => client === null);
  }

  get connected(): [boolean, boolean] {
    return [this.seats[0] !== null, this.seats[1] !== null];
  }

  join(client: Client, seat: Seat, params?: [BodyParams, BodyParams]) {
    const previous = this.seats[seat];
    // Si alguien recarga la página, la conexión nueva ocupa el puesto de la vieja.
    if (previous && previous !== client) {
      previous.room = null;
      previous.socket.close(4000, 'reemplazado');
    }
    this.seats[seat] = client;
    client.room = this;
    client.seat = seat;
    if (params) this.params = params;

    client.send({
      type: 'welcome',
      seat,
      room: this.id,
      phase: this.phase,
      connected: this.connected,
      chat: this.chat,
      reports: ([0, 1] as const).flatMap((s) => this.reportMessage(s) ?? []),
      dance: this.dance?.message ?? null,
      successes: this.dance ? [...this.dance.state.successes] : [],
      worldRevision: this.doc.revision,
    });
    this.broadcastPresence();
  }

  leave(client: Client) {
    if (client.seat === null || this.seats[client.seat] !== client) return;
    this.seats[client.seat] = null;
    this.inputs[client.seat] = IDLE_INPUT;
    this.broadcastPresence();
  }

  handle(client: Client, message: ClientMessage) {
    if (client.seat === null) return;
    switch (message.type) {
      case 'input':
        this.inputs[client.seat] = {
          move: { x: clampUnit(message.input?.move?.x), z: clampUnit(message.input?.move?.z) },
          offerHand: message.input?.offerHand === true,
        };
        break;
      case 'chat': {
        const text = typeof message.text === 'string' ? message.text.trim().slice(0, CHAT_MAX_LENGTH) : '';
        if (!text) break;
        const entry: ChatMessage = { id: (this.chat.at(-1)?.id ?? 0) + 1, seat: client.seat, text, sentAt: Date.now() };
        this.chat.push(entry);
        if (this.chat.length > CHAT_HISTORY) this.chat.splice(0, this.chat.length - CHAT_HISTORY);
        this.saveChat();
        this.broadcast({ type: 'chat', message: entry });
        break;
      }
      case 'report': {
        if (typeof message.report !== 'object' || message.report === null) break;
        this.reports[client.seat] = { report: message.report, receivedAt: Date.now() };
        const other = this.seats[client.seat === 0 ? 1 : 0];
        const forward = this.reportMessage(client.seat);
        if (other && forward) other.send(forward);
        break;
      }
      case 'press':
        if (this.dance) {
          registerPress(this.dance.state, client.seat, finite(message.songTime, -1));
          this.announcePulses();
        }
        break;
    }
    // Lo que cambia el rumbo de la experiencia solo lo decide Él.
    if (client.seat !== 0) return;
    switch (message.type) {
      case 'launch':
        this.setPhase('experience');
        break;
      case 'endExperience':
        this.setPhase('lobby');
        break;
      case 'startDance':
        if (this.phase === 'experience') this.startDance();
        break;
      case 'stopDance':
        this.stopDance();
        break;
    }
  }

  // Jorge guardó cambios en el editor. En plena experiencia se aplican en el próximo lanzamiento,
  // para que el mundo no cambie bajo sus pies.
  setWorld(doc: WorldDoc) {
    this.pendingWorld = doc;
    if (this.phase === 'lobby') this.applyPendingWorld();
    this.broadcast({ type: 'worldChanged', revision: doc.revision });
  }

  private pendingWorld: WorldDoc | null = null;

  private applyPendingWorld() {
    if (!this.pendingWorld) return;
    this.doc = this.pendingWorld;
    this.world = worldCollision(this.doc);
    this.pendingWorld = null;
    this.state = this.spawn();
  }

  dispose() {
    clearInterval(this.timer);
  }

  private setPhase(phase: RoomPhase) {
    if (phase === this.phase) return;
    this.phase = phase;
    // Cada lanzamiento empieza desde el principio, con el mundo más reciente.
    this.applyPendingWorld();
    this.zones.reset();
    this.dance = null;
    this.state = this.spawn();
    this.inputs[0] = this.inputs[1] = IDLE_INPUT;
    this.broadcast({ type: 'phase', phase });
    console.log(`[sala ${this.id}] fase: ${phase}`);
  }

  private reportMessage(seat: Seat): ReportMessage | null {
    const stored = this.reports[seat];
    return stored && { type: 'report', seat, report: stored.report, ageMs: Date.now() - stored.receivedAt };
  }

  private chatFile() {
    return new URL(`chat-${encodeURIComponent(this.id)}.json`, DATA_DIR);
  }

  private loadChat(): ChatMessage[] {
    try {
      return existsSync(this.chatFile()) ? (JSON.parse(readFileSync(this.chatFile(), 'utf8')) as ChatMessage[]) : [];
    } catch (error) {
      console.error(`[sala ${this.id}] no se pudo leer el chat`, error);
      return [];
    }
  }

  private saveChat() {
    try {
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(this.chatFile(), JSON.stringify(this.chat));
    } catch (error) {
      console.error(`[sala ${this.id}] no se pudo guardar el chat`, error);
    }
  }

  private spawn() {
    const spawn = spawnOf(this.doc);
    return createCouple(spawn.leader, spawn.follower, spawn.yaw);
  }

  private step() {
    if (this.phase !== 'experience') return;
    if (this.dance) {
      expirePulses(this.dance.state, this.songTime(), PRESS_ARRIVAL_GRACE_S);
      this.announcePulses();
    } else {
      stepCouple(this.state, this.params, this.inputs, 1 / TICK_RATE, this.world);
      for (const zone of this.zones.update(this.doc.zones, this.state.bodies, this.state.holding)) {
        this.broadcast({ type: 'zone', zoneId: zone.id, startsAt: performance.now() + ZONE_LEAD_MS });
        console.log(`[sala ${this.id}] zona «${zone.name}»`);
      }
    }

    this.tick++;
    if (this.tick % SNAPSHOT_EVERY_TICKS === 0) {
      const bodies = this.state.bodies.map(
        (b): BodySnapshot => ({ x: b.pos.x, z: b.pos.z, vx: b.vel.x, vz: b.vel.z, yaw: b.yaw, offering: b.offering, handSide: b.handSide }),
      ) as [BodySnapshot, BodySnapshot];
      this.broadcast({ type: 'snapshot', serverTime: performance.now(), bodies, inputs: [...this.inputs], holding: this.state.holding });
    }
  }

  private songTime() {
    return this.dance ? (performance.now() - this.dance.message.startsAt) / 1000 : 0;
  }

  private startDance() {
    if (this.dance) return;
    const [a, b] = this.state.bodies;
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    const message: DanceStartMessage = {
      type: 'danceStart',
      startsAt: performance.now() + DANCE_LEAD_MS,
      start: {
        center: { x: (a.pos.x + b.pos.x) / 2, z: (a.pos.z + b.pos.z) / 2 },
        heading: Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : a.yaw,
      },
    };
    this.dance = { state: createDance(PLACEHOLDER_SONG), message, announced: new Set() };
    this.broadcast(message);
  }

  // Al terminar, la pareja queda donde el baile la dejó.
  private stopDance() {
    if (!this.dance) return;
    const phase = dancePhase(this.dance.state, this.songTime());
    const poses = partnerPoses(formationAt(this.dance.message.start, phase.progress));
    this.state.bodies.forEach((body, i) => {
      body.pos = { ...poses[i].pos };
      body.yaw = poses[i].yaw;
      body.vel = { x: 0, z: 0 };
      body.speed = 0;
    });
    this.state.holding = false;
    this.dance = null;
    this.broadcast({ type: 'danceStop' });
  }

  private announcePulses() {
    if (!this.dance) return;
    for (const [pulse, result] of this.dance.state.pulses) {
      if (!result.resolved || this.dance.announced.has(pulse)) continue;
      this.dance.announced.add(pulse);
      this.broadcast({ type: 'pulse', pulse, offsets: [...result.offsets], success: result.success });
    }
  }

  private broadcastPresence() {
    this.broadcast({ type: 'presence', connected: this.connected });
  }

  private broadcast(message: ServerMessage) {
    for (const client of this.seats) client?.send(message);
  }
}
