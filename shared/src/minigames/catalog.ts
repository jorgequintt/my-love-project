import type { Seat } from '../protocol.ts';
import { countLength, countRounds } from './count.ts';
import { cutLength, cutRounds } from './cut.ts';
import { COOK } from './cook.ts';
import { GRAB_MAX_LENGTH } from './grab.ts';
import { POND_LIMIT } from './pond.ts';
import { SIMON_LIMIT } from './simon.ts';

export type MinigameId = 'simon' | 'run' | 'cut' | 'count' | 'grab' | 'pond' | 'climb' | 'rock' | 'cook';

export type MinigameDef = {
  id: MinigameId;
  name: string;
  description: string;
  // Vacío mientras no haya arte: el panel del portal muestra un recuadro.
  image: string;
  // Tope de la partida. Al llegar, cada teléfono termina con lo que haya logrado.
  limitSeconds: number;
  // En cuanto uno termina antes del tope (llega a la meta, o queda fuera), se corta para los dos.
  endsOnFirstFinish?: boolean;
  // Sin la cuenta regresiva del tiempo arriba: el juego tiene su propio ritmo (rondas).
  hideTimer?: boolean;
  // Cooperativo: juegan juntos contra el reloj; no hay ganador, el resultado es del equipo.
  coop?: boolean;
};

// Solo los que ya existen. El catálogo completo y su orden viven en la página «Minijuegos» de Notion.
export const MINIGAMES: readonly MinigameDef[] = [
  {
    id: 'simon',
    name: '¡Sigue el paso!',
    description: 'El profe muestra los pasos: márquenlos de memoria con las flechas y después bailen con él. Cada paso mal es un tropiezo, y cada tropiezo, un martillazo del profe. Cinco vidas: quien se queda sin ellas, pierde.',
    image: '',
    // Termina con la última ronda (el horario depende de los martillazos): esto es solo un tope de sobra.
    limitSeconds: SIMON_LIMIT,
    hideTimer: true,
    // Quien se queda sin vidas pierde y ahí se termina.
    endsOnFirstFinish: true,
  },
  {
    id: 'run',
    name: '¡Corre, corre!',
    description: 'Corren solos, cada vez más rápido: ustedes solo saltan. Tocar una valla les quita velocidad; un salto perfecto, justo sobre la valla, les da un empujón. Gana quien llega primero.',
    image: '',
    limitSeconds: 90,
    endsOnFirstFinish: true,
    hideTimer: true,
  },
  {
    id: 'cut',
    name: '¡Corte limpio!',
    description: 'Cae un bambú con una marca roja: un solo corte con la katana, justo cuando la marca pasa por la línea de la hoja. Cuanto más cerca, más puntos. Cinco bambúes, cada vez más rápidos.',
    image: '',
    // Termina con el último bambú (el horario es el mismo en todas las partidas).
    limitSeconds: Math.ceil(cutLength(cutRounds(''))) + 1,
    hideTimer: true,
  },
  {
    id: 'count',
    name: '¡Estampida!',
    description: 'Pasa corriendo una manada de animalitos. Cada ronda dice cuáles contar (uno, después dos, y tres en la final): toquen el contador por cada uno de esos que pase, todos juntos. Exacto vale 3 puntos; errar por uno, 1. Cinco rondas, cada vez más animales y más rápidos.',
    image: '',
    // Termina con la última ronda (el horario es el mismo en todas las partidas).
    limitSeconds: Math.ceil(countLength(countRounds(''))) + 1,
    hideTimer: true,
  },
  {
    id: 'grab',
    name: '¡Manos a la canasta!',
    description: 'La canasta de pícnic se abre de golpe: ¡toca Agarra! antes que el otro y llévate lo que salga. Fresa 1, uvas 2, sandía 3… pero la abeja pica y resta 2. La canasta se sacude para engañar: tocar antes de que se abra es «¡muy pronto!» y esa ronda no agarras nada.',
    image: '',
    // Termina con la última ronda; el horario cambia con la semilla, así que el tope es el más largo posible.
    limitSeconds: Math.ceil(GRAB_MAX_LENGTH) + 1,
    hideTimer: true,
  },
  {
    id: 'pond',
    name: '¡Al nenúfar!',
    description: 'La rana levanta una flor: corre al nenúfar de esa flor antes de que los demás se hundan. Empújense y salten encima del otro para aplastarlo (aplastado, anda lento). Cada vez hay menos tiempo: gana quien cae último al agua.',
    image: '',
    // Termina en cuanto uno cae; esto es solo un tope de sobra.
    limitSeconds: POND_LIMIT,
    hideTimer: true,
    endsOnFirstFinish: true,
  },
  {
    id: 'climb',
    name: '¡A la cima!',
    description: 'Trepen la montaña alternando las manos: toca la que brilla (izquierda, derecha, izquierda…) lo más rápido que puedas. En la roca lisa cada tirón sube menos. Gana quien llega primero a la cima.',
    image: '',
    limitSeconds: 45,
    endsOnFirstFinish: true,
    hideTimer: true,
  },
  {
    id: 'rock',
    name: '¡Magos de oro!',
    description: 'Escucha al volcán: lanza las rocas con ritmo y llegan con ese mismo ritmo un compás después. Mantén ¡Oro! justo cuando llega cada una y suéltalo enseguida: el oro gasta maná rápido y cada golpe arranca mucho más. El maná no vuelve: quien se queda sin él, cae.',
    image: '',
    limitSeconds: 90,
    // Quien se queda sin maná pierde y ahí se termina.
    endsOnFirstFinish: true,
  },
  {
    id: 'cook',
    name: '¡A cocinar!',
    description: 'Un carrito de comida cubana, en equipo: uno prepara (saca, pica, pasa por el mostrador y sirve) y el otro cocina (fríe tostones, licúa batidos de mamey, plancha sándwiches cubanos). Sirvan los pedidos antes de que se venzan. Cada partida se cambian los papeles.',
    image: '',
    limitSeconds: COOK.length,
    hideTimer: true,
    coop: true,
  },
];

