import { useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import { minigameById, type MinigameFinish, type MinigameId, type MinigameOutcome, type MinigameStats } from '@shared/minigames/catalog.ts';
import type { ModelUrls } from '../session/preload';
import { COLORS, PALETTE, SANS, SERIF, alpha, primaryButton } from '../ui/theme';
import { MINIGAME_COMPONENTS } from './registry';
import { Sfx } from './sfx';
import type { MinigameContext, RemoteFeed } from './types';

// resume: lo último que se había mandado de cada puesto, si se entra a una partida ya empezada.
export type MinigameSession = { game: MinigameId; seed: string; startLocal: number; plays: number; resume?: [number[] | null, number[] | null] };

type Props = {
  session: MinigameSession;
  local: readonly Seat[];
  models: ModelUrls;
  remote: RemoteFeed;
  outcome: MinigameOutcome | null;
  stats: MinigameStats;
  onReport: (seat: Seat, data: number[]) => void;
  onEvent: (seat: Seat, data: number[]) => void;
  onFinish: (seat: Seat, finish: MinigameFinish) => void;
  stopped: () => boolean;
  audio: () => AudioContext | null;
  onSceneReady: () => void;
  onExit: () => void;
};

const name = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];

/**
 * Lo común a todos los minijuegos: el reloj compartido, la cuenta regresiva, el tiempo que queda,
 * la espera del resultado del otro y la pantalla final. Cada juego solo se ocupa de jugarse.
 */
export function MinigameHost({ session, local, models, remote, outcome, stats, onReport, onEvent, onFinish, stopped, audio, onSceneReady, onExit }: Props) {
  const def = minigameById(session.game)!;
  const Game = MINIGAME_COMPONENTS[session.game];
  const [finished, setFinished] = useState<Seat[]>([]);
  const callbacks = useRef({ onReport, onEvent, onFinish, onSceneReady, stopped, outcome });
  callbacks.current = { onReport, onEvent, onFinish, onSceneReady, stopped, outcome };

  const sfx = useMemo(() => new Sfx(audio), [audio]);
  const ctx = useMemo<MinigameContext>(
    () => ({
      sfx,
      seed: session.seed,
      limitSeconds: def.limitSeconds,
      now: () => {
        // Solo en desarrollo: `window.__mgFreeze = <segundos>` detiene el reloj del juego para mirar un momento.
        const frozen = import.meta.env.DEV ? (window as unknown as { __mgFreeze?: number }).__mgFreeze : undefined;
        return typeof frozen === 'number' ? frozen : (performance.now() - session.startLocal) / 1000;
      },
      local,
      remote,
      resume: session.resume ?? [null, null],
      models: [models.elChibi, models.ellaChibi],
      report: (seat, data) => callbacks.current.onReport(seat, data),
      event: (seat, data) => callbacks.current.onEvent(seat, data),
      plays: session.plays,
      finish: (seat, finish) => {
        setFinished((current) => (current.includes(seat) ? current : [...current, seat]));
        callbacks.current.onFinish(seat, finish);
      },
      sceneReady: () => callbacks.current.onSceneReady(),
      stopped: () => callbacks.current.stopped(),
      outcome: () => callbacks.current.outcome,
    }),
    // Una partida es una semilla: nada de esto cambia mientras dura.
    [session.seed],
  );

  const now = useGameClock(ctx.now);
  // Cuenta regresiva con sonido: un tic por número y un tono al «¡ya!».
  const second = now < 0 ? Math.ceil(-now) : 0;
  const lastSecond = useRef(second);
  useEffect(() => {
    if (second === lastSecond.current) return;
    lastSecond.current = second;
    if (second > 0 && second <= 3) sfx.tick();
    else if (second === 0) sfx.go();
  }, [second, sfx]);
  // Al saberse el resultado: fanfarria y «¡X ganó!» mientras el que ganó baila; el resumen, un momento después.
  const [showResults, setShowResults] = useState(false);
  useEffect(() => {
    if (!outcome) return;
    if (outcome.complete) sfx.fanfare();
    const timer = window.setTimeout(() => setShowResults(true), outcome.complete ? CELEBRATION_MS : 0);
    return () => window.clearTimeout(timer);
  }, [outcome, sfx]);
  const waiting = !outcome && local.every((seat) => finished.includes(seat));

  return (
    <>
      <Game ctx={ctx} />
      {now < 0.8 && <div style={countdown}>{now < 0 ? Math.ceil(-now) : '¡Ya!'}</div>}
      {now >= 0 && !outcome && !def.hideTimer && <div style={timer}>{Math.max(0, Math.ceil(def.limitSeconds - now))}</div>}
      {waiting && <div style={waitingBox}>Esperando el resultado de {local.length === 2 ? 'la partida' : name(local[0] === 0 ? 1 : 0)}…</div>}
      {outcome && outcome.complete && !showResults && <Celebration outcome={outcome} coop={def.coop === true} />}
      {outcome && showResults && <Results outcome={outcome} stats={stats} game={session.game} coop={def.coop === true} onExit={onExit} />}
    </>
  );
}

