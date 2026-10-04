import { useEffect, useRef, useState } from 'react';
import {
  decide,
  EMPTY_STATS,
  minigameById,
  recordOutcome,
  type MinigameFinish,
  type MinigameId,
  type MinigameOutcome,
  type MinigameStats,
} from '@shared/minigames/catalog.ts';
import { CLOSED_PORTAL, trackPortal, withGame, withReady, type PortalState } from '@shared/portal.ts';
import { MINIGAME_LEAD_MS, type MinigameStartMessage, type Seat } from '@shared/protocol.ts';
import type { CoupleState } from '@shared/simulation.ts';
import type { Connection } from '../net/Connection';
import type { MinigameSession } from './MinigameHost';
import { RemoteFeed } from './types';

type Finishes = [MinigameFinish | null, MinigameFinish | null];

const toSession = (net: Connection, message: MinigameStartMessage, resume?: [number[] | null, number[] | null]): MinigameSession => ({
  game: message.game,
  seed: message.seed,
  startLocal: performance.now() + (message.startsAt - net.serverNow()),
  plays: message.plays ?? 0,
  resume,
});

/**
 * El portal y las partidas. En red decide el servidor (quién está listo, cuándo empieza, quién ganó);
 * sin servidor, todo pasa aquí mismo con los dos jugadores en el mismo teclado.
 */
export function useMinigames(net: Connection | null) {
  const [portal, setPortalState] = useState<PortalState>(net?.portal ?? CLOSED_PORTAL);
  const portalRef = useRef(portal);
  const setPortal = (next: PortalState) => {
    portalRef.current = next;
    setPortalState(next);
  };
  const [session, setSessionState] = useState<MinigameSession | null>(() => (net?.minigame ? toSession(net, net.minigame, net.minigameProgress) : null));
  // Los eventos de la partida en curso al entrar (si ya había empezada): la primera sesión los recibe.
  const initialEvents = useRef(net?.minigame ? (net.minigameEvents ?? []) : []);
  const sessionRef = useRef(session);
  const [outcome, setOutcomeState] = useState<MinigameOutcome | null>(null);
  const outcomeRef = useRef(outcome);
  const [stats, setStats] = useState<MinigameStats>(net?.stats ?? EMPTY_STATS);
  const statsRef = useRef(stats);
  statsRef.current = stats;
  const [remote, setRemote] = useState(() => new RemoteFeed());
  const remoteRef = useRef(remote);
  // Los resultados propios: sin servidor para decidir, y en red para reenviarlos si hubo un corte.
  const finishes = useRef<Finishes>([null, null]);
  const stopped = useRef(false);

  const setSession = (next: MinigameSession | null) => {
    sessionRef.current = next;
    setSessionState(next);
    if (next) {
      const feed = new RemoteFeed();
      for (const event of initialEvents.current) feed.pushEvent(event);
      initialEvents.current = [];
      remoteRef.current = feed;
      setRemote(feed);
      finishes.current = [null, null];
      stopped.current = false;
    }
  };
  const setOutcome = (next: MinigameOutcome | null) => {
    outcomeRef.current = next;
    setOutcomeState(next);
  };

  useEffect(() => {
    if (!net) return;
    return net.onMessage((message) => {
      switch (message.type) {
        case 'portalState':
          setPortal(message.portal);
          break;
        case 'minigameStart':
          setOutcome(null);
          setSession(toSession(net, message));
          break;
        case 'minigameProgress':
          remoteRef.current.push(message.seat, message.data);
          break;
        case 'minigameEvent':
          remoteRef.current.pushEvent({ seat: message.seat, data: message.data });
          break;
        case 'minigameStop':
          stopped.current = true;
          break;
        case 'minigameEnd':
          setOutcome(message.outcome);
          setStats(message.stats);
          break;
        case 'welcome': {
          setPortal(message.portal);
          setStats(message.stats);
          const current = sessionRef.current;
          if (message.minigame && current?.seed === message.minigame.seed) {
            // Volvió la conexión a mitad de partida: lo que ya terminamos se vuelve a mandar, y se suman los
            // eventos del otro que se perdieron.
            for (const finish of finishes.current) if (finish) net.send({ type: 'minigameFinish', finish });
            remoteRef.current.mergeEvents(message.minigameEvents ?? [], message.seat);
          } else if (message.minigame) {
            setOutcome(null);
            initialEvents.current = message.minigameEvents ?? [];
            setSession(toSession(net, message.minigame, message.minigameProgress));
          } else if (current && !outcomeRef.current) {
            // La partida terminó mientras estábamos desconectados y el resultado se perdió.
            setOutcome({ finishes: finishes.current, winner: null, complete: false });
          }
          break;
        }
      }
    });
  }, [net]);

  const startLocal = (game: MinigameId) => {
    setOutcome(null);
    const plays = statsRef.current.games[game]?.plays ?? 0;
    setSession({ game, seed: Math.random().toString(36).slice(2, 10), startLocal: performance.now() + MINIGAME_LEAD_MS, plays });
  };

  return {
    portal,
    session,
    outcome,
    stats,
    remote,
    // Sin servidor el portal se sigue aquí, cada cuadro.
    trackLocal: (state: CoupleState) => {
      if (net || sessionRef.current) return;
      const next = trackPortal(portalRef.current, state.bodies);
      if (next !== portalRef.current) setPortal(next);
    },
    setReady: (seat: Seat, ready: boolean) => {
      if (net) {
        net.send({ type: 'gameReady', ready });
        return;
      }
      if (!portalRef.current.open) return;
      const next = withReady(portalRef.current, seat, ready);
      if (next.ready[0] && next.ready[1]) {
        setPortal(withReady(withReady(next, 0, false), 1, false));
        startLocal(next.game);
      } else {
        setPortal(next);
      }
    },
    select: (game: MinigameId) => {
      if (net) net.send({ type: 'portalSelect', game });
      else setPortal(withGame(portalRef.current, game));
    },
    report: (_seat: Seat, data: number[]) => {
      net?.send({ type: 'minigameProgress', data });
    },
    event: (_seat: Seat, data: number[]) => {
      net?.send({ type: 'minigameEvent', data });
    },
    stopped: () => stopped.current,
    finish: (seat: Seat, finish: MinigameFinish) => {
      finishes.current[seat] = finish;
      // Sin servidor, el corte lo da el primero que termina.
      if (!net && sessionRef.current && minigameById(sessionRef.current.game)?.endsOnFirstFinish) stopped.current = true;
      if (net) {
        net.send({ type: 'minigameFinish', finish });
        return;
      }
      if (!finishes.current[0] || !finishes.current[1] || !sessionRef.current) return;
      const result = decide([finishes.current[0], finishes.current[1]], minigameById(sessionRef.current.game)?.coop === true);
      setOutcome(result);
      setStats(recordOutcome(statsRef.current, sessionRef.current.game, result));
    },
    // Solo para probar sin servidor: empieza directo, sin caminar hasta el portal.
    startNow: (game: MinigameId) => {
      if (!net) startLocal(game);
    },
    exit: () => {
      setOutcome(null);
      setSession(null);
    },
  };
}
