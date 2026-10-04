import { Suspense, useEffect, useMemo, useRef, useState, type CSSProperties, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { PLACEHOLDER_SONG } from '@shared/dance.ts';
import { MINIGAMES } from '@shared/minigames/catalog.ts';
import type { DanceStartMessage, Seat } from '@shared/protocol.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import { ZoneTracker } from '@shared/world/world.ts';
import type { CoupleState } from '@shared/simulation.ts';
import { Couple } from '../couple/Couple';
import { InputState } from '../couple/input';
import type { SongPlayer } from '../couple/SongPlayer';
import type { Connection } from '../net/Connection';
import { EventDirector } from '../events/director';
import { EffectsLayer, EventOverlay } from '../events/EventOverlay';
import type { MediaCache, ModelUrls } from '../session/preload';
import { MinigameHost } from '../minigames/MinigameHost';
import { useMinigames } from '../minigames/useMinigames';
import { Curtain } from '../ui/Curtain';
import { DevPanel, Section, Toggle, Row, Segmented, actionButton, note } from '../ui/DevPanel';
import { HandButton, Joystick } from '../ui/TouchControls';
import { COLORS } from '../ui/theme';
import { Vignette } from '../ui/Vignette';
import { LiveAtmosphere } from '../world/atmosphere';
import { GamePortalMarker } from '../world/GamePortalMarker';
import { WorldScene } from '../world/WorldScene';
import { ExperienceChat } from './ExperienceChat';
import { PortalPanel } from './PortalPanel';
import { CANVAS_COLOR } from './BaseScene';

export type ExperienceStats = { fps: number | null };

type Props = {
  net: Connection | null;
  song: SongPlayer;
  models: ModelUrls;
  world: WorldDoc;
  media: MediaCache;
  stats: ExperienceStats;
  // Él (o el modo sin servidor) tiene las herramientas de desarrollo.
  devTools: boolean;
  // Secciones del panel que vienen de afuera: red, estado de ella, volver a la sala de espera.
  devSections?: ReactNode;
  // Solo Él: cierra la experiencia y regresa a los dos a la sala de espera.
  onClose?: () => void;
  // La escena ya se dibujó con los personajes en su lugar: se puede levantar la cortina.
  onSceneReady?: () => void;
};

export function Experience({ net, song, models, world, media, stats, devTools, devSections, onClose, onSceneReady }: Props) {
  const input = useMemo(() => new InputState(), []);
  const [controlled, setControlled] = useState<0 | 1>(net?.seat ?? 1);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [devHands, setDevHands] = useState<[boolean, boolean]>([false, false]);
  const [danceActive, setDanceActive] = useState(false);
  const beatRingRef = useRef<HTMLDivElement>(null);
  const atmosphere = useMemo(() => new LiveAtmosphere(world.atmosphere), [world]);
  const director = useMemo(() => new EventDirector(atmosphere, media, () => song.audioContext), [atmosphere, media, song]);
  const zones = useMemo(() => new ZoneTracker(), [world]);
  const games = useMinigames(net);
  // Jardín o minijuego: entre uno y otro baja la cortina, y sube cuando la escena nueva ya se dibujó.
  const target = games.session ? 'minigame' : 'world';
  const [shown, setShown] = useState<'world' | 'minigame'>(target);
  const [shownReady, setShownReady] = useState(false);
  const swapView = () => {
    if (target === shown) return;
    setShownReady(false);
    setShown(target);
  };

  // Eventos de las zonas. En red los decide el servidor, con la hora de inicio para que empiecen a la vez;
  // sin servidor se detectan aquí, cada cuadro.
  useEffect(() => {
    director.sounds.prepare();
    if (!net) return () => director.stopAll();
    const unsubscribe = net.onMessage((message) => {
      if (message.type !== 'zone') return;
      const zone = world.zones.find((z) => z.id === message.zoneId);
      if (zone) director.play(zone, performance.now() + (message.startsAt - net.serverNow()));
    });
    return () => {
      unsubscribe();
      director.stopAll();
    };
  }, [director, net, world]);
  const detectZones = net
    ? undefined
    : (state: CoupleState) => {
        for (const zone of zones.update(world.zones, state.bodies, state.holding)) director.play(zone);
        games.trackLocal(state);
      };

  const audioContext = useMemo(() => () => song.audioContext, [song]);
  const localSeats = useMemo<readonly Seat[]>(() => (net ? (net.seat !== null ? [net.seat] : []) : [0, 1]), [net, net?.seat]);

  const toggleDance = () => {
    song.unlock();
    if (net) {
      net.send({ type: danceActive ? 'stopDance' : 'startDance' });
      return;
    }
    if (danceActive) song.stop();
    else song.start();
    setDanceActive(!danceActive);
  };

  useEffect(() => {
    if (!net) return;
    let pendingDance: DanceStartMessage | null = null;

    // La canción arranca a la hora del servidor que agendó el baile, o desde donde va si llegamos tarde.
    const startSong = (dance: DanceStartMessage) => {
      if (!net.clockReady) {
        pendingDance = dance;
        return;
      }
      pendingDance = null;
      song.start((dance.startsAt - net.serverNow()) / 1000);
      setDanceActive(true);
    };
    const stopSong = () => {
      pendingDance = null;
      song.stop();
      setDanceActive(false);
    };

    // Si el baile ya estaba en curso al entrar (por ejemplo, tras recargar), se retoma.
    if (net.dance) startSong(net.dance);

    const unsubscribe = net.onMessage((message) => {
      switch (message.type) {
        case 'welcome':
          if (message.dance) startSong(message.dance);
          else stopSong();
          break;
        case 'pong':
          if (pendingDance) startSong(pendingDance);
          break;
        case 'danceStart':
          startSong(message);
          break;
        case 'danceStop':
          stopSong();
          break;
      }
    });
    return () => {
      unsubscribe();
      song.stop();
    };
  }, [net, song]);

  useEffect(() => input.attach(), [input]);
  useEffect(() => {
    input.touchTarget = controlled;
  }, [input, controlled]);
  useEffect(() => {
    input.devHands = devHands;
  }, [input, devHands]);

  const toggleDevHand = (index: 0 | 1) => {
    const fixing = !devHands[index];
    // Fixing a hand means someone else is walking, so hand the touch controls to the other character.
    if (!net && fixing && controlled === index) setControlled(index === 0 ? 1 : 0);
    setDevHands(index === 0 ? [fixing, devHands[1]] : [devHands[0], fixing]);
  };

  // En línea cada cliente es una sola persona: solo tiene sentido fijar la propia mano.
  const handSeats = net ? [net.seat ?? 0] : ([0, 1] as const);

  // Al recargar a mitad de un minijuego se entra directo a él: también es la primera escena, y la app
  // espera este aviso para quitar su pantalla de carga.
  const sceneReady = () => {
    onSceneReady?.();
    setShownReady(true);
  };

  return (
    <>
      {shown === 'world' ? (
        <>
          <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 45, near: 0.1, far: 500 }}>
            <WorldScene doc={world} atmosphere={atmosphere} />
            <GamePortalMarker />
            <EffectsLayer effects={director.effects} />
            <FpsProbe stats={stats} />
            <Suspense fallback={null}>
              <Couple
                net={net}
                input={input}
                song={song}
                models={models}
                world={world}
                onFrame={detectZones}
                danceConfig={PLACEHOLDER_SONG}
                danceActive={danceActive}
                showSkeleton={showSkeleton}
                beatRingRef={beatRingRef}
              />
              <SceneReady net={net} onReady={sceneReady} />
            </Suspense>
          </Canvas>
          <Vignette />
          <EventOverlay overlay={director.overlay} />
          {games.portal.open && !games.session && (
            <PortalPanel portal={games.portal} stats={games.stats} seats={localSeats} onReady={games.setReady} onSelect={games.select} />
          )}
          {!danceActive && <Joystick input={input} />}
          <HandButton input={input} label={danceActive ? 'Bailar' : 'Mano'} ringRef={beatRingRef} />
        </>
      ) : (
        games.session && (
          <MinigameHost
            session={games.session}
            local={localSeats}
            models={models}
            remote={games.remote}
            outcome={games.outcome}
            stats={games.stats}
            onReport={games.report}
            onEvent={games.event}
            onFinish={games.finish}
            stopped={games.stopped}
            audio={audioContext}
            onSceneReady={sceneReady}
            onExit={games.exit}
          />
        )
      )}

      {devTools && (
        <DevPanel>
          {devSections}
          <Section title="Control">
            {!net && (
              <Row label="Controlas">
                <Segmented options={[['Él', 0], ['Ella', 1]]} value={controlled} onChange={setControlled} />
              </Row>
            )}
            <p style={note}>
              {danceActive
                ? `Toca en el primer tiempo de cada compás. ${net ? 'E o Enter' : 'Él: E · Ella: Enter'}`
                : `Teclado. ${net ? 'WASD o flechas + E o Enter' : 'Él: WASD + E · Ella: flechas + Enter'}`}
            </p>
            <Toggle label="Esqueleto" on={showSkeleton} onChange={setShowSkeleton} />
          </Section>
          <Section title={danceActive ? 'Automático' : 'Mano'}>
            {handSeats.map((seat) => (
              <Toggle
                key={seat}
                label={danceActive ? (seat === 0 ? 'Él baila solo' : 'Ella baila sola') : seat === 0 ? 'Fijar mano de Él' : 'Fijar mano de Ella'}
                on={devHands[seat]}
                onChange={() => toggleDevHand(seat)}
              />
            ))}
          </Section>
          <Section title="Baile">
            <button style={actionButton(danceActive)} onClick={toggleDance}>
              {danceActive ? 'Terminar baile' : 'Empezar baile'}
            </button>
          </Section>
          {!net && (
            <Section title="Minijuegos">
              {MINIGAMES.map((game) => (
                <button key={game.id} style={actionButton(false)} onClick={() => games.startNow(game.id)} disabled={games.session !== null}>
                  {game.name}
                </button>
              ))}
            </Section>
          )}
        </DevPanel>
      )}

      {net && <ExperienceChat net={net} top={TOP_BAR} />}
      {onClose && <CloseButton onClose={onClose} />}
      <Curtain visible={target !== shown || !shownReady} coverKey={target} onCovered={swapView} />
    </>
  );
}