// Un render cada décima: suficiente para la cuenta regresiva y el tiempo; el juego se dibuja aparte.
function useGameClock(now: () => number) {
  const [value, setValue] = useState(now);
  useEffect(() => {
    const timer = window.setInterval(() => setValue(now()), 100);
    return () => window.clearInterval(timer);
  }, [now]);
  return value;
}

// Cuánto dura el festejo antes del resumen.
// Lo que dura la fanfarria (~2,6 s): el resumen aparece mientras suena el acorde final.
const CELEBRATION_MS = 2200;

// En los cooperativos, el resultado es del equipo: el mejor de los dos que llegaron (suelen ser iguales).
const teamFinish = (outcome: MinigameOutcome) => outcome.finishes.reduce<MinigameFinish | null>((best, f) => (f && (!best || f.score > best.score) ? f : best), null);

function Celebration({ outcome, coop }: { outcome: MinigameOutcome; coop: boolean }) {
  const text = coop ? (teamFinish(outcome)?.completed ? '¡Buen trabajo!' : '¡Otra vez será!') : outcome.winner === null ? '¡Empate!' : `¡${name(outcome.winner)} ganó!`;
  return (
    <div style={celebrationLayer}>
      <div style={celebrationText}>{text}</div>
      {Array.from({ length: 26 }, (_, i) => (
        <span key={i} style={confetti(i)} />
      ))}
      <style>{CELEBRATION_KEYFRAMES}</style>
    </div>
  );
}

const CONFETTI_COLORS = ['#ffd166', '#ff8fb6', '#8fe3a1', '#7fb8ff', '#eab48f', '#c9a8ff'];
const CELEBRATION_KEYFRAMES = `
@keyframes mg-win-pop { 0% { transform: scale(0.3) rotate(-8deg); opacity: 0 } 55% { transform: scale(1.18) rotate(3deg); opacity: 1 } 75% { transform: scale(0.96) rotate(-1deg) } 100% { transform: scale(1) rotate(0) } }
@keyframes mg-win-float { 0%, 100% { translate: 0 0 } 50% { translate: 0 -6px } }
@keyframes mg-confetti { 0% { transform: translateY(-10vh) rotate(0); opacity: 1 } 100% { transform: translateY(105vh) rotate(720deg); opacity: 0.9 } }
`;

const celebrationLayer: CSSProperties = { position: 'fixed', inset: 0, zIndex: 4, pointerEvents: 'none', overflow: 'hidden' };
const celebrationText: CSSProperties = {
  position: 'absolute',
  left: 0,
  right: 0,
  top: '22%',
  textAlign: 'center',
  font: `italic 800 46px ${SERIF}`,
  color: '#fff3c4',
  textShadow: `0 3px 0 ${PALETTE.wine}, 0 6px 22px ${alpha(PALETTE.dusk, 0.7)}`,
  animation: 'mg-win-pop 700ms cubic-bezier(.2,.9,.3,1.3) both, mg-win-float 1.6s 700ms ease-in-out infinite',
};
// Papelitos de colores que caen, cada uno con su lugar, tamaño y demora (fijos por índice: sin azar en el render).
const confetti = (i: number): CSSProperties => {
  const x = (i * 37) % 100;
  const size = 6 + ((i * 7) % 6);
  return {
    position: 'absolute',
    top: 0,
    left: `${x}%`,
    width: size,
    height: size * 0.6,
    borderRadius: 2,
    background: CONFETTI_COLORS[i % CONFETTI_COLORS.length],
    animation: `mg-confetti ${1.8 + ((i * 13) % 10) / 10}s ${((i * 17) % 12) / 10}s ease-in both`,
  };
};

