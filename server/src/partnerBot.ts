// Compañero de prueba: entra a una sala como un teléfono listo, sigue al otro y le da la mano, baila a
// tiempo, se marca lista en el portal y juega los minijuegos. Lo usa `npm run bot` y el servidor mismo
// cuando Él lanza la experiencia sin ella.
import { neighborSpot } from '../../shared/src/benches.ts';
import { PLACEHOLDER_SONG, pulseDuration, pulseTime } from '../../shared/src/dance.ts';
import { COOK, KITCHEN, Kitchen, SLOTS, STATIONS, cookFinish, guide, itemsOf, readSnapshot, rolesFor, type Seen } from '../../shared/src/minigames/cook.ts';
import { Climber, climbFinish, climbProgress, slabBands, type Side } from '../../shared/src/minigames/climb.ts';
import { minigameById } from '../../shared/src/minigames/catalog.ts';
import { Counter, countFinish, countProgress, countRounds, passesAt } from '../../shared/src/minigames/count.ts';
import { GhostTrack, PADS, contact, padAt, pondBody, pondFinish, pondProgress, pondRoundAt, pondRounds, stepBody, type PondInput } from '../../shared/src/minigames/pond.ts';
import { Grabber, grabFinish, grabLength as grabLengthOf, grabProgress, grabRounds } from '../../shared/src/minigames/grab.ts';
import { Samurai, cutFinish, cutProgress, cutRounds } from '../../shared/src/minigames/cut.ts';
import { Mage, impactOf, rockFinish, rockProgress, rockSchedule } from '../../shared/src/minigames/rock.ts';
import { RUN, Runner, hurdlesFor, runFinish, runProgress } from '../../shared/src/minigames/run.ts';
import { Dancer, MOVES, SimonTimeline, phaseAt, readSimonProgress, simonFinish, simonProgress, type Move } from '../../shared/src/minigames/simon.ts';
import {
  NET_PRESETS,
  REPORT_HEARTBEAT_MS,
  type NetPreset,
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
  // Red simulada del bot (como la de ella): así se siente jugar con una conexión lenta.
  net?: NetPreset;
};

// Quién está al lado: se acerca hasta quedar a esta distancia (m) para poder tomarse de la mano.
const FOLLOW_DISTANCE = 0.7;
const PROGRESS_EVERY_MS = 100;