// Primeros cuadros para compilar shaders y asentar la cámara.
const READY_FRAMES = 3;
// Si el servidor tarda (red de Cuba), no se espera más que esto para mostrar la escena.
const READY_TIMEOUT_MS = 2500;

// Está dentro del mismo Suspense que los personajes: solo cuenta cuadros cuando ya se cargaron.
// En red espera además el primer snapshot, para no mostrar a la pareja saltando a su posición real.
function SceneReady({ net, onReady }: { net: Connection | null; onReady: () => void }) {
  const mountedAt = useRef(performance.now());
  const frames = useRef(0);
  const done = useRef(false);
  useFrame(() => {
    if (done.current) return;
    frames.current++;
    const synced = !net || net.snapshotReceivedAt > mountedAt.current;
    if ((frames.current >= READY_FRAMES && synced) || performance.now() - mountedAt.current > READY_TIMEOUT_MS) {
      done.current = true;
      onReady();
    }
  });
  return null;
}

// Cuadros por segundo de la escena, promediados cada segundo, para el reporte que ve Él.
function FpsProbe({ stats }: { stats: ExperienceStats }) {
  const frames = useRef(0);
  const since = useRef(performance.now());
  useFrame(() => {
    frames.current++;
    const now = performance.now();
    if (now - since.current >= 1000) {
      stats.fps = Math.round((frames.current * 1000) / (now - since.current));
      frames.current = 0;
      since.current = now;
    }
  });
  useEffect(
    () => () => {
      stats.fps = null;
    },
    [stats],
  );
  return null;
}