function Results({ outcome, stats, game, coop, onExit }: { outcome: MinigameOutcome; stats: MinigameStats; game: MinigameId; coop: boolean; onExit: () => void }) {
  const record = stats.games[game];
  const team = teamFinish(outcome);
  const headline = !outcome.complete ? 'Sin resultado' : coop ? (team?.label.split(' · ')[0] ?? '') : outcome.winner === null ? '¡Empate!' : `¡Ganó ${name(outcome.winner)}!`;
  if (coop && outcome.complete && team) {
    const best = Math.max(record?.best[0]?.score ?? 0, record?.best[1]?.score ?? 0);
    return (
      <div style={resultsBackdrop}>
        <div style={resultsCard}>
          <h2 style={{ ...resultsTitle, color: PALETTE.candle, letterSpacing: 4 }}>{headline}</h2>
          <div style={resultRow(true)}>
            <span>{`${name(0)} y ${name(1)}`}</span>
            <span>
              {best === team.score && <span style={recordTag}>¡Nuevo récord! </span>}
              {`${team.score} puntos`}
            </span>
          </div>
          {record && <p style={resultsNote}>{`Récord del equipo: ${best} puntos · ${record.plays} ${record.plays === 1 ? 'partida' : 'partidas'}`}</p>}
          <button style={{ ...primaryButton(), width: '100%', marginTop: 8 }} onClick={onExit}>
            Volver al jardín
          </button>
        </div>
      </div>
    );
  }
  return (
    <div style={resultsBackdrop}>
      <div style={resultsCard}>
        <h2 style={resultsTitle}>{headline}</h2>
        {!outcome.complete && <p style={resultsNote}>Un resultado no llegó a tiempo; esta partida no cuenta.</p>}
        {([0, 1] as const).map((seat) => {
          const finish = outcome.finishes[seat];
          // Las estadísticas ya incluyen esta partida: si su récord es este resultado, es nuevo.
          const best = record?.best[seat];
          const newRecord = outcome.complete && finish?.completed && best?.score === finish.score && best.label === finish.label;
          return (
            <div key={seat} style={resultRow(outcome.winner === seat)}>
              <span>{name(seat)}</span>
              <span>
                {newRecord && <span style={recordTag}>¡Nuevo récord! </span>}
                {finish?.label ?? '—'}
              </span>
            </div>
          );
        })}
        {record && <p style={resultsNote}>{`En este juego: ${name(0)} ${record.wins[0]} · ${name(1)} ${record.wins[1]}${record.draws ? ` · empates ${record.draws}` : ''}`}</p>}
        <button style={{ ...primaryButton(), width: '100%', marginTop: 8 }} onClick={onExit}>
          Volver al jardín
        </button>
      </div>
    </div>
  );
}

const countdown: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 3,
  display: 'grid',
  placeItems: 'center',
  pointerEvents: 'none',
  font: `italic 700 96px ${SERIF}`,
  color: COLORS.text,
  textShadow: `0 4px 24px ${alpha(PALETTE.dusk, 0.8)}`,
};

const timer: CSSProperties = {
  position: 'fixed',
  top: 'max(14px, env(safe-area-inset-top))',
  left: '50%',
  transform: 'translateX(-50%)',
  zIndex: 3,
  pointerEvents: 'none',
  padding: '4px 14px',
  borderRadius: 14,
  background: COLORS.overlay,
  font: `600 18px ${SANS}`,
  color: COLORS.overlayText,
};

// Discreto, encima de los controles: mientras el otro sigue jugando, su partida es lo que hay que ver.
const waitingBox: CSSProperties = {
  position: 'fixed',
  left: '50%',
  bottom: 'max(170px, calc(env(safe-area-inset-bottom) + 160px))',
  transform: 'translateX(-50%)',
  zIndex: 3,
  padding: '6px 14px',
  borderRadius: 14,
  background: alpha(PALETTE.dusk, 0.7),
  font: `13px ${SANS}`,
  color: COLORS.text,
  whiteSpace: 'nowrap',
  pointerEvents: 'none',
};

const resultsBackdrop: CSSProperties = {
  position: 'fixed',
  inset: 0,
  zIndex: 4,
  display: 'grid',
  placeItems: 'center',
  background: alpha(PALETTE.dusk, 0.45),
};

const resultsCard: CSSProperties = {
  width: 'min(86vw, 320px)',
  padding: 20,
  borderRadius: 18,
  background: COLORS.panel,
  border: `1px solid ${COLORS.line}`,
  textAlign: 'center',
  color: COLORS.text,
};

const recordTag: CSSProperties = { font: `600 11px ${SANS}`, color: PALETTE.candle, marginRight: 6 };
const resultsTitle: CSSProperties = { margin: '0 0 12px', font: `italic 600 26px ${SERIF}` };
const resultsNote: CSSProperties = { margin: '10px 0 0', font: `12px ${SANS}`, color: COLORS.muted };
const resultRow = (winner: boolean): CSSProperties => ({
  display: 'flex',
  justifyContent: 'space-between',
  padding: '8px 12px',
  marginTop: 6,
  borderRadius: 10,
  background: winner ? alpha(PALETTE.candle, 0.25) : alpha(PALETTE.pink, 0.06),
  font: `600 15px ${SANS}`,
});
