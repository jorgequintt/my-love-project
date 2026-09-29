// Compañero de prueba: entra a una sala como un teléfono listo, sigue al otro y le da la mano, baila a
// tiempo, se marca lista en el portal y juega los minijuegos. Lo usa `npm run bot` y el servidor mismo
// cuando Él lanza la experiencia sin ella.
import { PLACEHOLDER_SONG, pulseDuration, pulseTime } from '../../shared/src/dance.ts';
import { Digger, digFinish, rockBands, type Side } from '../../shared/src/minigames/dig.ts';
import { minigameById } from '../../shared/src/minigames/catalog.ts';
import { Mage, impactOf, rockFinish, rockProgress, rockSchedule } from '../../shared/src/minigames/rock.ts';
import { RUN, Runner, hurdlesFor, runFinish, runProgress } from '../../shared/src/minigames/run.ts';
import { Dancer, MOVES, SimonTimeline, phaseAt, readSimonProgress, simonFinish, simonProgress, type Move } from '../../shared/src/minigames/simon.ts';
import {
  REPORT_HEARTBEAT_MS,
  type ClientReport,
  type DanceStartMessage,
  type MinigameStartMessage,
  type Role,
  type ServerMessage,
  type SnapshotMessage,
} from '../../shared/src/protocol.ts';
import { tokenFor } from './auth.ts';

export type PartnerBotOptions = {
  role: Role;
  room: string;
  url: string;
  // Sin log: el servidor lo lanza solo y no hace falta que hable.
  log?: (text: string) => void;
  // Cuando la sala vuelve a la sala de espera, el bot se va (el que lanza el servidor).
  leaveOnLobby?: boolean;
};

// Quién está al lado: se acerca hasta quedar a esta distancia (m) para poder tomarse de la mano.
const FOLLOW_DISTANCE = 0.7;
const PROGRESS_EVERY_MS = 100;

