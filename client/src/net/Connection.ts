import { JUKEBOX_IDLE, type JukeboxState } from '@shared/jukebox.ts';
import {
  type ChatMessage,
  type ClientMessage,
  type ClientReport,
  type DanceStartMessage,
  type MinigameEvent,
  type MinigameStartMessage,
  NET_PRESETS,
  type NetPreset,
  type Proposal,
  type PulseMessage,
  type RoomPhase,
  type Seat,
  type ServerMessage,
  type SnapshotMessage,
} from '@shared/protocol.ts';
import { EMPTY_STATS, type MinigameStats } from '@shared/minigames/catalog.ts';
import { CLOSED_PORTAL, type PortalState } from '@shared/portal.ts';
import type { BodyInput, BodyParams } from '@shared/simulation.ts';
import { remoteLog } from './remoteLog';
import type { Together } from '@shared/together.ts';
import { serverReady, serverWsUrl } from './server';

// 'unauthorized': el servidor rechazó la sesión (por ejemplo, cambió la contraseña).
// 'replaced': el mismo personaje entró desde otra pestaña o teléfono.
// En ninguno de los dos se reintenta solo: si no, dos pestañas se estarían quitando el puesto sin fin.
export type ConnectionStatus = 'connecting' | 'online' | 'offline' | 'unauthorized' | 'replaced';

// Código de cierre con el que el servidor avisa que otra conexión ocupó el puesto.
const REPLACED_CODE = 4000;

// receivedAt en el reloj de este teléfono.
export type PeerReport = { report: ClientReport; receivedAt: number };

const PING_INTERVAL_MS = 1000;
// El servidor contesta cada ping; si pasa esto sin oír nada, la conexión quedó colgada (en el iPhone pasa al volver de
// otra app o tras un corte de la red, sin que el socket se cierre) y se reconecta.
const STALE_MS = 8000;
const RECONNECT_DELAY_MS = 1500;
let serverSettled = false;
// Mientras se teclea, se repite el aviso de que se escribe; sin teclear un rato, se apaga.
const TYPING_REPEAT_MS = 3000;
const TYPING_IDLE_MS = 5000;
const INPUT_HEARTBEAT_MS = 150;
const CLOCK_SAMPLES = 10;

export type ConnectionOptions = {
  token: string;
  // El puesto de quien entra (por su rol), para poder jugar sin conexión antes de que llegue la bienvenida.
  seat?: Seat;
  // Sin sala, el servidor usa la de la experiencia real.
  room?: string;
  params: [BodyParams, BodyParams];
};

/**
 * Conexión con el servidor, viva desde la sala de espera hasta el final de la experiencia.
 * Lo que se lee cada cuadro (snapshot, reloj) queda en campos mutables para no provocar renders de React;
 * lo que muestra la interfaz (estado, fase, chat, reportes) avisa por `subscribe`, y los eventos por `onMessage`.
 */
export class Connection {
  readonly options: ConnectionOptions;
  status: ConnectionStatus = 'connecting';
  seat: Seat | null = null;
  connected: [boolean, boolean] = [false, false];
  room: string | null = null;
  // Hasta la primera bienvenida no se sabe en qué fase está la sala.
  welcomed = false;
  phase: RoomPhase = 'lobby';
  chat: ChatMessage[] = [];
  // Quién está escribiendo en el chat ahora (los tres puntitos).
  typing: [boolean, boolean] = [false, false];
  reports: [PeerReport | null, PeerReport | null] = [null, null];
  // Cambia con cada novedad para la interfaz; sirve de instantánea para useSyncExternalStore.
  version = 0;
  netPreset: NetPreset = 'local';
  rttMs = 0;
  snapshot: SnapshotMessage | null = null;
  snapshotReceivedAt = 0;
  dance: DanceStartMessage | null = null;
  // Una propuesta pendiente (bailar en el claro, o el beso) y de quién.
  proposal: Proposal | null = null;
  // La interacción de los dos en curso (besarse, abrazarse… ver shared/together.ts). startedAt en hora del servidor.
  together: Together | null = null;
  jukebox: JukeboxState = { ...JUKEBOX_IDLE };
  // Ya bailaron en el claro: el jardín queda de noche.
  night = false;
  readonly pulses: PulseMessage[] = [];
  portal: PortalState = CLOSED_PORTAL;
  // El minijuego en curso (null fuera de uno) y las estadísticas de la sala.
  minigame: MinigameStartMessage | null = null;
  minigameProgress: [number[] | null, number[] | null] = [null, null];
  minigameEvents: MinigameEvent[] = [];
  stats: MinigameStats = EMPTY_STATS;

