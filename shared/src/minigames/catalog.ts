import type { Seat } from '../protocol.ts';
import { SIMON_LIMIT } from './simon.ts';

export type MinigameId = 'simon' | 'run' | 'dig' | 'rock';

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
    id: 'dig',
    name: '¡Cava, cava, cava!',
    description: 'Alternen los dos botones para cavar con la pala. Gana quien llega primero al agua.',
    image: '',
    limitSeconds: 40,
    endsOnFirstFinish: true,
  },
  {
    id: 'rock',
    name: '¡Magos de oro!',
    description: 'Mantén ¡Oro! justo cuando llegue la roca y suéltalo enseguida: el oro gasta maná mientras dura, y cada golpe arranca mucho más. El maná no vuelve: quien se queda sin él, cae.',
    image: '',
    limitSeconds: 90,
    // Quien se queda sin maná pierde y ahí se termina.
    endsOnFirstFinish: true,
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

export function decide(finishes: [MinigameFinish | null, MinigameFinish | null]): MinigameOutcome {
  const [a, b] = finishes;
  if (!a || !b) return { finishes, winner: null, complete: false };
  const winner = Math.abs(a.score - b.score) < TIE ? null : a.score > b.score ? 0 : 1;
  return { finishes, winner, complete: true };
}

export type GameStats = { plays: number; wins: [number, number]; draws: number; best: [MinigameFinish | null, MinigameFinish | null] };
export type MinigameStats = { games: Partial<Record<MinigameId, GameStats>>; wins: [number, number] };

export const EMPTY_STATS: MinigameStats = { games: {}, wins: [0, 0] };

const better = (current: MinigameFinish | null, next: MinigameFinish | null) => (next && (!current || next.score > current.score) ? next : current);

export function recordOutcome(stats: MinigameStats, game: MinigameId, outcome: MinigameOutcome): MinigameStats {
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
        draws: previous.draws + (outcome.winner === null ? 1 : 0),
        best: [better(previous.best[0], outcome.finishes[0]), better(previous.best[1], outcome.finishes[1])],
      },
    },
    wins: bump(stats.wins),
  };
}
