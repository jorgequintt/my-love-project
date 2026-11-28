import type { JukeboxState, JukeboxCommand } from './jukebox.ts';
import { DANCE_KISS } from './danceEnding.ts';
import type { KeepChange } from './keep.ts';
import type { DanceStyle, Formation } from './dance.ts';
import type { MinigameFinish, MinigameId, MinigameOutcome, MinigameStats } from './minigames/catalog.ts';
import type { PortalState } from './portal.ts';
import type { BodyInput, BodyParams, Side } from './simulation.ts';
import type { CritterSnapshot } from './critters.ts';
import type { ProposedTogether, Together } from './together.ts';

// Puesto 0 = Él (guía), puesto 1 = Ella. Coincide con el índice de cada cuerpo en la simulación.
export type Seat = 0 | 1;
export type Role = 'el' | 'ella';
export const ROLE_SEAT: Record<Role, Seat> = { el: 0, ella: 1 };

export const SERVER_PORT = 8787;
// La sala de la experiencia real. Las demás salas son para pruebas.
export const MAIN_ROOM = 'nosotros';
// Nombres que se muestran en el chat y en los paneles.
export const DISPLAY_NAMES: Record<Role, string> = { el: 'Él', ella: 'Ella' };
export const CHAT_MAX_LENGTH = 1000;
// Cada cuánto cada teléfono reporta su estado aunque nada cambie; un reporte viejo significa que la app está congelada.
export const REPORT_HEARTBEAT_MS = 2000;
export const TICK_RATE = 30;
export const SNAPSHOT_EVERY_TICKS = 2;
// Antelación con la que el servidor agenda el inicio de la canción, para que ambos teléfonos la empiecen a la vez.
export const DANCE_LEAD_MS = 2000;
// Cuánto espera el servidor un toque atrasado antes de dar el compás por perdido. Cubre cortes de varios segundos.
export const PRESS_ARRIVAL_GRACE_S = 4;

// Medidas de los maniquíes; cada cliente envía las de sus modelos al conectarse.
export const DEFAULT_BODY_PARAMS: [BodyParams, BodyParams] = [
  { maxSpeed: 1.25, shoulderOffset: 0.205, reach: 0.67 },
  { maxSpeed: 1.25, shoulderOffset: 0.163, reach: 0.614 },
];

// Condiciones de red simuladas por el servidor para una conexión, en ambos sentidos.
export type NetSim = {
  latencyMs: number;
  jitterMs: number;
  // Cada cuánto, en promedio, la conexión se congela por completo (0 = nunca), y por cuánto tiempo.
  stallEverySeconds: number;
  stallMs: number;
};

export const NET_PRESETS = {
  local: { label: 'Local', sim: { latencyMs: 0, jitterMs: 0, stallEverySeconds: 0, stallMs: 0 } },
  buena: { label: 'Buena', sim: { latencyMs: 60, jitterMs: 20, stallEverySeconds: 0, stallMs: 0 } },
  cuba: { label: 'Cuba', sim: { latencyMs: 550, jitterMs: 250, stallEverySeconds: 25, stallMs: 2500 } },
  mala: { label: 'Muy mala', sim: { latencyMs: 1100, jitterMs: 500, stallEverySeconds: 12, stallMs: 4000 } },
} satisfies Record<string, { label: string; sim: NetSim }>;
export type NetPreset = keyof typeof NET_PRESETS;

export type BodySnapshot = {
  x: number;
  z: number;
  vx: number;
  vz: number;
  yaw: number;
  offering: boolean;
  handSide: Side;
  seat: number | null;
  cuddling: boolean;
};

// En qué parte de la aplicación está cada uno. La sala entera pasa a 'experience' cuando Él la lanza.
export type RoomPhase = 'lobby' | 'experience';

// pending: escrito sin conexión, todavía no llegó al servidor (solo en el teléfono que lo escribió).
export type ChatMessage = { id: number; seat: Seat; text: string; sentAt: number; pending?: boolean };

