import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Estampida! (Streaming Stampede): por un sendero del bosque pasa corriendo una manada de animalitos
// mezclados. Cada ronda se anuncia qué contar: un animal en las dos primeras, dos en la tercera y la
// cuarta, tres en la final. Hay un solo contador: se toca una vez por cada uno de los pedidos que pasa (se
// cuentan todos juntos). Al final se revela cuántos eran: exacto da 3 puntos; errar por uno, 1. Cinco
// rondas, cada vez con más animales, más rápidos y más mezclados. Gana quien suma más; si empatan, quien
// se equivocó por menos en total.
//
// La manada sale de la semilla: es la misma para los dos. Cada uno cuenta en su teléfono.

// Para calibrar el ritmo del juego, todo acá. Distancias en metros; tiempos en segundos.
export const COUNT = {
  rounds: 5,
  // El cartel de la ronda (qué hay que contar) antes de que empiecen a pasar.
  banner: 3.2,
  // Por ronda: cuánto dura la salida de animales, a qué velocidad corren (± `jitter`) y cuántos hay.
  spawn: [6.5, 7, 7.5, 8, 8.5] as const,
  speed: [2.7, 3.0, 3.3, 3.6, 3.9] as const,
  jitter: [0.1, 0.15, 0.2, 0.28, 0.35] as const,
  // Cuántos animales hay que contar en cada ronda, y cuántos pasan de cada uno de ellos.
  kinds: [1, 1, 2, 2, 3] as const,
  targets: [
    [7, 10],
    [9, 12],
    [6, 8],
    [7, 9],
    [6, 9],
  ] as const,
  // Cuántos de los otros (para confundir), en proporción a los que hay que contar.
  decoys: [0.6, 0.75, 0.65, 0.8, 0.75] as const,
  // Tamaño máximo de un grupito que sale junto.
  clump: [2, 3, 4, 5, 6] as const,
  // El sendero tiene forma de Y: dos ramas entran desde los costados (fuera de la pantalla, en `enterX`, a
  // la altura `enterZ`), doblan en una curva de radio `radius` y se juntan en el sendero principal, que
  // corre hacia la cámara hasta `exitZ`. `halfWidth`: hasta dónde se corren a los lados del centro.
  enterX: 7.5,
  enterZ: -9.5,
  radius: 3,
  exitZ: 3.5,
  halfWidth: 0.85,
  // Después de que se va el último, un momento más para terminar de tocar; y después la revelación.
  grace: 1.2,
  reveal: 3.6,
  // Puntos por animal, por ronda.
  exact: 3,
  near: 1,
} as const;

export const ANIMALS = ['conejo', 'zorro', 'pato', 'cerdito', 'oveja'] as const;
export type Animal = (typeof ANIMALS)[number];
export const ANIMAL_PLURAL: Record<Animal, string> = { conejo: 'conejos', zorro: 'zorros', pato: 'patos', cerdito: 'cerditos', oveja: 'ovejas' };

// Un animal de la manada: qué es, cuándo sale, a qué velocidad, por qué rama entra (-1 izquierda, 1
// derecha) y qué tan corrido del centro del sendero corre (`x`).
export type Runner = { kind: Animal; at: number; speed: number; side: -1 | 1; x: number };

export type CountRound = {
  index: number;
  // Los que hay que contar (de uno a tres), cuántos pasan de cada uno y cuántos son en total (la respuesta).
  targets: Animal[];
  each: number[];
  answer: number;
  herd: Runner[];
  startAt: number;
  // Empiezan a salir; hasta `closeAt` se puede tocar el contador; en `revealAt` se muestra la respuesta.
  paradeAt: number;
  closeAt: number;
  revealAt: number;
  end: number;
};

// Los tramos del sendero: la entrada recta, la curva y el sendero principal.
const ENTRY = COUNT.enterX - COUNT.radius;
const BEND = (Math.PI / 2) * COUNT.radius;
const JOIN_Z = COUNT.enterZ + COUNT.radius;
export const PATH_LENGTH = ENTRY + BEND + (COUNT.exitZ - JOIN_Z);

/**
 * Dónde está un animal que recorrió `s` metros por su rama (`side`), corrido `offset` del centro: x, z y
 * hacia dónde mira (yaw; 0 = hacia la cámara, +z).
 */
export function pathPoint(s: number, side: -1 | 1, offset: number) {
  let x: number;
  let z: number;
  let yaw: number;
  if (s < ENTRY) {
    // Entrando desde el costado, hacia el centro.
    x = -COUNT.enterX + s;
    z = COUNT.enterZ;
    yaw = Math.PI / 2;
  } else if (s < ENTRY + BEND) {
    const phi = (s - ENTRY) / COUNT.radius;
    x = -COUNT.radius + COUNT.radius * Math.sin(phi);
    z = JOIN_Z - COUNT.radius * Math.cos(phi);
    yaw = Math.PI / 2 - phi;
  } else {
    x = 0;
    z = JOIN_Z + (s - ENTRY - BEND);
    yaw = 0;
  }
  // Corrido hacia su derecha (perpendicular a donde va); la rama de la derecha es el espejo.
  x += Math.cos(yaw) * offset;
  z -= Math.sin(yaw) * offset;
  return { x: side * x, z, yaw: side * yaw };
}