  private socket: WebSocket | null = null;
  private readonly listeners = new Set<(message: ServerMessage) => void>();
  private readonly changeListeners = new Set<() => void>();
  private clockOffset = 0;
  private clockSamples: { rtt: number; offset: number }[] = [];
  private pingTimer: number | null = null;
  private reconnectTimer: number | null = null;
  private pingId = 0;
  private lastHeard = 0;
  private inputSeq = 0;
  private lastInputKey = '';
  private lastInputSentAt = 0;
  private closed = false;
  private typingSentAt = 0;
  private typingIdle: number | null = null;
  private readonly typingExpiry: [number | null, number | null] = [null, null];

  // Lo escrito sin conexión (SC-13): se guarda en el teléfono y se manda al volver.
  private pendingChat: { text: string; sentAt: number }[] = [];

  constructor(options: ConnectionOptions) {
    this.options = options;
    this.seat = options.seat ?? null;
    this.pendingChat = loadPending(this.pendingKey);
    this.chat = this.withPending([]);
  }

  // Sin conexión con el servidor: el teléfono juega solo (SC-10).
  get solo() {
    return this.status !== 'online';
  }

  private get pendingKey() {
    return `mlp.pendingChat.${this.options.room ?? 'main'}`;
  }

  private withPending(chat: ChatMessage[]) {
    if (this.seat === null || this.pendingChat.length === 0) return chat;
    const seat = this.seat;
    const pending = this.pendingChat.map((m, i) => ({ id: -1 - i, seat, text: m.text, sentAt: m.sentAt, pending: true }));
    return [...chat, ...pending].sort((a, b) => a.sentAt - b.sentAt);
  }

  connect() {
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    this.closed = false;
    this.setStatus('connecting');
    // La primera vez, después de saber dónde quedó hoy el servidor.
    if (!serverSettled) {
      void serverReady.then(() => {
        serverSettled = true;
        if (!this.closed) this.connect();
      });
      return;
    }
    const socket = new WebSocket(serverWsUrl());
    this.socket = socket;

    socket.addEventListener('open', () => {
      this.lastHeard = performance.now();
      this.send({ type: 'hello', token: this.options.token, room: this.options.room, params: this.options.params });
      if (this.netPreset !== 'local') this.send({ type: 'netSim', sim: NET_PRESETS[this.netPreset].sim });
      this.ping();
      this.pingTimer = window.setInterval(() => this.ping(), PING_INTERVAL_MS);
    });
    // Un socket reemplazado (reconexión, o el doble montaje de StrictMode) ya no habla por esta conexión.
    socket.addEventListener('message', (event) => {
      if (socket !== this.socket) return;
      this.lastHeard = performance.now();
      this.receive(JSON.parse(String(event.data)) as ServerMessage);
    });
    socket.addEventListener('close', (event) => {
      if (socket === this.socket) this.lost(event.code);
    });
  }

  // Se perdió el socket actual (se cerró, o quedó colgado): sin él, y a reconectar.
  private lost(code: number) {
    if (code === REPLACED_CODE) {
      this.closed = true;
      this.status = 'replaced';
    }
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.connected = [false, false];
    this.typing = [false, false];
    // Sin el servidor no hay abrazo: cada uno queda libre (sin conexión, juega solo).
    this.together = null;
    // Las fotos viejas del servidor ya no valen: sin conexión manda el teléfono.
    this.snapshot = null;
    if (this.status === 'unauthorized' || this.status === 'replaced') this.changed();
    else this.setStatus('offline');
    if (!this.closed) this.reconnectTimer = window.setTimeout(() => this.connect(), RECONNECT_DELAY_MS);
  }

  close() {
    this.closed = true;
    if (this.reconnectTimer !== null) window.clearTimeout(this.reconnectTimer);
    if (this.pingTimer !== null) window.clearInterval(this.pingTimer);
    this.pingTimer = null;
    this.socket?.close();
    this.socket = null;
  }

  onMessage(listener: (message: ServerMessage) => void) {
    this.listeners.add(listener);
    return () => {
      this.listeners.delete(listener);
    };
  }

  subscribe = (listener: () => void) => {
    this.changeListeners.add(listener);
    return () => {
      this.changeListeners.delete(listener);
    };
  };

  getVersion = () => this.version;

  get clockReady() {
    return this.clockSamples.length > 0;
  }

  // Hora del servidor estimada en este momento, en ms.
  serverNow() {
    return performance.now() + this.clockOffset;
  }

  get partner(): Seat | null {
    return this.seat === null ? null : this.seat === 0 ? 1 : 0;
  }