export type DeviceInfo = {
  userAgent: string;
  screen: string;
  pixelRatio: number;
  touch: boolean;
  cores: number | null;
  memoryGb: number | null;
  webgl: 'webgl2' | 'webgl' | null;
  gpu: string | null;
  maxTextureSize: number | null;
  // Solo algunos navegadores lo exponen (Safari no).
  network: string | null;
};

// Estado que cada teléfono reporta de sí mismo, para que Él pueda ver cómo está el otro lado.
export type ClientReport = {
  view: 'lobby' | 'experience';
  preload: { progress: number; stage: string; done: boolean; error: string | null };
  // 'interrupted' es propio de Safari: una llamada o el cambio de app pausaron el audio.
  audio: 'locked' | 'suspended' | 'running' | 'closed' | 'interrupted';
  ready: boolean;
  visible: boolean;
  orientation: 'portrait' | 'landscape';
  rttMs: number;
  fps: number | null;
  device: DeviceInfo;
};

export type ClientMessage =
  | { type: 'hello'; token: string; room?: string; params?: [BodyParams, BodyParams] }
  // sentAt: cuándo se escribió (si se escribió sin conexión, SC-13). Sin él, ahora.
  | { type: 'chat'; text: string; sentAt?: number }
  // Volviendo de jugar sin conexión: dónde quedó (SC-11), para seguir ahí y no saltar al inicio.
  | { type: 'place'; pos: { x: number; z: number }; yaw: number }
  // Lo que queda (SC-40): al conectarse, lo que este teléfono hizo sin mandar, y desde qué número de la lista del
  // servidor le falta lo del otro; después, cada cambio nuevo apenas se hace.
  // restore: el servidor perdió su lista y el teléfono le devuelve todo (también lo del otro).
  | { type: 'keepSync'; since: number; changes: KeepChange[]; restore?: boolean }
  | { type: 'keep'; changes: KeepChange[] }
  // Está escribiendo en el chat (los tres puntitos del otro): se repite mientras teclea y se apaga al parar.
  | { type: 'typing'; typing: boolean }
  | { type: 'report'; report: ClientReport }
  // Solo Él: lanza la experiencia para ambos, o los regresa a la sala de espera.
  // Sin ella conectada entra una Ella bot, con esta red simulada.
  | { type: 'launch'; botNet?: NetPreset }
  | { type: 'endExperience' }
  // Solo Él, para probar: pone a los dos junto al portal de los minijuegos.
  | { type: 'devToPortal' }
  | { type: 'devToBench' }
  | { type: 'devToGlade' }
  // Solo para probar: los dos adentro de la cabaña, junto a la cama.
  | { type: 'devToCabin' }
  | { type: 'devToFire' }
  // Solo para probar: el baile del claro desde cerca del final (los pasos, el beso y la vuelta).
  | { type: 'devGladeEnd' }
  // Solo para probar las variantes: el baile del claro con esa variante (desde el principio, o desde cerca del final).
  | { type: 'devDance'; style: DanceStyle; fromEnd?: boolean }
  | { type: 'input'; seq: number; input: BodyInput }
  | { type: 'ping'; id: number; sentAt: number }
  | { type: 'jukebox'; command: JukeboxCommand }
  | { type: 'startDance' }
  | { type: 'stopDance' }
  | { type: 'propose'; kind: ProposalKind; bench?: number }
  // Responde a la propuesta del otro; quien propuso también puede retirarla (accept: false).
  | { type: 'respond'; accept: boolean }
  // Las interacciones que salen directo: cargarla (solo Él) y tumbarlo (solo Ella).
  | { type: 'together'; kind: 'cargar' | 'tumbar' }
  // Terminar la interacción en curso (Él la baja, o cualquiera se levanta), o cambiar de posición (la cama).
  | { type: 'togetherEnd' }
  | { type: 'togetherVariant'; variant: number }
  | { type: 'seatedShoulder'; leaning: boolean }
  // En la fogata (JU-62): cuán tostado está el malvavisco de este teléfono (0–1, más es quemado) y si se lo comió.
  | { type: 'marshmallow'; doneness: number; ate?: boolean }
  // De picnic, un mordisco al sándwich (cuántos lleva el de ahora; al terminarlo vuelve a 0 con otro).
  | { type: 'picnicBite'; bites: number }
  // Segundo de la canción, medido con el reloj de audio del propio teléfono.
  | { type: 'press'; songTime: number }
  | { type: 'netSim'; sim: NetSim }
  // Solo tienen efecto con el portal abierto.
  | { type: 'gameReady'; ready: boolean }
  | { type: 'portalSelect'; game: MinigameId }
  // Durante un minijuego: el progreso propio (para dibujar al otro) y el resultado final.
  | { type: 'minigameProgress'; data: number[] }
  | { type: 'minigameEvent'; data: number[] }
  | { type: 'minigameFinish'; finish: MinigameFinish };

