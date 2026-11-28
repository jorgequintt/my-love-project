import { SEAT_ENTRY_SECONDS, SEAT_UPRIGHT, SEAT_SHOULDER, nearbySeating, seatedPair, seatingAnchor, seatingExit, togetherSeating, type Seating } from '../../shared/src/seating.ts';
import { changeJukebox, finishJukebox, JUKEBOX_IDLE, nearJukebox, type JukeboxState } from '../../shared/src/jukebox.ts';
import { AUTO_APPROACH_REACH, prepareApproach } from '../../shared/src/approach.ts';
import { BED_EXIT_SECONDS } from '../../shared/src/bedMotion.ts';
import { standingSpot } from '../../shared/src/benches.ts';
import { existsSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import type { WebSocket } from 'ws';
import { createDance, dancePhase, expirePulses, FABLE, FABLE_SECONDS, DEFAULT_STYLE, figureAt, HOLD_GAP, isDanceStyle, kissReadyTime, partnerPoses, PLACEHOLDER_SONG, type DanceStyle, registerPress, type DanceState } from '../../shared/src/dance.ts';
import { insideZone } from '../../shared/src/world/world.ts';
import { CATALOG } from '../../shared/src/world/catalog.ts';
import { alignWithColumns } from '../../shared/src/orbit.ts';
import type { WorldDoc } from '../../shared/src/world/types.ts';
import { spawnOf, worldCollision, ZoneTracker } from '../../shared/src/world/world.ts';
import { CLOSED_PORTAL, PORTAL, trackPortal, withGame, withReady, type PortalState } from '../../shared/src/portal.ts';
import {
  decide,
  EMPTY_STATS,
  minigameById,
  recordOutcome,
  type MinigameFinish,
  type MinigameStats,
} from '../../shared/src/minigames/catalog.ts';
import { getWorld } from './worldStore.ts';
import {
  CHAT_MAX_LENGTH,
  DANCE_LEAD_MS,
  DEFAULT_BODY_PARAMS,
  IDLE_INPUT,
  MINIGAME_GRACE_MS,
  MINIGAME_LEAD_MS,
  MINIGAME_STOP_GRACE_MS,
  NET_PRESETS,
  PRESS_ARRIVAL_GRACE_S,
  SNAPSHOT_EVERY_TICKS,
  TICK_RATE,
  ZONE_LEAD_MS,
  type BodySnapshot,
  type ChatMessage,
  type ClientMessage,
  type ClientReport,
  type DanceStartMessage,
  KISS_SECONDS,
  type MinigameEvent,
  type Proposal,
  type MinigameStartMessage,
  type ReportMessage,
  type RoomPhase,
  type Seat,
  type ServerMessage,
} from '../../shared/src/protocol.ts';
import { BED_AT, bedExit, FIRE_AT, FIRE_BENCH, jukeboxSpot, toWorld } from '../../shared/src/world/cottage.ts';
import { BED_POSES, LEAVE_HOLD_S, LEAVE_MOVE, TOGETHER_LEAD_MS, TOGETHER_REACH, TOGETHER_SECONDS, TUMBAR_LOCK_S, PICNIC_LIE, PICNIC_MEAL, PICNIC_SIT, canChainTogether, carryDrop, isProposedTogether, lapExit, tackleExit, isTogetherEnabled, togetherAnchor, type Together, type TogetherKind } from '../../shared/src/together.ts';
import { createCouple, stepCouple, type BodyInput, type BodyParams, type CoupleState, type World } from '../../shared/src/simulation.ts';
import { GOLDEN_BOOST, callCritters, carrying, critterSnapshot, grabOrRelease, spawnCritters, stepCritters, walkHomes, type Critter } from '../../shared/src/critters.ts';
import { createRandom } from '../../shared/src/random.ts';
import { Link } from './link.ts';
import { startPartnerBot } from './partnerBot.ts';
import { DATA_DIR, PORT } from './dataDir.ts';
import { isKeepChange, MAX_CHANGE_BYTES, type KeepChange } from '../../shared/src/keep.ts';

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

type MinigameSession = {
  message: MinigameStartMessage;
  finishes: [MinigameFinish | null, MinigameFinish | null];
  // Hora del servidor en que se deja de esperar tras el corte (juegos que terminan con el primero).
  stopDeadline: number | null;
  // El último progreso de cada uno, para devolvérselo si vuelve a entrar a mitad de partida.
  progress: [number[] | null, number[] | null];
  // Los eventos, en orden, por lo mismo.
  events: MinigameEvent[];
};

type DanceSession = {
  state: DanceState;
  message: DanceStartMessage;
  announced: Set<number>;
};

// El chat sobrevive a reinicios del servidor: es lo que se dijeron mientras esperaban.
const CHAT_HISTORY = 500;

type StoredReport = { report: ClientReport; receivedAt: number };

// Tope de eventos por partida (una cocina movida manda unos cientos).
const MINIGAME_EVENT_LIMIT = 4000;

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
  // Los animalitos del bosque (ver critters.ts): nacen con el mundo y los mueve la sala.
  private critters: Critter[] = [];
  private critterRandom = createRandom('bichos');
  // «Mano» apretada en el cuadro anterior (para ver cuándo se toca), y si ese toque ya se usó para agarrar o soltar
  // (entonces no cuenta para darse la mano hasta que se suelte el botón).
  private readonly handWas: [boolean, boolean] = [false, false];
  // El último contador de gestos de cada uno (impar: llamó).
  private readonly emoteWas: [number, number] = [0, 0];
  private readonly handUsed: [boolean, boolean] = [false, false];
  private readonly zones = new ZoneTracker();
  private portal: PortalState = CLOSED_PORTAL;
  private minigame: MinigameSession | null = null;
  private stats: MinigameStats;
  private state: CoupleState;
  // Sin sala de espera (SC-3): se entra directo al jardín.
  private phase: RoomPhase = 'experience';
  // La Ella bot que trajo Jorge, para poder sacarla al reiniciar.
  private bot: { stop: () => void } | null = null;
  private readonly chat: ChatMessage[];
  // Lo que queda (SC-40): la lista completa de cambios de los dos, en el orden en que llegaron (con su número).
  private readonly keep: KeepChange[];
  private readonly keepIds: Set<string>;
  private keepSaveTimer: ReturnType<typeof setTimeout> | null = null;
  private readonly reports: [StoredReport | null, StoredReport | null] = [null, null];
  private dance: DanceSession | null = null;
  private proposal: Proposal | null = null;
  private jukebox: JukeboxState = { ...JUKEBOX_IDLE };
  private danceTimer: ReturnType<typeof setTimeout> | null = null;
  // La variante del baile del claro. Se cambia desde el panel de desarrollo, para probarlas.
  private danceStyle: DanceStyle = DEFAULT_STYLE;
  // Ya bailaron en el claro (dura lo que dura la sala en el servidor).
  private night = false;
  private tick = 0;
  private readonly timer: ReturnType<typeof setInterval>;

  constructor(id: string) {
    this.id = id;
    this.critters = spawnCritters(this.world, id, walkHomes(this.doc));
    this.critterRandom = createRandom(`${id}-bichos`);
    this.state = this.spawn();
    this.chat = this.loadChat();
    this.keep = this.loadKeep();
    this.keepIds = new Set(this.keep.map((c) => c.id));
    this.stats = this.loadStats();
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
      proposal: this.proposal,
      together: this.state.together ?? null,
      jukebox: finishJukebox(this.jukebox, performance.now()),
      night: this.night,
      worldRevision: this.doc.revision,
      portal: this.portal,
      minigame: this.minigame?.message ?? null,
      minigameProgress: this.minigame?.progress ?? [null, null],
      minigameEvents: this.minigame?.events ?? [],
      stats: this.stats,
    });
    this.broadcastPresence();
  }

  leave(client: Client) {
    if (client.seat === null || this.seats[client.seat] !== client) return;
    this.seats[client.seat] = null;
    this.inputs[client.seat] = IDLE_INPUT;
    // Sin uno de los dos no hay abrazo.
    this.endTogether();
    this.broadcast({ type: 'typing', seat: client.seat, typing: false });
    this.broadcastPresence();
    // Sin nadie en el jardín, el próximo que entre lo encuentra con el mundo más reciente.
    if (!this.seats[0] && !this.seats[1] && this.pendingWorld) this.restart();
  }

  handle(client: Client, message: ClientMessage) {
    if (client.seat === null) return;
    switch (message.type) {
      case 'jukebox': {
        if (this.phase !== 'experience' || this.dance || this.minigame || !['play', 'pause', 'restart'].includes(message.command)) return;
        const house = this.doc.objects.cottage?.[0];
        if (!house || !nearJukebox(this.state.bodies[client.seat].pos, jukeboxSpot(house))) return;
        this.jukebox = changeJukebox(this.jukebox ?? JUKEBOX_IDLE, message.command, performance.now());
        if (this.jukebox.playing) this.jukebox.updatedAt += 200;
        this.broadcast({ type: 'jukebox', jukebox: this.jukebox });
        return;
      }
      case 'input':
        // Durante un minijuego los dos se quedan quietos junto al portal.
        if (this.minigame) break;
        {
          const seat = client.seat;
          let hand = message.input?.offerHand === true;
          // Tocar «Mano» con un animalito al alcance lo agarra (o suelta el que se carga): ese toque no es para darse la mano.
          if (hand && !this.handWas[seat] && !this.dance && grabOrRelease(this.critters, this.state.bodies, seat, performance.now() / 1000)) this.handUsed[seat] = true;
          this.handWas[seat] = hand;
          if (!hand) this.handUsed[seat] = false;
          // Cargando un animalito no se puede dar la mano.
          if (this.handUsed[seat] || carrying(this.critters, seat)) hand = false;
          // Un llamado nuevo (SV-25): los animalitos cercanos acuden.
          const emote = Number.isInteger(message.input?.emote) ? (message.input.emote as number) : 0;
          if (emote > this.emoteWas[seat] && emote % 2 === 1 && !this.dance) callCritters(this.critters, this.state.bodies, seat, performance.now() / 1000);
          this.emoteWas[seat] = emote;
          this.inputs[seat] = {
            move: { x: clampUnit(message.input?.move?.x), z: clampUnit(message.input?.move?.z) },
            offerHand: hand,
            seat: Number.isInteger(message.input?.seat) ? message.input.seat : null,
            cuddle: message.input?.cuddle === true,
            emote,
          };
        }
        break;
      case 'chat': {
        const text = typeof message.text === 'string' ? message.text.trim().slice(0, CHAT_MAX_LENGTH) : '';
        if (!text) break;
        // Escrito sin conexión (SC-13): conserva su hora (no del futuro, ni de hace más de 30 días) y va en su lugar.
        const now = Date.now();
        const written = typeof message.sentAt === 'number' && message.sentAt <= now && message.sentAt > now - 30 * 86400_000 ? message.sentAt : now;
        const entry: ChatMessage = { id: Math.max(0, ...this.chat.map((m) => m.id)) + 1, seat: client.seat, text, sentAt: written };
        this.chat.push(entry);
        this.chat.sort((a, b) => a.sentAt - b.sentAt);
        if (this.chat.length > CHAT_HISTORY) this.chat.splice(0, this.chat.length - CHAT_HISTORY);
        this.saveChat();
        this.broadcast({ type: 'chat', message: entry });
        break;
      }
      case 'typing':
        this.broadcast({ type: 'typing', seat: client.seat, typing: message.typing === true });
        break;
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
      case 'gameReady':
        if (!this.portal.open || this.minigame) break;
        this.portal = withReady(this.portal, client.seat, message.ready === true);
        this.broadcastPortal();
        if (this.portal.ready[0] && this.portal.ready[1]) this.startMinigame();
        break;
      case 'portalSelect':
        if (!this.portal.open || this.minigame || !minigameById(message.game)) break;
        this.portal = withGame(this.portal, message.game);
        this.broadcastPortal();
        break;
      case 'minigameProgress':
        if (!this.minigame || !Array.isArray(message.data)) break;
        this.minigame.progress[client.seat] = message.data.slice(0, 16).map((v) => finite(v));
        this.seats[client.seat === 0 ? 1 : 0]?.send({ type: 'minigameProgress', seat: client.seat, data: this.minigame.progress[client.seat]! });
        break;
      case 'minigameEvent': {
        if (!this.minigame || !Array.isArray(message.data) || this.minigame.events.length >= MINIGAME_EVENT_LIMIT) break;
        const event: MinigameEvent = { seat: client.seat, data: message.data.slice(0, 8).map((v) => finite(v)) };
        this.minigame.events.push(event);
        this.seats[client.seat === 0 ? 1 : 0]?.send({ type: 'minigameEvent', ...event });
        break;
      }
      case 'minigameFinish': {
        const finish = message.finish;
        if (!this.minigame || this.minigame.finishes[client.seat] || typeof finish !== 'object' || finish === null) break;
        this.minigame.finishes[client.seat] = { score: finite(finish.score), label: String(finish.label ?? '').slice(0, 40), completed: finish.completed === true };
        if (this.minigame.finishes[0] && this.minigame.finishes[1]) {
          this.endMinigame();
        } else if (minigameById(this.minigame.message.game)?.endsOnFirstFinish && this.minigame.stopDeadline === null) {
          this.minigame.stopDeadline = performance.now() + MINIGAME_STOP_GRACE_MS;
          this.broadcast({ type: 'minigameStop' });
        }
        break;
      }
    }
    // Bailar en el claro y el beso: los propone cualquiera de los dos, y el otro acepta.
    if (message.type === 'propose') return this.propose(client.seat, message.kind, message.bench);
    if (message.type === 'respond') return this.respond(client.seat, message.accept === true);
    if (message.type === 'together') {
      // Cargarla es de Él y tumbarlo es de Ella (JU-13, JU-16): sin pedir permiso.
      if ((message.kind === 'cargar' && client.seat === 0) || (message.kind === 'tumbar' && client.seat === 1)) this.startTogether(message.kind);
      return;
    }
    if (message.type === 'togetherEnd') return this.endTogetherBy(client.seat);
    if (message.type === 'marshmallow') {
      // Solo se lo cuenta al otro (cada teléfono tuesta el suyo).
      if (this.state.together?.kind !== 'fogata' || typeof message.doneness !== 'number' || !Number.isFinite(message.doneness)) return;
      const other = this.seats[client.seat === 0 ? 1 : 0];
      other?.send({ type: 'marshmallow', seat: client.seat, doneness: Math.max(0, Math.min(1.2, message.doneness)), ate: message.ate === true });
      return;
    }
    if (message.type === 'picnicBite') {
      // Igual: solo se lo cuenta al otro (cada uno come el suyo).
      if (this.state.together?.kind !== 'picnic' || typeof message.bites !== 'number' || !Number.isFinite(message.bites)) return;
      const other = this.seats[client.seat === 0 ? 1 : 0];
      other?.send({ type: 'picnicBite', seat: client.seat, bites: Math.max(0, Math.min(9, Math.round(message.bites))) });
      return;
    }
    if (message.type === 'seatedShoulder') {
      if (this.phase !== 'experience' || this.minigame || this.dance || this.proposal || this.state.together || !this.seats[0] || !this.seats[1] || !this.inputs || typeof message.leaning !== 'boolean' || !seatedPair(this.world?.seats ?? [], this.state.bodies)) return;
      for (const i of [0, 1] as const) this.inputs[i] = { ...this.inputs[i], cuddle: message.leaning };
      this.broadcast({ type: 'seatedShoulder', leaning: message.leaning });
      return;
    }
    if (message.type === 'togetherVariant') {
      const together = this.state.together;
      if (together?.approach && performance.now() < together.startedAt) return;
      if (together?.kind === 'cama' && together.gettingUpAt === undefined && Number.isInteger(message.variant) && message.variant >= 0 && message.variant < BED_POSES.length) {
        together.variant = message.variant;
        this.broadcast({ type: 'together', together });
      }
      if (together?.kind === 'sentados' && performance.now() >= together.startedAt + SEAT_ENTRY_SECONDS * 1000 && [SEAT_UPRIGHT, SEAT_SHOULDER].includes(message.variant) && message.variant !== together.variant) {
        together.variant = message.variant;
        this.broadcast({ type: 'together', together });
      }
      // De picnic: sentados, comiendo o acostados (shared/together.ts). Cualquiera de los dos.
      if (together?.kind === 'picnic' && [PICNIC_SIT, PICNIC_MEAL, PICNIC_LIE].includes(message.variant) && message.variant !== together.variant) {
        together.variant = message.variant;
        this.broadcast({ type: 'together', together });
      }
      return;
    }
    // Lo que cambia el rumbo de la experiencia solo lo decide Él.
    if (client.seat !== 0) return;
    switch (message.type) {
      case 'launch':
        // Traer una Ella bot (desde el panel de Jorge): da la mano, siempre está lista y juega. Si la de verdad se
        // conecta, ocupa su puesto y el bot se va solo.
        if (!this.seats[1]) {
          const net = message.botNet && message.botNet in NET_PRESETS ? message.botNet : 'local';
          this.bot = startPartnerBot({ role: 'ella', room: this.id, url: `ws://localhost:${PORT}`, net });
          console.log(`[sala ${this.id}] entra una Ella bot (red: ${net})`);
        }
        break;
      case 'endExperience':
        // Reiniciar (panel de Jorge): todo vuelve al principio, con el mundo más reciente, y la bot se va.
        this.bot?.stop();
        this.bot = null;
        this.restart();
        break;
      case 'startDance':
        if (this.phase === 'experience') this.startDance();
        break;
      case 'stopDance':
        this.stopDance();
        break;
      case 'keepSync':
      case 'keep': {
        const fresh = this.storeKeep(client.seat, message.changes, message.type === 'keepSync' && message.restore === true);
        if (message.type === 'keepSync') {
          // Lo que le falta a este teléfono (lo del otro y lo que el servidor ya tenía), incluido lo que acaba de mandar.
          const since = Number.isFinite(message.since) ? message.since : 0;
          client.send({ type: 'keepChanges', changes: this.keep.filter((c) => (c.seq ?? 0) > since), seq: this.keepSeq });
          const other = this.seats[client.seat === 0 ? 1 : 0];
          if (fresh.length > 0) other?.send({ type: 'keepChanges', changes: fresh, seq: this.keepSeq });
        } else if (fresh.length > 0) this.broadcast({ type: 'keepChanges', changes: fresh, seq: this.keepSeq });
        break;
      }
      case 'place': {
        // Volvió de jugar sin conexión: sigue donde quedó, si nada lo impide (no bailando ni de la mano ni sentado).
        const pos = message.pos;
        if (!pos || !Number.isFinite(pos.x) || !Number.isFinite(pos.z) || !Number.isFinite(message.yaw)) break;
        if (this.dance || this.minigame || this.state.holding) break;
        const body = this.state.bodies[client.seat];
        if (body.seat !== null) break;
        const limit = this.world.boundsRadius ?? Infinity;
        const r = Math.hypot(pos.x, pos.z);
        const scale = r > limit - 1 ? (limit - 1) / r : 1;
        body.pos = { x: pos.x * scale, z: pos.z * scale };
        body.yaw = message.yaw;
        body.vel = { x: 0, z: 0 };
        break;
      }
      case 'devToBench': {
        // Delante del primer banco (el del mirador), uno al lado del otro, para probar sentarse.
        const spots = this.world.seats ?? [];
        if (this.phase !== 'experience' || this.dance || this.minigame || spots.length < 2) break;
        const first = 0;
        this.state.bodies.forEach((body, i) => {
          const spot = standingSpot(spots[first + i]);
          body.pos = { x: spot.x, z: spot.z };
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
          body.yaw = spots[first + i].yaw + Math.PI;
        });
        console.log(`[sala ${this.id}] dev: los dos a un banco`);
        break;
      }
      case 'devToFire': {
        const house = this.doc.objects.cottage?.[0];
        if (this.phase !== 'experience' || this.dance || this.minigame || !house) break;
        this.state.together = null;
        this.state.bodies.forEach((body, i) => {
          body.pos = toWorld(house, FIRE_BENCH.x - 0.5 + i, FIRE_BENCH.z + 1.2);
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
        });
        break;
      }
      case 'devToCabin': {
        const house = this.doc.objects.cottage?.[0];
        if (this.phase !== 'experience' || this.dance || this.minigame || !house) break;
        this.state.together = null;
        this.state.bodies.forEach((body, i) => {
          body.pos = toWorld(house, BED_AT.x - 1.4 + i * 0.6, BED_AT.z + 1.9);
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
        });
        console.log(`[sala ${this.id}] dev: los dos a la cabaña`);
        break;
      }
      case 'devToGlade': {
        // Al centro del claro de la luna, para probar el baile.
        const glade = this.glade();
        if (this.phase !== 'experience' || this.dance || this.minigame || !glade) break;
        this.state.bodies.forEach((body, i) => {
          body.pos = { x: glade.x + (i === 0 ? -0.4 : 0.4), z: glade.z + 1 };
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
        });
        console.log(`[sala ${this.id}] dev: los dos al claro`);
        break;
      }
      case 'devGladeEnd': {
        const glade = this.glade();
        if (this.phase !== 'experience' || this.dance || this.minigame || !glade) break;
        this.state.bodies.forEach((body, i) => {
          body.pos = { x: glade.x + (i === 0 ? -0.4 : 0.4), z: glade.z + 1 };
          body.seat = null;
        });
        this.startDance(glade.id, { x: glade.x, z: glade.z }, 110);
        console.log(`[sala ${this.id}] dev: el final del baile del claro`);
        break;
      }
      case 'devDance': {
        const glade = this.glade();
        if (this.phase !== 'experience' || this.minigame || !glade || !isDanceStyle(message.style)) break;
        if (this.dance) this.stopDance();
        this.danceStyle = message.style;
        this.state.bodies.forEach((body, i) => {
          body.pos = { x: glade.x + (i === 0 ? -0.4 : 0.4), z: glade.z + 1 };
          body.seat = null;
        });
        this.startDance(glade.id, { x: glade.x, z: glade.z }, message.fromEnd ? 110 : 0);
        console.log(`[sala ${this.id}] dev: baile del claro, ${message.style}`);
        break;
      }
      case 'devToPortal':
        if (this.phase !== 'experience' || this.dance || this.minigame) break;
        this.state.bodies.forEach((body, i) => {
          body.pos = { x: PORTAL.x + (i === 0 ? -0.3 : 0.3), z: PORTAL.z + 1 };
          body.vel = { x: 0, z: 0 };
          body.speed = 0;
          body.seat = null;
        });
        console.log(`[sala ${this.id}] dev: los dos al portal`);
        break;
    }
  }

  // Jorge guardó cambios en el editor. En plena experiencia se aplican en el próximo lanzamiento,
  // para que el mundo no cambie bajo sus pies.
  setWorld(doc: WorldDoc) {
    this.pendingWorld = doc;
    if (!this.seats[0] && !this.seats[1]) this.restart();
    this.broadcast({ type: 'worldChanged', revision: doc.revision });
  }

  private pendingWorld: WorldDoc | null = null;

  private applyPendingWorld() {
    if (!this.pendingWorld) return;
    this.doc = this.pendingWorld;
    this.world = worldCollision(this.doc);
    this.critters = spawnCritters(this.world, this.id, walkHomes(this.doc));
    this.pendingWorld = null;
    this.state = this.spawn();
  }

  dispose() {
    clearInterval(this.timer);
    if (this.danceTimer) clearTimeout(this.danceTimer);
  }

  // Todo desde el principio, con el mundo más reciente (antes pasaba al volver de la sala de espera).
  private restart() {
    this.applyPendingWorld();
    this.zones.reset();
    this.portal = CLOSED_PORTAL;
    this.minigame = null;
    this.dance = null;
    // Cada vez empieza al atardecer.
    this.night = false;
    this.state = this.spawn();
    this.inputs[0] = this.inputs[1] = IDLE_INPUT;
    this.broadcast({ type: 'phase', phase: this.phase });
    console.log(`[sala ${this.id}] reinicio`);
  }

  private reportMessage(seat: Seat): ReportMessage | null {
    const stored = this.reports[seat];
    return stored && { type: 'report', seat, report: stored.report, ageMs: Date.now() - stored.receivedAt };
  }

  // Al bailar o jugar se sueltan los animalitos que se estén cargando: quedan donde estaban.
  private releaseCritters() {
    for (const critter of this.critters) {
      critter.heldBy = null;
      critter.mode = 'idle';
    }
  }

  /**
   * Suelta el animalito que alguno tenga en brazos (o solo el de `seat`) antes de cualquier otra cosa (Jorge, 27 nov: «a
   * veces ella toma un conejito por accidente y se queda en sus manos mientras hacemos de todo»). Solo los cargados: los
   * demás siguen en lo suyo.
   */
  private dropHeldCritters(seat?: Seat) {
    for (const critter of this.critters ?? []) {
      if (critter.heldBy === null || (seat !== undefined && critter.heldBy !== seat)) continue;
      critter.heldBy = null;
      critter.mode = 'idle';
    }
  }

  private startMinigame() {
    this.releaseCritters();
    this.minigame = {
      message: {
        type: 'minigameStart',
        game: this.portal.game,
        seed: Math.random().toString(36).slice(2, 10),
        startsAt: performance.now() + MINIGAME_LEAD_MS,
        plays: this.stats.games[this.portal.game]?.plays ?? 0,
      },
      finishes: [null, null],
      stopDeadline: null,
      progress: [null, null],
      events: [],
    };
    this.inputs[0] = this.inputs[1] = IDLE_INPUT;
    // Al volver, el panel vuelve a preguntar: la revancha también se confirma.
    this.portal = withReady(withReady(this.portal, 0, false), 1, false);
    this.broadcastPortal();
    this.broadcast(this.minigame.message);
    console.log(`[sala ${this.id}] minijuego «${this.minigame.message.game}»`);
  }

  // Con los dos resultados, o al vencer el plazo con lo que haya llegado.
  private endMinigame() {
    if (!this.minigame) return;
    const { game } = this.minigame.message;
    const outcome = decide(this.minigame.finishes, minigameById(game)?.coop === true);
    this.stats = recordOutcome(this.stats, game, outcome);
    if (outcome.complete) this.saveStats();
    this.minigame = null;
    this.broadcast({ type: 'minigameEnd', game, outcome, stats: this.stats });
    console.log(`[sala ${this.id}] fin de «${game}»: ${outcome.complete ? (outcome.winner === null ? 'empate' : `gana ${outcome.winner === 0 ? 'él' : 'ella'}`) : 'incompleto'}`);
  }

  private statsFile() {
    return new URL(`stats-${encodeURIComponent(this.id)}.json`, DATA_DIR);
  }

  private loadStats(): MinigameStats {
    try {
      return existsSync(this.statsFile()) ? (JSON.parse(readFileSync(this.statsFile(), 'utf8')) as MinigameStats) : EMPTY_STATS;
    } catch (error) {
      console.error(`[sala ${this.id}] no se pudieron leer las estadísticas`, error);
      return EMPTY_STATS;
    }
  }

  private saveStats() {
    try {
      mkdirSync(DATA_DIR, { recursive: true });
      writeFileSync(this.statsFile(), JSON.stringify(this.stats));
    } catch (error) {
      console.error(`[sala ${this.id}] no se pudieron guardar las estadísticas`, error);
    }
  }

  private get keepSeq() {
    return this.keep.at(-1)?.seq ?? 0;
  }

  // Guarda los cambios nuevos (los repetidos se ignoran: el teléfono los reenvía hasta saber que llegaron). Cada uno
  // tiene que ser de quien lo manda.
  private storeKeep(seat: Seat, changes: unknown, restore = false): KeepChange[] {
    if (!Array.isArray(changes)) return [];
    const fresh: KeepChange[] = [];
    for (const raw of changes.slice(0, restore ? 20_000 : 500)) {
      // Al devolver la lista perdida (restore) también vale lo del otro; si no, cada uno manda solo lo suyo.
      if (!isKeepChange(raw) || (raw.by !== seat && !restore) || this.keepIds.has(raw.id)) continue;
      if (JSON.stringify(raw).length > MAX_CHANGE_BYTES) continue;
      const stored = { ...raw, seq: this.keepSeq + 1 };
      this.keep.push(stored);
      this.keepIds.add(stored.id);
      fresh.push(stored);
    }
    if (fresh.length > 0) this.scheduleKeepSave();
    return fresh;
  }

  private keepFile() {
    return new URL(`keep-${encodeURIComponent(this.id)}.json`, DATA_DIR);
  }

  private loadKeep(): KeepChange[] {
    try {
      return existsSync(this.keepFile()) ? (JSON.parse(readFileSync(this.keepFile(), 'utf8')) as KeepChange[]) : [];
    } catch (error) {
      console.error(`[sala ${this.id}] no se pudo leer lo que queda`, error);
      return [];
    }
  }

  // Se guarda poco después del último cambio (si decoran rápido, una sola escritura).
  private scheduleKeepSave() {
    if (this.keepSaveTimer) return;
    this.keepSaveTimer = setTimeout(() => {
      this.keepSaveTimer = null;
      try {
        mkdirSync(DATA_DIR, { recursive: true });
        writeFileSync(this.keepFile(), JSON.stringify(this.keep));
      } catch (error) {
        console.error(`[sala ${this.id}] no se pudo guardar lo que queda`, error);
      }
    }, 500);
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

  private updateJukebox() {
    const previous = this.jukebox ?? JUKEBOX_IDLE;
    const next = finishJukebox(previous, performance.now());
    if (next === previous) return;
    this.jukebox = next;
    this.broadcast({ type: 'jukebox', jukebox: next });
  }

  private step() {
    if (this.phase !== 'experience') return;
    this.updateJukebox();
    if (this.minigame) {
      const game = minigameById(this.minigame.message.game);
      const deadline = this.minigame.stopDeadline ?? this.minigame.message.startsAt + (game?.limitSeconds ?? 0) * 1000 + MINIGAME_GRACE_MS;
      if (performance.now() > deadline) this.endMinigame();
    } else if (this.dance) {
      expirePulses(this.dance.state, this.songTime(), PRESS_ARRIVAL_GRACE_S);
      this.announcePulses();
      // Si nadie pide el beso, el claro vuelve a la normalidad un rato después de que termina la canción.
      if (this.dance.message.zoneId && this.dance.message.kissAt === undefined && this.songTime() > FABLE_SECONDS + 45) this.stopDance();
    } else {
      // Una invitación a bailar se retira sola si alguno sale del claro.
      if (this.proposal?.kind === 'dance' && !this.bothInGlade()) this.setProposal(null);
      this.updateTogether(1 / TICK_RATE);
      this.state.boost = [0, 1].map((seat) => (this.critters.some((c) => c.golden && c.heldBy === seat) ? GOLDEN_BOOST : 1)) as [number, number];
      stepCouple(this.state, this.params, this.inputs, 1 / TICK_RATE, this.world, performance.now());
      // Al sentarse, también se suelta el animalito.
      this.state.bodies.forEach((body, seat) => { if (body.seat !== null) this.dropHeldCritters(seat as Seat); });
      stepCritters(this.critters, this.state.bodies, 1 / TICK_RATE, this.world, performance.now() / 1000, this.critterRandom);
      for (const zone of this.zones.update(this.doc.zones, this.state.bodies, this.state.holding)) {
        this.broadcast({ type: 'zone', zoneId: zone.id, startsAt: performance.now() + ZONE_LEAD_MS });
        console.log(`[sala ${this.id}] zona «${zone.name}»`);
      }
      const portal = trackPortal(this.portal, this.state.bodies);
      if (portal !== this.portal) {
        this.portal = portal;
        this.broadcastPortal();
      }
    }

    this.tick++;
    if (this.tick % SNAPSHOT_EVERY_TICKS === 0) {
      const bodies = this.state.bodies.map(
        (b): BodySnapshot => ({
          x: b.pos.x,
          z: b.pos.z,
          vx: b.vel.x,
          vz: b.vel.z,
          yaw: b.yaw,
          offering: b.offering,
          handSide: b.handSide,
          seat: b.seat,
          cuddling: b.cuddling,
        }),
      ) as [BodySnapshot, BodySnapshot];
      this.broadcast({ type: 'snapshot', serverTime: performance.now(), bodies, inputs: [...this.inputs], holding: this.state.holding, critters: critterSnapshot(this.critters) });
    }
  }

  private songTime() {
    return this.dance ? (performance.now() - this.dance.message.startsAt) / 1000 : 0;
  }

  // La zona del baile del claro, si el mundo tiene una.
  private glade() {
    return this.doc.zones.find((zone) => zone.trigger === 'dance') ?? null;
  }

  private bothInGlade() {
    const glade = this.glade();
    return glade !== null && this.state.bodies.every((body) => insideZone(glade, body.pos.x, body.pos.z));
  }

  // Las interacciones de los dos (docs/juntos.md): cerca, de pie, sin baile ni juego, y sin otra en curso.
  private lapSeating(): Seating | null {
    return togetherSeating(this.state.together) ?? seatedPair(this.world?.seats ?? [], this.state.bodies);
  }

  private canTogether(kind: TogetherKind, bench?: number, from: Seat = 0) {
    if (!isTogetherEnabled(kind)) return false;
    if (this.phase !== 'experience' || this.minigame || this.dance) return false;
    if (this.state.together) {
      const current = this.state.together;
      if (['sentados', 'fogata', 'regazo'].includes(current.kind) && performance.now() < current.startedAt + SEAT_ENTRY_SECONDS * 1000) return false;
      return !(current.approach && performance.now() < current.startedAt) && canChainTogether(current, kind);
    }
    if (!this.seats[0] || !this.seats[1]) return false;
    const [el, ella] = this.state.bodies;
    if (kind === 'fogata') {
      const house = this.doc.objects.cottage?.[0];
      if (!house) return false;
      const fire = toWorld(house, FIRE_AT.x, FIRE_AT.z);
      return this.state.bodies.every((body) => Math.hypot(body.pos.x - fire.x, body.pos.z - fire.z) <= AUTO_APPROACH_REACH);
    }
    if (kind === 'regazo') return !!this.lapSeating();
    if (kind === 'sentados') return !!nearbySeating(this.world?.seats ?? [], this.state.bodies, from, bench);
    if (kind === 'cama') {
      // Los dos junto a la cama de la cabaña.
      const bed = this.doc.objects.bed?.[0];
      return !!bed && this.state.bodies.every((body) => Math.hypot(body.pos.x - bed.x, body.pos.z - bed.z) <= AUTO_APPROACH_REACH);
    }
    return Math.hypot(el.pos.x - ella.pos.x, el.pos.z - ella.pos.z) <= TOGETHER_REACH[kind];
  }

  private startTogether(kind: TogetherKind, benchId?: number, from: Seat = 0) {
    if (!this.canTogether(kind, benchId, from)) return;
    if (this.proposal) this.setProposal(null);
    // Lo que tengan en brazos, se suelta primero (cargarla incluida: ella no puede llevar un conejito).
    this.dropHeldCritters();
    const [el, ella] = this.state.bodies;
    const bed = this.doc.objects.bed?.[0];
    const house = this.doc.objects.cottage?.[0];
    const bench = house ? toWorld(house, FIRE_BENCH.x, FIRE_BENCH.z) : null;
    const current = this.state.together;
    const seating = kind === 'regazo' || current?.kind === 'regazo' && kind === 'sentados' ? this.lapSeating() : kind === 'sentados' ? nearbySeating(this.world?.seats ?? [], this.state.bodies, from, benchId) : null;
    // Coming off his lap restores their individual seats, so either can get up alone.
    if (current?.kind === 'regazo' && kind === 'sentados' && seating?.indices && seating.indices.every((index, i) => this.world?.seats?.[index]?.bench === seating.spots[i].bench)) {
      const indices = seating.indices;
      this.state.bodies.forEach((body, i) => {
        const spot = seating.spots[i];
        body.pos = { x: spot.x, z: spot.z }; body.yaw = spot.yaw;
        body.vel = { x: 0, z: 0 }; body.speed = 0; body.seat = indices[i]; body.cuddling = false;
        if (this.inputs) this.inputs[i] = { ...this.inputs[i], seat: indices[i], cuddle: false };
      });
      this.state.together = null;
      this.broadcast({ type: 'together', together: null, seated: indices });
      return;
    }
    const anchor =
      seating ? seatingAnchor(seating, kind === 'regazo') : current && canChainTogether(current, kind)
        ? { x: current.x, z: current.z, yaw: current.yaw }
        : kind === 'cama' && bed
        ? { x: bed.x, z: bed.z, yaw: bed.r }
        : kind === 'fogata' && house && bench
          ? { x: bench.x, z: bench.z, yaw: house.r + Math.PI }
          : togetherAnchor(kind, el, ella);
    const together: Together = { kind, ...anchor, startedAt: performance.now() + TOGETHER_LEAD_MS, variant: 0, ...(seating ? { seating } : {}) };
    if (!current && kind !== 'cargar' && kind !== 'tumbar' && kind !== 'regazo') {
      const world = this.world ?? { obstacles: [], boundsRadius: null };
      const approach = prepareApproach(together, this.state.bodies, world);
      if (!approach) { this.broadcast({ type: 'interactionUnavailable', reason: 'No hay espacio para acercarnos. Prueben desde otro lugar.' }); return; }
      together.approach = approach;
      together.startedAt += approach.duration * 1000;
    }
    this.state.together = together;
    if (this.inputs) for (const i of [0, 1] as const) this.inputs[i] = { ...this.inputs[i], seat: null, cuddle: false };
    this.leaveHeld = [0, 0];
    this.broadcast({ type: 'together', together });
    console.log(`[sala ${this.id}] juntos: ${kind}`);
  }

  private chainTogether(kind: TogetherKind) {
    const current = this.state.together;
    if (!current) return;
    const together: Together = { kind, x: current.x, z: current.z, yaw: current.yaw, startedAt: performance.now(), variant: 0 };
    this.state.together = together;
    this.leaveHeld = [0, 0];
    this.broadcast({ type: 'together', together });
  }

  private endTogether() {
    const together = this.state.together;
    if (!together) return;
    if (together.approach && performance.now() < together.startedAt) {
      this.state.together = null; this.broadcast({ type: 'together', together: null }); return;
    }
    if (together.kind === 'cama') {
      if (together.gettingUpAt !== undefined) return;
      together.gettingUpAt = performance.now() + TOGETHER_LEAD_MS;
      this.broadcast({ type: 'together', together });
      return;
    }
    this.finishTogether();
  }

  private finishTogether() {
    if (!this.state.together) return;
    if (this.state.together.kind === 'cama') {
      const bed = this.doc.objects.bed?.[0];
      if (bed) this.state.bodies.forEach((body, i) => {
        body.pos = bedExit(bed, i as 0 | 1);
        body.yaw = bed.r + (i === 0 ? -1 : 1) * Math.PI / 2;
        body.vel = { x: 0, z: 0 };
        body.speed = 0;
        body.seat = null;
      });
    }
    if (this.state.together.kind === 'tumbar') {
      const t = this.state.together;
      this.state.bodies.forEach((body, i) => {
        const exit = tackleExit(t, i as 0 | 1);
        body.pos = exit.pos;
        body.yaw = exit.yaw;
        body.vel = { x: 0, z: 0 };
        body.speed = 0;
      });
    }
    if (this.state.together.kind === 'regazo' || this.state.together.kind === 'sentados') {
      // Vuelven al espacio libre de su asiento, incluyendo las salidas laterales.
      const t = this.state.together;
      this.state.bodies.forEach((body, i) => {
        const exit = t.seating ? seatingExit(t.seating, i as 0 | 1) : lapExit(t, i as 0 | 1);
        body.pos = exit.pos;
        body.yaw = exit.yaw;
        body.vel = { x: 0, z: 0 };
        body.speed = 0;
        body.seat = null;
      });
    }
    if (this.state.together.kind === 'cargar') {
      const [el, ella] = this.state.bodies;
      const drop = carryDrop(el);
      ella.pos = drop.pos;
      ella.yaw = drop.yaw;
      ella.vel = { x: 0, z: 0 };
      ella.speed = 0;
    }
    this.state.together = null;
    this.broadcast({ type: 'together', together: null });
  }

  // Quién la puede terminar: cargándola, solo Él (ella no se suelta, JU-13); tumbado, Él después de los besos; el beso,
  // nadie (termina solo); lo demás, cualquiera.
  private endTogetherBy(seat: Seat) {
    const together = this.state.together;
    if (!together) return;
    const t = (performance.now() - together.startedAt) / 1000;
    if (together.approach && t < 0) return this.endTogether();
    if (together.kind === 'beso') return;
    if (together.kind === 'cargar' && seat !== 0) return;
    if (together.kind === 'tumbar' && (seat !== 0 || t < TUMBAR_LOCK_S)) return;
    this.endTogether();
  }

  // Cada cuadro: las que terminan solas, y levantarse moviendo el joystick un momento (JU-11, JU-12).
  private leaveHeld: [number, number] = [0, 0];
  private updateTogether(dt: number) {
    const together = this.state.together;
    if (!together) return;
    if (together.kind === 'cama' && together.gettingUpAt !== undefined) {
      if (performance.now() >= together.gettingUpAt + BED_EXIT_SECONDS * 1000) this.finishTogether();
      return;
    }
    const t = (performance.now() - together.startedAt) / 1000;
    if (t < 0) return;
    const limit = TOGETHER_SECONDS[together.kind];
    if (limit !== undefined && t > limit) {
      // Del beso quedan tomados de las dos manos, en el mismo lugar (Jorge, 27 nov).
      if (together.kind === 'beso') return this.chainTogether('manos');
      return this.endTogether();
    }
    if (together.kind === 'beso' || together.kind === 'cargar') return;
    ([0, 1] as const).forEach((seat) => {
      const move = this.inputs[seat].move;
      this.leaveHeld[seat] = Math.hypot(move.x, move.z) > LEAVE_MOVE ? this.leaveHeld[seat] + dt : 0;
    });
    for (const seat of [0, 1] as const) {
      if (this.leaveHeld[seat] < LEAVE_HOLD_S) continue;
      if (together.kind === 'tumbar' && (seat !== 0 || t < TUMBAR_LOCK_S)) continue;
      return this.endTogether();
    }
  }

  private setProposal(proposal: Proposal | null) {
    this.proposal = proposal;
    this.broadcast({ type: 'proposal', proposal });
  }

  private propose(from: Seat, kind: Proposal['kind'], bench?: number) {
    if (this.phase !== 'experience' || this.minigame) return;
    if (this.state.together && !(isProposedTogether(kind) && canChainTogether(this.state.together, kind))) return;
    if (isProposedTogether(kind) && !this.canTogether(kind, bench, from)) return;
    if (kind === 'dance' && (this.dance || !this.bothInGlade())) return;
    if (kind === 'kiss' && (!this.dance?.message.zoneId || this.dance.message.kissAt !== undefined || this.songTime() < kissReadyTime(FABLE))) return;
    // Si el otro ya había propuesto lo mismo, proponerlo también es aceptar.
    if (this.proposal?.kind === kind && this.proposal.from !== from && this.proposal.bench === bench) return this.respond(from, true);
    this.setProposal({ kind, from, ...(kind === 'sentados' ? { bench: nearbySeating(this.world?.seats ?? [], this.state.bodies, from, bench)?.spots[0].bench } : {}) });
  }

  private respond(seat: Seat, accept: boolean) {
    const proposal = this.proposal;
    if (!proposal) return;
    this.setProposal(null);
    // Quien propuso solo puede retirarla.
    if (!accept || seat === proposal.from) return;
    if (isProposedTogether(proposal.kind)) return this.startTogether(proposal.kind, proposal.bench, proposal.from);
    if (proposal.kind === 'dance') {
      const glade = this.glade();
      if (glade && this.bothInGlade()) this.startDance(glade.id, { x: glade.x, z: glade.z });
      return;
    }
    if (!this.dance) return;
    const kissAt = performance.now() + 700;
    this.dance.message.kissAt = kissAt;
    this.broadcast({ type: 'kiss', kissAt });
    // Después del beso, todo vuelve a la normalidad.
    this.danceTimer = setTimeout(() => this.stopDance(), kissAt - performance.now() + KISS_SECONDS * 1000 + 1200);
  }

  // `skipSeconds`: solo para probar, empieza la canción ya avanzada.
  private startDance(zoneId?: string, center?: { x: number; z: number }, skipSeconds = 0) {
    this.releaseCritters();
    if (this.dance) return;
    if (this.jukebox?.playing) { this.jukebox = changeJukebox(this.jukebox, 'pause', performance.now()); this.broadcast({ type: 'jukebox', jukebox: this.jukebox }); }
    const [a, b] = this.state.bodies;
    const dx = b.pos.x - a.pos.x;
    const dz = b.pos.z - a.pos.z;
    let start = {
      center: center ?? { x: (a.pos.x + b.pos.x) / 2, z: (a.pos.z + b.pos.z) / 2 },
      heading: Math.hypot(dx, dz) > 1e-3 ? Math.atan2(dx, dz) : a.yaw,
    };
    // Bajo una glorieta, el beso de perfil no puede quedar con una columna detrás de las caras.
    const ring = CATALOG.glorieta.ring;
    const glorieta = zoneId && ring ? (this.doc.objects.glorieta ?? []).find((item) => Math.hypot(item.x - start.center.x, item.z - start.center.z) < 1.5) : undefined;
    if (glorieta && ring) start = alignWithColumns(start, FABLE, this.danceStyle, ring.count, glorieta.r);
    const message: DanceStartMessage = {
      type: 'danceStart',
      startsAt: performance.now() + DANCE_LEAD_MS - skipSeconds * 1000,
      start,
      zoneId,
      style: zoneId ? this.danceStyle : undefined,
    };
    this.dance = { state: createDance(zoneId ? FABLE : PLACEHOLDER_SONG), message, announced: new Set() };
    this.broadcast(message);
    if (zoneId) console.log(`[sala ${this.id}] baile del claro`);
  }

  // Al terminar, la pareja queda donde el baile la dejó.
  private stopDance() {
    if (!this.dance) return;
    const phase = dancePhase(this.dance.state, this.songTime());
    const figure = figureAt(this.dance.message.style ?? DEFAULT_STYLE, this.dance.message.start, phase);
    // Del claro salen tomados de las manos, de frente y a la distancia justa para no empujarse.
    const poses = partnerPoses(figure.formation, this.dance.message.zoneId ? HOLD_GAP : figure.gap);
    this.state.bodies.forEach((body, i) => {
      body.pos = { ...poses[i].pos };
      body.yaw = poses[i].yaw;
      body.vel = { x: 0, z: 0 };
      body.speed = 0;
      // El baile los levantó del banco.
      body.seat = null;
    });
    this.state.holding = false;
    // Después del baile del claro, el jardín se queda de noche.
    if (this.dance.message.zoneId && !this.night) {
      this.night = true;
      this.broadcast({ type: 'night' });
    }
    this.dance = null;
    if (this.danceTimer) clearTimeout(this.danceTimer);
    this.danceTimer = null;
    if (this.proposal) this.setProposal(null);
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

  private broadcastPortal() {
    this.broadcast({ type: 'portalState', portal: this.portal });
  }

  private broadcast(message: ServerMessage) {
    for (const client of this.seats) client?.send(message);
  }
}