export function minigameById(id: string): MinigameDef | null {
  return MINIGAMES.find((m) => m.id === id) ?? null;
}

// Cada juego traduce su resultado a un `score` donde mayor siempre es mejor, y a un texto para mostrar.
// completed: llegó a la meta (no se le acabó el tiempo ni se cortó porque el otro llegó antes).
export type MinigameFinish = { score: number; label: string; completed: boolean };

// complete = false: a alguno no le llegó el resultado a tiempo; no cuenta para las estadísticas.
export type MinigameOutcome = { finishes: [MinigameFinish | null, MinigameFinish | null]; winner: Seat | null; complete: boolean };

const TIE = 1e-6;

export function decide(finishes: [MinigameFinish | null, MinigameFinish | null], coop = false): MinigameOutcome {
  const [a, b] = finishes;
  if (!a || !b) return { finishes, winner: null, complete: false };
  if (coop) return { finishes, winner: null, complete: true };
  const winner = Math.abs(a.score - b.score) < TIE ? null : a.score > b.score ? 0 : 1;
  return { finishes, winner, complete: true };
}

export type GameStats = { plays: number; wins: [number, number]; draws: number; best: [MinigameFinish | null, MinigameFinish | null] };
export type MinigameStats = { games: Partial<Record<MinigameId, GameStats>>; wins: [number, number] };

export const EMPTY_STATS: MinigameStats = { games: {}, wins: [0, 0] };

const better = (current: MinigameFinish | null, next: MinigameFinish | null) => (next && (!current || next.score > current.score) ? next : current);

export function recordOutcome(stats: MinigameStats, game: MinigameId, outcome: MinigameOutcome): MinigameStats {
  // En los cooperativos no hay ganador, pero tampoco es un empate.
  const coop = minigameById(game)?.coop === true;
  if (!outcome.complete) return stats;
  const previous = stats.games[game] ?? { plays: 0, wins: [0, 0], draws: 0, best: [null, null] };
  const bump = (pair: [number, number]): [number, number] =>
    outcome.winner === null ? pair : outcome.winner === 0 ? [pair[0] + 1, pair[1]] : [pair[0], pair[1] + 1];
  return {
    games: {
      ...stats.games,
      [game]: {
        plays: previous.plays + 1,
        wins: bump(previous.wins),
        draws: previous.draws + (outcome.winner === null && !coop ? 1 : 0),
        best: [better(previous.best[0], outcome.finishes[0]), better(previous.best[1], outcome.finishes[1])],
      },
    },
    wins: bump(stats.wins),
  };
}