const CONFIRM_MS = 3000;
// Fila de botones de arriba: Dev a la izquierda; chat y Cerrar a la derecha.
const TOP_BAR = 'max(12px, env(safe-area-inset-top))';

// Dos toques para cerrar: un toque accidental no debe sacar a los dos de la experiencia.
function CloseButton({ onClose }: { onClose: () => void }) {
  const [confirming, setConfirming] = useState(false);
  useEffect(() => {
    if (!confirming) return;
    const timer = window.setTimeout(() => setConfirming(false), CONFIRM_MS);
    return () => window.clearTimeout(timer);
  }, [confirming]);

  return (
    <button style={closeButton(confirming)} onClick={() => (confirming ? onClose() : setConfirming(true))}>
      {confirming ? 'Toca otra vez para cerrar' : 'Cerrar'}
    </button>
  );
}

const closeButton = (confirming: boolean): CSSProperties => ({
  position: 'fixed',
  top: TOP_BAR,
  // A la izquierda del botón del chat.
  right: 16 + 38 + 8,
  zIndex: 3,
  height: 34,
  font: '600 13px system-ui, sans-serif',
  padding: '7px 12px',
  borderRadius: 8,
  border: `1px solid ${COLORS.overlayLine}`,
  background: confirming ? COLORS.candle : COLORS.overlay,
  color: confirming ? COLORS.onCandle : COLORS.overlayText,
});