export type SnapshotMessage = {
  type: 'snapshot';
  serverTime: number;
  bodies: [BodySnapshot, BodySnapshot];
  inputs: [BodyInput, BodyInput];
  holding: boolean;
  // Los animalitos del bosque (ver critters.ts).
  critters?: CritterSnapshot[];
};

export type DanceStartMessage = {
  type: 'danceStart';
  // Hora del servidor (ms) en que la canción está en su segundo 0.
  startsAt: number;
  start: Formation;
  // El baile del claro: la canción de verdad, pasos solos y la línea de tiempo de esa zona (textos, luz, luciérnagas).
  zoneId?: string;
  // Hora del servidor (ms) en que empieza el beso, si ya lo aceptaron.
  kissAt?: number;
  // Cuál de las variantes del baile (vals si no viene).
  style?: DanceStyle;
};

// Uno propone (bailar en el claro, o besarse al final de la canción) y el otro acepta o no.
// 'kiss': el del final del baile del claro. Las demás, las interacciones que el otro acepta (together.ts).
export type ProposalKind = 'dance' | 'kiss' | ProposedTogether;
export type Proposal = { kind: ProposalKind; from: Seat; bench?: number };
// Cuánto dura el beso, y cuánto antes de que todo vuelva a la normalidad.
export const KISS_SECONDS = DANCE_KISS.hold;

export type PulseMessage = {
  type: 'pulse';
  pulse: number;
  offsets: [number | null, number | null];
  success: boolean;
};

// ageMs: antigüedad del reporte al salir del servidor, para no depender de que los relojes coincidan.
export type ReportMessage = { type: 'report'; seat: Seat; report: ClientReport; ageMs: number };

export type WelcomeMessage = {
  type: 'welcome';
  seat: Seat;
  room: string;
  phase: RoomPhase;
  connected: [boolean, boolean];
  chat: ChatMessage[];
  reports: ReportMessage[];
  dance: DanceStartMessage | null;
  successes: number[];
  proposal: Proposal | null;
  // La interacción en curso (besarse, abrazarse…), si hay una.
  together?: Together | null;
  jukebox?: JukeboxState;
  // Ya bailaron en el claro: desde entonces el jardín queda de noche (para los dos, aunque alguno recargue).
  night?: boolean;
  // Versión del mundo en el servidor: si no coincide con la descargada, hay que volver a descargarlo.
  worldRevision: number;
  portal: PortalState;
  minigame: MinigameStartMessage | null;
  // Lo último que mandó cada uno en la partida en curso: al volver a mitad (p. ej. recargando), se sigue de ahí.
  minigameProgress: [number[] | null, number[] | null];
  // Los eventos de la partida en curso (para los juegos que los usan), en orden: al volver, se repasan.
  minigameEvents: MinigameEvent[];
  stats: MinigameStats;
};