// El horario no depende de la semilla (así el tope de la partida es fijo); lo que cambia es la manada.
export function countRounds(seed: string): CountRound[] {
  const random = createRandom(`count:${seed}`);
  const between = (a: number, b: number) => a + random() * (b - a);
  const rounds: CountRound[] = [];
  let t = 0;
  let previous: Animal[] = [];
  const pick = <T>(list: readonly T[]) => list[Math.floor(random() * list.length)];
  for (let index = 0; index < COUNT.rounds; index++) {
    // Animales distintos, sin repetir exactamente los de la ronda anterior.
    let targets: Animal[];
    do {
      targets = [];
      while (targets.length < COUNT.kinds[index]) targets.push(pick(ANIMALS.filter((a) => !targets.includes(a))));
    } while (targets.every((a) => previous.includes(a)));
    previous = targets;
    const [lo, hi] = COUNT.targets[index];
    const each = targets.map(() => lo + Math.floor(random() * (hi - lo + 1)));
    const answer = each.reduce((a, b) => a + b, 0);
    const decoys = Math.round(answer * COUNT.decoys[index]);
    const others = ANIMALS.filter((a) => !targets.includes(a));
    // Todos los animales en orden al azar; después se reparten en grupitos a lo largo de la salida.
    const kinds: Animal[] = [...targets.flatMap((kind, i) => Array<Animal>(each[i]).fill(kind)), ...Array.from({ length: decoys }, () => pick(others))];
    for (let i = kinds.length - 1; i > 0; i--) {
      const j = Math.floor(random() * (i + 1));
      [kinds[i], kinds[j]] = [kinds[j], kinds[i]];
    }
    const clumps: Animal[][] = [];
    for (let i = 0; i < kinds.length; ) {
      const size = 1 + Math.floor(random() * COUNT.clump[index]);
      clumps.push(kinds.slice(i, i + size));
      i += size;
    }
    const base = COUNT.speed[index];
    const jitter = COUNT.jitter[index];
    const slowest = base * (1 - jitter);
    const spawn = COUNT.spawn[index];
    const herd: Runner[] = [];
    clumps.forEach((clump, c) => {
      // Los grupitos, repartidos parejo a lo largo de la salida (con un poco de azar).
      const at = clumps.length === 1 ? 0 : (spawn * (c + between(-0.3, 0.3))) / (clumps.length - 1);
      clump.forEach((kind, k) => {
        herd.push({
          kind,
          at: Math.min(spawn, Math.max(0, at + k * between(0.05, 0.25))),
          speed: base * (1 + between(-jitter, jitter)),
          side: random() < 0.5 ? -1 : 1,
          x: between(-COUNT.halfWidth, COUNT.halfWidth),
        });
      });
    });
    herd.sort((a, b) => a.at - b.at);
    const startAt = t;
    const paradeAt = startAt + COUNT.banner;
    // El último en irse es, como mucho, el más lento que salió al final.
    const closeAt = paradeAt + spawn + PATH_LENGTH / slowest + COUNT.grace;
    const revealAt = closeAt + 0.3;
    const end = revealAt + COUNT.reveal;
    rounds.push({ index, targets, each, answer, herd, startAt, paradeAt, closeAt, revealAt, end });
    t = end;
  }
  return rounds;
}

export const countLength = (rounds: CountRound[]) => rounds[rounds.length - 1].end;

export function countRoundAt(rounds: CountRound[], t: number) {
  return rounds.find((round) => t < round.end) ?? rounds[rounds.length - 1];
}

// Cuántos metros lleva recorridos un animal en `t`; null si todavía no salió o ya se fue.
export function runnerDistance(round: CountRound, runner: Runner, t: number) {
  const since = t - round.paradeAt - runner.at;
  if (since < 0) return null;
  const s = runner.speed * since;
  return s > PATH_LENGTH ? null : s;
}

// Cuándo pasa un animal frente a los contadores (z = 0, en el sendero principal).
export const passesAt = (round: CountRound, runner: Runner) => round.paradeAt + runner.at + (ENTRY + BEND - JOIN_Z) / runner.speed;

export function countScore(round: CountRound, count: number | null) {
  const counted = count ?? 0;
  const off = Math.abs(counted - round.answer);
  return { points: off === 0 ? COUNT.exact : off === 1 ? COUNT.near : 0, off };
}

export class Counter {
  // Cuántos contó en cada ronda (todos los pedidos juntos).
  readonly counts: number[];
  private readonly rounds: CountRound[];

  constructor(rounds: CountRound[]) {
    this.rounds = rounds;
    this.counts = rounds.map(() => 0);
  }

  // Un toque al contador: solo cuenta mientras pasa la manada (y un poquito después). Devuelve la ronda.
  tap(t: number): CountRound | null {
    const round = this.rounds.find((r) => t >= r.paradeAt && t <= r.closeAt);
    if (!round) return null;
    this.counts[round.index]++;
    return round;
  }

  // Puntos y error total, contando solo las rondas ya reveladas hasta `t` (todas si no se pasa).
  total(t = Infinity) {
    let points = 0;
    let off = 0;
    for (const round of this.rounds) {
      if (t < round.revealAt) continue;
      const score = countScore(round, this.counts[round.index]);
      points += score.points;
      off += score.off;
    }
    return { points, off };
  }

  resume(data: number[]) {
    data.forEach((count, i) => {
      if (i < this.counts.length && count >= 0) this.counts[i] = count;
    });
  }
}

// Más puntos gana; con los mismos puntos, gana quien se equivocó por menos en total.
export function countFinish(counter: Counter): MinigameFinish {
  const { points, off } = counter.total();
  return { score: points * 1000 - off, label: `${points} puntos`, completed: true };
}

// Lo que se manda al otro teléfono: cuántos contó en cada ronda.
export const countProgress = (counter: Counter) => [...counter.counts];