export function startPartnerBot({ role, room, url, log = () => {}, leaveOnLobby = false, net = 'local' }: PartnerBotOptions) {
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
  let minigame: { stop: () => void; progress?: (data: number[]) => void; event?: (data: number[]) => void } | null = null;
  // El otro llegó a la meta: el bot termina con lo que tenga.
  let cut = false;

  const stop = () => {
    for (const timer of timers) clearInterval(timer);
    minigame?.stop();
    if (socket.readyState === WebSocket.OPEN) socket.close();
  };

  // Se acerca al otro mientras no estén de la mano; ya de la mano, se deja llevar.
  // Si el otro se sienta en un banco, se sienta a su lado y se recuesta; si se levanta, se levanta con él.
  // Después del baile del claro se queda quieta, tomada de las manos, hasta que el otro mueve su joystick (como haría
  // ella). Se mira el joystick y no la posición: al terminar el baile el servidor recién los pone en su lugar, y ese
  // salto parecería que se movió.
  let stillAfterDance = false;
  // Si le pidieron recostarse en su hombro (el servidor avisa con `seatedShoulder`).
  let leaning = false;
  const input = () => {
    let move = { x: 0, z: 0 };
    if (stillAfterDance && snapshot) {
      const theirs = snapshot.inputs[other]?.move;
      const me = snapshot.bodies[seat];
      const them = snapshot.bodies[other];
      // O si ya se alejó (un toque corto del joystick puede pasar entre dos vistazos).
      const away = Math.hypot(them.x - me.x, them.z - me.z) > 1;
      if ((theirs && Math.hypot(theirs.x, theirs.z) > 0.2) || away) stillAfterDance = false;
      else return { move, offerHand: false };
    }
    const theirSeat = snapshot?.bodies[other].seat ?? null;
    // (Se recuesta en su hombro solo cuando alguno lo pide con «En mi hombro», como ella: Jorge, 27 nov.)
    if (theirSeat !== null) return { move, offerHand: true, seat: neighborSpot(theirSeat), cuddle: leaning };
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
    if (net !== 'local' && NET_PRESETS[net]) {
      send({ type: 'netSim', sim: NET_PRESETS[net].sim });
      log(`red simulada: ${NET_PRESETS[net].label}`);
    }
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
        // Sentados cada uno por su lado: si él se levanta, se olvida el pedido.
        if (message.bodies[other].seat === null) leaning = false;
        break;
      case 'seatedShoulder':
        leaning = message.leaning;
        break;
      // A todo lo que le proponen dice que sí, después de pensarlo un segundo.
      case 'proposal':
        if (message.proposal && message.proposal.from !== seat) setTimeout(() => send({ type: 'respond', accept: true }), 1200);
        break;
      case 'danceStart':
        dance = message;
        pressed.clear();
        break;
      case 'danceStop':
        // El del claro (con canción de verdad): se queda quieta hasta que el otro se mueve.
        if (dance?.zoneId) stillAfterDance = true;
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
      case 'minigameEvent':
        minigame?.event?.(message.data);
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

    if (start.game === 'climb') {
      const climber = new Climber(slabBands(start.seed));
      // Su ritmo cambia de partida en partida: a veces gana.
      const pullsPerSecond = 5 + Math.random() * 3;
      let next = 0;
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || climber.done) return;
          if (t >= game.limitSeconds || cut) {
            climber.end();
            send({ type: 'minigameFinish', finish: climbFinish(climber) });
            return;
          }
          if (t < next) return;
          // A veces se apura y repite mano, como una persona.
          const side: Side = Math.random() < 0.05 ? (climber.next === 'L' ? 'R' : 'L') : climber.next;
          climber.press(side, t);
          next = t + (1 / pullsPerSecond) * (0.7 + Math.random() * 0.6);
          if (climber.done) send({ type: 'minigameFinish', finish: climbFinish(climber) });
        }, 20),
        setInterval(() => {
          if (time() >= 0) send({ type: 'minigameProgress', data: climbProgress(climber) });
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
    if (start.game === 'cut') {
      const rounds = cutRounds(start.seed);
      const samurai = new Samurai(rounds);
      // Corta cerca del momento justo, con un error distinto cada vez (su pulso cambia de partida en partida).
      const precision = 0.025 + Math.random() * 0.045;
      const gauss = () => Array.from({ length: 6 }, Math.random).reduce((a, b) => a + b) / Math.sqrt(0.5) - 3 / Math.sqrt(0.5);
      const plan = rounds.map((round) => round.perfectAt + gauss() * precision);
      let finished = false;
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || finished) return;
          rounds.forEach((round, i) => {
            if (samurai.cuts[i] === null && t >= plan[i]) samurai.cut(Math.min(t, round.closeAt));
          });
          if (t >= game.limitSeconds - 1 || cut) {
            finished = true;
            send({ type: 'minigameFinish', finish: cutFinish(samurai) });
          }
        }, 10),
        setInterval(() => {
          if (time() >= 0) send({ type: 'minigameProgress', data: cutProgress(samurai) });
        }, PROGRESS_EVERY_MS),
      );
    }
    if (start.game === 'count') {
      const rounds = countRounds(start.seed);
      const counter = new Counter(rounds);
      // Toca el contador cuando pasa frente a ella cada animal pedido, con un poco de reacción. A veces se le escapa
      // uno o cuenta uno de más (se confunde con otro que pasa).
      const plan = rounds.flatMap((round) => {
        const targets = round.herd.filter((r) => round.targets.includes(r.kind));
        const others = round.herd.filter((r) => !round.targets.includes(r.kind));
        const taps = targets.map((r) => passesAt(round, r) + 0.15 + Math.random() * 0.35);
        // Con más animales pedidos, más fácil equivocarse.
        const slip = Math.random() / round.targets.length;
        if (slip < 0.2 && taps.length) taps.splice(Math.floor(Math.random() * taps.length), 1);
        else if (slip < 0.35 && others.length) taps.push(passesAt(round, others[Math.floor(Math.random() * others.length)]) + 0.3);
        return taps.map((at) => Math.min(at, round.closeAt - 0.05));
      });
      plan.sort((a, b) => a - b);
      let next = 0;
      let finished = false;
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || finished) return;
          while (next < plan.length && t >= plan[next]) counter.tap(plan[next++]);
          if (t >= game.limitSeconds - 1 || cut) {
            finished = true;
            send({ type: 'minigameFinish', finish: countFinish(counter) });
          }
        }, 10),
        setInterval(() => {
          if (time() >= 0) send({ type: 'minigameProgress', data: countProgress(counter) });
        }, PROGRESS_EVERY_MS),
      );
    }
    if (start.game === 'grab') {
      const rounds = grabRounds(start.seed);
      const grabber = new Grabber(rounds);
      let theirs: number[] | null = null;
      const between = (a: number, b: number) => a + Math.random() * (b - a);
      // Para cada ronda decide de antemano cuándo toca: casi siempre al abrirse, con reflejos que cambian de
      // partida en partida; a veces cae en un engaño; con la abeja casi siempre se aguanta.
      const reflex = between(0.26, 0.36);
      const plan = rounds.map((round) => {
        if (Math.random() < 0.07) return round.feints[0] ? round.feints[0].at + 0.2 : round.openAt - 0.25;
        if (round.item === 'abeja' && Math.random() < 0.85) return null;
        return round.openAt + reflex + between(-0.08, 0.14);
      });
      let finished = false;
      loops.push(
        setInterval(() => {
          const t = time();
          if (t < 0 || finished) return;
          plan.forEach((at, i) => {
            if (at !== null && t >= at && grabber.reactions[i] === -1) grabber.press(Math.max(at, rounds[i].readyAt));
          });
          if (t >= grabLengthOf(rounds) + 0.2 || cut) {
            finished = true;
            send({ type: 'minigameFinish', finish: grabFinish(rounds, grabber.reactions, theirs) });
          }
        }, 10),
        setInterval(() => {
          if (time() >= 0) send({ type: 'minigameProgress', data: grabProgress(grabber) });
        }, PROGRESS_EVERY_MS),
      );
      return { stop: halt, progress: (data: number[]) => void (theirs = data) };
    }
    if (start.game === 'pond') {
      const rounds = pondRounds(start.seed);
      const body = pondBody(seat);
      const input: PondInput = { x: 0, z: 0, jumpAt: -1e9 };
      const ghost = new GhostTrack();
      const between = (a: number, b: number) => a + Math.random() * (b - a);
      // Su carácter cambia de partida en partida: reflejos, cuánto le gusta pisar y empujar.
      const reflex = between(0.3, 0.55);
      const mean = between(0.25, 0.8);
      // Cada ronda: cuándo reacciona a la bandera, y a veces se confunde de flor un momento.
      const plan = rounds.map((round) => ({ at: round.callAt + reflex + between(-0.08, 0.2), wrong: Math.random() < 0.06 }));
      let finished = false;
      let last = time();
      let nextJump = 0;
      const finish = (t: number) => {
        if (finished) return;
        finished = true;
        send({ type: 'minigameFinish', finish: pondFinish(rounds, body.fallAt, Math.min(t, game.limitSeconds)) });
      };
      loops.push(
        setInterval(() => {
          const t = time();
          const dt = Math.min(0.05, Math.max(0, t - last));
          last = t;
          if (t < 0 || finished) return;
          const round = pondRoundAt(rounds, t);
          const them = ghost.view(t);
          // Adónde ir: al centro mientras espera; a la flor pedida en cuanto reacciona.
          const center = PADS[3];
          let target = { x: center.x + Math.sin(t * 0.7 + seat) * 0.3, z: center.z + Math.cos(t * 0.5) * 0.25 };
          const { at, wrong } = plan[round.index];
          if (t >= at && t < round.riseAt) {
            const safe = PADS[round.layout.indexOf(round.safe)];
            const decoy = PADS[(round.layout.indexOf(round.safe) + 3) % PADS.length];
            target = wrong && t < at + 0.5 ? decoy : safe;
            // Ya en el nenúfar bueno con el otro encima: lo empuja hacia afuera.
            if (them && them.fallAt === null && padAt(them.x, them.z) === padAt(safe.x, safe.z) && Math.random() < mean) {
              // Corre contra él desde el centro (sin pasarse del borde: se caería sola).
              const dx = them.x - safe.x;
              const dz = them.z - safe.z;
              const d = Math.hypot(dx, dz) || 1;
              const reach = Math.min(d + 0.15, 0.5);
              target = { x: safe.x + (dx / d) * reach, z: safe.z + (dz / d) * reach };
            }
          }
          const dx = target.x - body.x;
          const dz = target.z - body.z;
          const d = Math.hypot(dx, dz);
          const push = Math.min(1, d * 2.5);
          input.x = d > 0.05 ? (dx / d) * push : 0;
          input.z = d > 0.05 ? (dz / d) * push : 0;
          // Salta encima del otro si lo tiene cerca y en el suelo.
          if (them && them.fallAt === null && them.y < 0.1 && t >= nextJump) {
            const gap = Math.hypot(them.x - body.x, them.z - body.z);
            if (gap < 0.9 && gap > 0.25 && Math.random() < mean * 0.5) {
              input.jumpAt = t;
              input.x = (them.x - body.x) / gap;
              input.z = (them.z - body.z) / gap;
            }
            nextJump = t + between(0.8, 1.6);
          }
          stepBody(body, input, rounds, t, dt);
          if (them && t - (ghost.latest?.t ?? -1e9) < 1.5) contact(body, them, t, dt);
          if (body.fallAt !== null) finish(t);
          else if (cut || t >= game.limitSeconds || (ghost.latest?.fallAt != null && t >= ghost.latest.fallAt)) finish(t);
        }, 16),
        setInterval(() => {
          const t = time();
          if (t >= 0) send({ type: 'minigameProgress', data: pondProgress(body, t) });
        }, 50),
      );
      return { stop: halt, progress: (data: number[]) => ghost.push(data) };
    }
    if (start.game === 'cook') {
      const role = rolesFor(start.plays ?? 0)[seat];
      const kitchen = new Kitchen(start.seed, role, (data) => send({ type: 'minigameEvent', data }));
      const between = (a: number, b: number) => a + Math.random() * (b - a);
      let goal: { station?: number; slot?: number } | null = null;
      let actAt = 0;
      let finished = false;
      let last = time();
      // Dónde pararse para usar cada cosa, mirando hacia ella (siempre dentro de lo caminable: si no,
      // camina para siempre hacia un lugar al que no llega).
      const standFor = (g: { station?: number; slot?: number }) => {
        const { walk } = KITCHEN;
        const [zMin, zMax] = role === 'prep' ? [walk.near, walk.far] : [-walk.far, -walk.near];
        let spot: { x: number; z: number; yaw: number };
        if (g.slot !== undefined) spot = { x: SLOTS[g.slot].x, z: role === 'prep' ? 0.6 : -0.6, yaw: role === 'prep' ? Math.PI : 0 };
        else {
          const st = STATIONS[g.station!];
          spot =
            Math.abs(st.x) >= KITCHEN.wall - 0.01
              ? { x: Math.sign(st.x) * 1.4, z: st.z, yaw: (Math.sign(st.x) * Math.PI) / 2 }
              : { x: st.x, z: Math.sign(st.z) * walk.far, yaw: st.z > 0 ? 0 : Math.PI };
        }
        return { ...spot, x: Math.max(-walk.x, Math.min(walk.x, spot.x)), z: Math.max(zMin, Math.min(zMax, spot.z)) };
      };
      // Hace lo mismo que la guía les dice a los jugadores.
      let theirs: Seen | null = null;
      const decide = (t: number) => {
        const next = guide(kitchen, t, itemsOf(theirs, t));
        return next.station !== undefined || next.slot !== undefined ? { station: next.station, slot: next.slot } : null;
      };
      loops.push(
        setInterval(() => {
          const t = time();
          const dt = Math.min(0.05, Math.max(0, t - last));
          last = t;
          if (t < 0 || finished) return;
          if (t >= COOK.length + (role === 'prep' ? 0 : 1.2) || cut) {
            finished = true;
            send({ type: 'minigameFinish', finish: cookFinish(kitchen.score(COOK.length)) });
            return;
          }
          if (t >= COOK.length) return;
          goal ??= decide(t);
          if (!goal) {
            const home = role === 'prep' ? { x: 0, z: 1.4 } : { x: 0, z: -1.5 };
            const dx = home.x - kitchen.me.x;
            const dz = home.z - kitchen.me.z;
            const d = Math.hypot(dx, dz);
            kitchen.move(d > 0.1 ? dx / d : 0, d > 0.1 ? dz / d : 0, dt);
            return;
          }
          const stand = standFor(goal);
          const dx = stand.x - kitchen.me.x;
          const dz = stand.z - kitchen.me.z;
          const d = Math.hypot(dx, dz);
          if (d > 0.08) {
            const k = Math.min(1, d * 3);
            kitchen.move((dx / d) * k, (dz / d) * k, dt);
            actAt = t + between(0.12, 0.3);
            return;
          }
          kitchen.move(0, 0, dt);
          kitchen.me.yaw = stand.yaw;
          if (t < actAt) return;
          const result = kitchen.act(t);
          actAt = t + between(0.14, 0.22);
          // Picar hasta que quede picado; lo demás es de un toque.
          if (result !== 'chop') goal = null;
          if (!result) goal = null;
        }, 20),
        setInterval(() => {
          const t = time();
          if (t >= 0) send({ type: 'minigameProgress', data: kitchen.snapshot(t) });
        }, 50),
      );
      return { stop: halt, event: (data: number[]) => kitchen.receive(data), progress: (data: number[]) => void (theirs = readSnapshot(role === 'prep' ? 'cook' : 'prep', data)) };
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