  send(message: ClientMessage) {
    if (this.socket?.readyState === WebSocket.OPEN) this.socket.send(JSON.stringify(message));
    else if (message.type === 'chat') {
      // Sin conexión: queda en el historial (marcado como pendiente) y se manda al volver.
      this.pendingChat.push({ text: message.text, sentAt: Date.now() });
      savePending(this.pendingKey, this.pendingChat);
      this.chat = this.withPending(this.chat.filter((m) => !m.pending));
      this.changed();
    }
    // Al otro, el mensaje mismo ya le quita los puntitos; el próximo que se escriba vuelve a avisar enseguida.
    if (message.type === 'chat') {
      if (this.typingIdle !== null) window.clearTimeout(this.typingIdle);
      this.typingIdle = null;
      this.typingSentAt = 0;
    }
  }

  // Se envía al cambiar y, si no cambia, como latido periódico para que el servidor no la dé por perdida.
  sendInput(input: BodyInput) {
    const key = `${input.move.x.toFixed(2)},${input.move.z.toFixed(2)},${input.offerHand},${input.emote ?? 0},${input.seat ?? ''},${input.cuddle === true}`;
    const now = performance.now();
    if (key === this.lastInputKey && now - this.lastInputSentAt < INPUT_HEARTBEAT_MS) return;
    this.lastInputKey = key;
    this.lastInputSentAt = now;
    this.send({ type: 'input', seq: this.inputSeq++, input });
  }

  // El servidor simula la red elegida para esta conexión; se vuelve a pedir en cada reconexión.
  setNetPreset(preset: NetPreset) {
    this.netPreset = preset;
    this.send({ type: 'netSim', sim: NET_PRESETS[preset].sim });
    this.changed();
  }

  // Lo escrito sin conexión sale apenas hay bienvenida; el servidor lo devuelve como mensaje normal (con su hora).
  private flushPending() {
    if (this.pendingChat.length === 0) return;
    const pending = this.pendingChat;
    this.pendingChat = [];
    savePending(this.pendingKey, []);
    this.chat = this.chat.filter((m) => !m.pending);
    for (const m of pending) this.send({ type: 'chat', text: m.text, sentAt: m.sentAt });
  }

  /**
   * Lo que hay escrito en el campo del chat, a cada tecla: avisa que se está escribiendo (repetido cada tanto mientras
   * se teclea) y deja de avisar al vaciar el campo, al mandar, o tras unos segundos sin teclear, como WhatsApp.
   */
  typed(draft: string) {
    if (this.typingIdle !== null) window.clearTimeout(this.typingIdle);
    this.typingIdle = null;
    if (!draft.trim()) return this.stopTyping();
    const now = performance.now();
    if (now - this.typingSentAt > TYPING_REPEAT_MS) {
      this.typingSentAt = now;
      this.send({ type: 'typing', typing: true });
    }
    this.typingIdle = window.setTimeout(() => this.stopTyping(), TYPING_IDLE_MS);
  }

  stopTyping() {
    if (this.typingIdle !== null) window.clearTimeout(this.typingIdle);
    this.typingIdle = null;
    if (this.typingSentAt === 0) return;
    this.typingSentAt = 0;
    this.send({ type: 'typing', typing: false });
  }

  // Si el aviso de que paró se pierde, los puntitos se van solos.
  private showTyping(seat: Seat, typing: boolean) {
    const expiry = this.typingExpiry[seat];
    if (expiry !== null) window.clearTimeout(expiry);
    this.typingExpiry[seat] = typing ? window.setTimeout(() => this.showTyping(seat, false), TYPING_REPEAT_MS * 2) : null;
    if (this.typing[seat] === typing) return;
    this.typing = seat === 0 ? [typing, this.typing[1]] : [this.typing[0], typing];
    this.changed();
  }

  private changed() {
    this.version++;
    for (const listener of this.changeListeners) listener();
  }

  private setStatus(status: ConnectionStatus) {
    if (status === this.status) return;
    remoteLog(`conexión: ${status}`);
    this.status = status;
    this.changed();
  }

  private storeReport(seat: Seat, report: ClientReport, ageMs: number) {
    this.reports = seat === 0 ? [{ report, receivedAt: Date.now() - ageMs }, this.reports[1]] : [this.reports[0], { report, receivedAt: Date.now() - ageMs }];
  }