// Un evento de un minijuego (poner algo en el mostrador, servir un plato…): confiable y en orden, a diferencia
// del progreso, que se pisa con la muestra siguiente.
export type MinigameEvent = { seat: Seat; data: number[] };

// Una zona se activó. startsAt: hora del servidor (ms) en que empieza el evento, igual para los dos.
export type ZoneMessage = { type: 'zone'; zoneId: string; startsAt: number };

export type PortalMessage = { type: 'portalState'; portal: PortalState };

// startsAt: hora del servidor (ms) del «¡ya!». Lo compartido del juego sale de la semilla. plays: cuántas veces
// jugaron ya este juego (p. ej. para turnarse los papeles).
export type MinigameStartMessage = { type: 'minigameStart'; game: MinigameId; seed: string; startsAt: number; plays?: number };
export type MinigameEndMessage = { type: 'minigameEnd'; game: MinigameId; outcome: MinigameOutcome; stats: MinigameStats };

export type ServerMessage =
  | WelcomeMessage
  | { type: 'authError' }
  | { type: 'pong'; id: number; sentAt: number; serverTime: number }
  | { type: 'presence'; connected: [boolean, boolean] }
  | SnapshotMessage
  | { type: 'phase'; phase: RoomPhase }
  | { type: 'worldChanged'; revision: number }
  | ZoneMessage
  | PortalMessage
  | MinigameStartMessage
  | { type: 'minigameProgress'; seat: Seat; data: number[] }
  | ({ type: 'minigameEvent' } & MinigameEvent)
  // Alguien terminó en un juego que se corta con el primero: cada uno manda lo que alcanzó.
  | { type: 'minigameStop' }
  | MinigameEndMessage
  | { type: 'chat'; message: ChatMessage }
  // Cambios de lo que queda, con su número en la lista del servidor; `seq` es el último número que hay.
  | { type: 'keepChanges'; changes: KeepChange[]; seq: number }
  | { type: 'typing'; seat: Seat; typing: boolean }
  | ReportMessage
  | DanceStartMessage
  | { type: 'jukebox'; jukebox: JukeboxState }
  | { type: 'danceStop' }
  | { type: 'proposal'; proposal: Proposal | null }
  | { type: 'together'; together: Together | null; seated?: [number, number] }
  | { type: 'seatedShoulder'; leaning: boolean }
  | { type: 'interactionUnavailable'; reason: string }
  | { type: 'marshmallow'; seat: Seat; doneness: number; ate?: boolean }
  | { type: 'picnicBite'; seat: Seat; bites: number }
  // Terminó el baile del claro: el jardín se queda de noche.
  | { type: 'night' }
  | { type: 'kiss'; kissAt: number }
  | PulseMessage;

export const IDLE_INPUT: BodyInput = { move: { x: 0, z: 0 }, offerHand: false };

// Antelación con que el servidor agenda un evento de zona, para que empiece a la vez en los dos teléfonos.
export const ZONE_LEAD_MS = 400;

// Antelación del «¡ya!»: cortina, montar la escena del juego y una cuenta regresiva de 3 s.
export const MINIGAME_LEAD_MS = 5000;
// Cuánto espera el servidor un resultado después del tope del juego, por si un corte lo retrasó.
export const MINIGAME_GRACE_MS = 15000;
// Tras el corte, cuánto espera el servidor el resultado del otro (y, si también llegó, su tiempo). Alcanza
// para un congelón de la conexión de Cuba (2,5 s) más la ida y vuelta.
export const MINIGAME_STOP_GRACE_MS = 6000;

// Respuesta de POST /login.
export type LoginResponse = { role: Role; token: string } | { error: string };

// Respuesta de GET /rooms: salas vivas en el servidor y qué puestos están ocupados.
export type RoomSummary = { id: string; connected: [boolean, boolean] };