export function startPartnerBot({ role, room, url, log = () => {}, leaveOnLobby = false }: PartnerBotOptions) {
  const token = tokenFor(role);
  if (!token) throw new Error(`No hay contraseña para ${role}. Defínela con: npm run password -- ${role} <contraseña>`);
  const seat = role === 'el' ? 0 : 1;
  const other = seat === 0 ? 1 : 0;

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
  const timers: ReturnType<typeof setInterval>[] = [];
  const every = (ms: number, fn: () => void) => timers.push(setInterval(fn, ms));

  let clockOffset = 0;
  let bestRtt = Infinity;
  const serverNow = () => performance.now() + clockOffset;
  let dance: DanceStartMessage | null = null;
  const pressed = new Set<number>();
  let snapshot: SnapshotMessage | null = null;
  let seq = 0;
  let minigame: { stop: () => void; progress?: (data: number[]) => void } | null = null;
  // El otro llegó a la meta: el bot termina con lo que tenga.
  let cut = false;

  const stop = () => {
    for (const timer of timers) clearInterval(timer);
    minigame?.stop();
    if (socket.readyState === WebSocket.OPEN) socket.close();
  };

  // Se acerca al otro mientras no estén de la mano; ya de la mano, se deja llevar.
  const input = () => {
    let move = { x: 0, z: 0 };
    if (snapshot && !snapshot.holding) {
      const me = snapshot.bodies[seat];
      const them = snapshot.bodies[other];
      const dx = them.x - me.x;
      const dz = them.z - me.z;
      const distance = Math.hypot(dx, dz);
      if (distance > FOLLOW_DISTANCE) move = { x: dx / distance, z: dz / distance };
    }
    return { move, offerHand: true };
  };

  socket.addEventListener('open', () => {
    log(`bot ${role} conectado a ${url}, sala ${room}`);
    send({ type: 'hello', token, room });
    every(REPORT_HEARTBEAT_MS, () => send({ type: 'report', report }));
    every(1000, () => send({ type: 'ping', id: seq, sentAt: performance.now() }));
    every(150, () => send({ type: 'input', seq: seq++, input: input() }));
    // Toca exactamente en el primer tiempo de cada compás, medido en tiempo de canción.
    every(20, () => {
      if (!dance) return;
      const songNow = (serverNow() - dance.startsAt) / 1000;
      const pulse = Math.floor((songNow - PLACEHOLDER_SONG.firstDownbeat) / pulseDuration(PLACEHOLDER_SONG));
      if (pulse < PLACEHOLDER_SONG.countInPulses || pressed.has(pulse)) return;
      pressed.add(pulse);
      send({ type: 'press', songTime: pulseTime(PLACEHOLDER_SONG, pulse) });
    });
  });

  socket.addEventListener('message', (event) => {
    const message = JSON.parse(String(event.data)) as ServerMessage;
    switch (message.type) {
      case 'welcome':
        log(`puesto ${message.seat}, fase ${message.phase}`);
        report.view = message.phase;
        send({ type: 'report', report });
        if (message.dance) dance = message.dance;
        if (message.minigame) minigame = playMinigame(message.minigame);
        break;
      case 'phase':
        log(`fase ${message.phase}`);
        report.view = message.phase;
        send({ type: 'report', report });
        if (message.phase === 'lobby' && leaveOnLobby) stop();
        break;
      case 'pong': {
        const rtt = performance.now() - message.sentAt;
        if (rtt < bestRtt) {
          bestRtt = rtt;
          clockOffset = message.serverTime - (message.sentAt + rtt / 2);
        }
        break;
      }
      case 'snapshot':
        snapshot = message;
        break;
      case 'danceStart':
        dance = message;
        pressed.clear();
        break;
      case 'danceStop':
        dance = null;
        break;
      // Siempre lista: en cuanto se abre el portal (o cambian de juego), confirma.
      case 'portalState':
        if (message.portal.open && !message.portal.ready[seat]) send({ type: 'gameReady', ready: true });
        break;
      case 'minigameStart':
        minigame?.stop();
        cut = false;
        minigame = playMinigame(message);
        break;
      case 'minigameProgress':
        minigame?.progress?.(message.data);
        break;
      case 'minigameStop':
        cut = true;
        break;
      case 'minigameEnd':
        minigame?.stop();
        minigame = null;
        log(`minijuego: ${message.outcome.winner === null ? 'empate' : message.outcome.winner === seat ? 'ganó el bot' : 'perdió el bot'}`);
        break;
      case 'chat':
        log(`chat: ${message.message.text}`);
        break;
    }
  });

  socket.addEventListener('close', () => {
    log('conexión del bot cerrada');
    stop();
  });

  // Cada juego, a su manera. El bot no siempre gana: su ritmo cambia de partida en partida.
  function playMinigame(start: MinigameStartMessage) {
    const game = minigameById(start.game);
    const time = () => (serverNow() - start.startsAt) / 1000;
    const loops: ReturnType<typeof setInterval>[] = [];
    const halt = () => loops.forEach(clearInterval);
    if (!game) return { stop: halt };

    if (start.game === 'dig') {
      const digger = new Digger(rockBands(start.seed));
      const pressesPerSecond = 5 + Math.random() * 3.5;
      let side: Side = 'L';
      let strikes = 0;
      let next = 0;
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || digger.done) return;
          if (t >= game.limitSeconds || cut) {
            digger.end();
            send({ type: 'minigameFinish', finish: digFinish(digger) });
            return;
          }
          if (t < next) return;
          // A veces se equivoca y repite lado, como una persona apurada.
          if (Math.random() > 0.06) side = side === 'L' ? 'R' : 'L';
          if (digger.press(side, t)) strikes++;
          next = t + (1 / pressesPerSecond) * (0.7 + Math.random() * 0.6);
          if (digger.done) send({ type: 'minigameFinish', finish: digFinish(digger) });
        }, 20),
        setInterval(() => {
          if (time() >= 0) send({ type: 'minigameProgress', data: [digger.depth, digger.finishedAt ?? -1, strikes] });
        }, PROGRESS_EVERY_MS),
      );
    }
    if (start.game === 'simon') {
      const timeline = new SimonTimeline(start.seed);
      const dancer = new Dancer(timeline, seat);
      const between = (a: number, b: number) => a + Math.random() * (b - a);
      // Cada ronda la planea al empezar su turno (el horario depende de los martillazos): piensa un momento
      // y marca con su ritmo. Lo ya repetido lo sabe mejor que el paso nuevo, pero cuanto más larga la
      // secuencia, más se le escapa: marca otra flecha y no se entera hasta el baile.
      let presses: { at: number; move: Move }[] = [];
      let planned = -1;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        dancer.end();
        send({ type: 'minigameFinish', finish: simonFinish(dancer) });
      };
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || finished) return;
          const { round, phase } = phaseAt(timeline.rounds, t);
          if (phase === 'input' && round.index !== planned) {
            planned = round.index;
            let at = t + between(0.45, 0.9);
            const known = 0.004 + 0.0022 * round.moves.length;
            presses = round.moves.map((move, i) => {
              const slip = i === round.moves.length - 1 && round.index > 0 ? 0.06 : known;
              const press = { at, move: Math.random() < slip ? MOVES.filter((m) => m !== move)[Math.floor(Math.random() * 3)] : move };
              at += between(0.28, 0.5);
              return press;
            });
          }
          while (presses.length && presses[0].at <= t) dancer.press(presses.shift()!.move, t);
          dancer.update(t);
          if (dancer.outAt !== null || dancer.done || cut) finish();
        }, 20),
        setInterval(() => {
          const t = time();
          if (t >= 0) send({ type: 'minigameProgress', data: simonProgress(dancer, t) });
        }, PROGRESS_EVERY_MS),
      );
      // Los tropiezos del otro mueven el horario (sus martillazos).
      return {
        stop: halt,
        progress: (data: number[]) => readSimonProgress(data).stumbles.forEach((count, i) => count !== null && timeline.setStumbles(other, i, count)),
      };
    }
    if (start.game === 'run') {
      const hurdles = hurdlesFor(start.seed);
      const runner = new Runner(hurdles);
      // Mira cada valla venir y salta cuando le parece que va a pasar a mitad del salto, con un error
      // distinto cada vez (su precisión cambia de partida en partida: a veces gana); a veces se le pasa.
      const precision = 0.06 + Math.random() * 0.08;
      const gauss = () => Array.from({ length: 6 }, Math.random).reduce((a, b) => a + b) / Math.sqrt(0.5) - 3 / Math.sqrt(0.5);
      let planned = -1;
      let error = 0;
      let skip = false;
      let jumped = -1;
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        runner.end(Math.max(0, time()));
        send({ type: 'minigameFinish', finish: runFinish(runner) });
      };
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || finished) return;
          runner.advance(t);
          const i = runner.outcomes.length;
          if (i < hurdles.length && planned !== i) {
            planned = i;
            error = gauss() * precision;
            skip = Math.random() < 0.03;
          }
          if (i < hurdles.length && !skip && jumped !== i && (hurdles[i] - runner.x) / runner.v - RUN.airTime / 2 + error <= 0) {
            if (runner.jump(t)) jumped = i;
          }
          if (runner.done || t >= game.limitSeconds || cut) finish();
        }, 10),
        setInterval(() => {
          if (time() >= 0) send({ type: 'minigameProgress', data: runProgress(runner) });
        }, PROGRESS_EVERY_MS),
      );
    }
    if (start.game === 'rock') {
      const schedule = rockSchedule(start.seed);
      const mage = new Mage(schedule);
      const between = (a: number, b: number) => a + Math.random() * (b - a);
      // Para cada llegada decide de antemano cuándo mantiene el oro: casi siempre justo, a veces no.
      const plan = schedule.map((thrown): [number, number] | null => {
        const impact = impactOf(thrown);
        if (Math.random() < 0.07) return Math.random() < 0.5 ? null : [impact - 0.8, impact - 0.4];
        return [impact - between(0.05, 0.22), impact + between(0.03, 0.14)];
      });
      let finished = false;
      const finish = () => {
        if (finished) return;
        finished = true;
        mage.end(Math.max(0, time()));
        send({ type: 'minigameFinish', finish: rockFinish(mage) });
      };
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || finished) return;
          if (plan.some((p) => p && t >= p[0] && t < p[1])) mage.hold(t);
          else mage.release(t);
          mage.update(t);
          if (mage.deadAt !== null || t >= game.limitSeconds || cut) finish();
        }, 20),
        setInterval(() => {
          const t = time();
          if (t >= 0) send({ type: 'minigameProgress', data: rockProgress(mage, t) });
        }, PROGRESS_EVERY_MS),
      );
    }
    return { stop: halt };
  }

  return { stop };
}