  private ping() {
    const socket = this.socket;
    if (socket && performance.now() - this.lastHeard > STALE_MS) {
      // Colgado: se suelta (su cierre, si llega, ya no cuenta) y se conecta uno nuevo.
      this.socket = null;
      socket.close();
      remoteLog('conexión colgada', `${Math.round(performance.now() - this.lastHeard)} ms sin oír al servidor`);
      this.lost(1006);
      return;
    }
    this.send({ type: 'ping', id: this.pingId++, sentAt: performance.now() });
  }

  private receive(message: ServerMessage) {
    switch (message.type) {
      case 'authError':
        this.closed = true;
        this.setStatus('unauthorized');
        break;
      case 'welcome':
        remoteLog(`bienvenida (fase: ${message.phase})`);
        this.status = 'online';
        this.welcomed = true;
        this.seat = message.seat;
        this.room = message.room;
        this.phase = message.phase;
        this.connected = message.connected;
        this.chat = this.withPending(message.chat);
        this.reports = [null, null];
        for (const report of message.reports) this.storeReport(report.seat, report.report, report.ageMs);
        this.changed();
        this.dance = message.dance;
        this.proposal = message.proposal ?? null;
        this.together = message.together ?? null;
        this.jukebox = message.jukebox ?? { ...JUKEBOX_IDLE };
        this.night = message.night ?? false;
        // Al volver a mitad del baile, los pasos ya ganados llegan juntos en la bienvenida.
        this.pulses.length = 0;
        for (const pulse of message.successes) this.pulses.push({ type: 'pulse', pulse, offsets: [null, null], success: true });
        this.portal = message.portal;
        this.minigame = message.minigame;
        this.minigameProgress = message.minigameProgress;
        this.minigameEvents = message.minigameEvents ?? [];
        this.stats = message.stats;
        this.flushPending();
        break;
      case 'pong': {
        // Se toma la muestra con menor ida y vuelta de las recientes: es la que menos error de reloj tiene.
        const rtt = performance.now() - message.sentAt;
        this.clockSamples = [...this.clockSamples, { rtt, offset: message.serverTime - (message.sentAt + rtt / 2) }].slice(-CLOCK_SAMPLES);
        const best = this.clockSamples.reduce((a, b) => (b.rtt < a.rtt ? b : a));
        this.clockOffset = best.offset;
        this.rttMs = rtt;
        break;
      }
      case 'presence':
        this.connected = message.connected;
        this.changed();
        break;
      case 'phase':
        remoteLog(`fase: ${message.phase}`);
        this.phase = message.phase;
        // Cada vez empieza al atardecer (el servidor también lo olvida).
        this.night = false;
        this.changed();
        break;
      case 'chat':
        this.chat = [...this.chat, message.message].sort((a, b) => a.sentAt - b.sentAt);
        this.showTyping(message.message.seat, false);
        this.changed();
        break;
      case 'typing':
        this.showTyping(message.seat, message.typing);
        break;
      case 'report':
        this.storeReport(message.seat, message.report, message.ageMs);
        this.changed();
        break;
      case 'snapshot':
        this.snapshot = message;
        this.snapshotReceivedAt = performance.now();
        break;
      case 'danceStart':
        this.dance = message;
        this.pulses.length = 0;
        break;
      case 'danceStop':
        this.dance = null;
        this.proposal = null;
        break;
      case 'proposal':
        this.proposal = message.proposal;
        this.changed();
        break;
      case 'jukebox':
        this.jukebox = message.jukebox; this.changed(); break;
      case 'together':
        this.together = message.together;
        this.changed();
        break;
      case 'night':
        this.night = true;
        this.changed();
        break;
      case 'kiss':
        if (this.dance) this.dance = { ...this.dance, kissAt: message.kissAt };
        this.changed();
        break;
      case 'pulse':
        this.pulses.push(message);
        break;
      case 'portalState':
        this.portal = message.portal;
        break;
      case 'minigameStart':
        this.minigame = message;
        break;
      case 'minigameEnd':
        this.minigame = null;
        this.stats = message.stats;
        break;
    }
    for (const listener of this.listeners) listener(message);
  }
}

function loadPending(key: string): { text: string; sentAt: number }[] {
  try {
    const list = JSON.parse(localStorage.getItem(key) ?? '[]') as unknown;
    return Array.isArray(list) ? list.filter((m) => typeof m?.text === 'string' && typeof m?.sentAt === 'number') : [];
  } catch {
    return [];
  }
}

function savePending(key: string, list: { text: string; sentAt: number }[]) {
  try {
    if (list.length === 0) localStorage.removeItem(key);
    else localStorage.setItem(key, JSON.stringify(list));
  } catch {
    // Sin almacenamiento (ventana privada): se manda igual si vuelve la conexión antes de cerrar.
  }
}
