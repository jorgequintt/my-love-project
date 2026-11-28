import { CottageGardenPlants, CottageGardenControls, type GardenSelection } from '../house/CottageGarden';
import { TogetherTargets } from '../couple/TogetherTargets';
import { JukeboxModel, useJukebox } from '../music/Jukebox';
import { FEATURES } from '@shared/features.ts';
import { Suspense, useEffect, useMemo, useRef, useState, useSyncExternalStore, type ReactNode } from 'react';
import { Canvas, useFrame } from '@react-three/fiber';
import { FABLE, PLACEHOLDER_SONG } from '@shared/dance.ts';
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
import { Presence } from '../ui/Presence';
import { DecorPanel } from '../house/DecorPanel';
import { HouseDecor } from '../house/HouseDecor';
import { Notes3D } from '../notes/Notes3D';
import { Finds3D } from '../finds/Finds3D';
import { GardenPlants, GardenUI } from '../house/Garden';
import { Summary } from '../keep/Summary';
import { MAIN_ROOM } from '@shared/protocol.ts';
import { FindsUI } from '../finds/FindsUI';
import { findSpots } from '../finds/finds';
import { worldCollision } from '@shared/world/world.ts';
import { NotesUI } from '../notes/NotesUI';
import type { KeepStore } from '../keep/store';
import { DevPanel, Section, Toggle, Row, Segmented, actionButton, note } from '../ui/DevPanel';
import { EmoteButtons, HandButton, Joystick } from '../ui/TouchControls';
import { Vignette } from '../ui/Vignette';
import { LiveAtmosphere } from '../world/atmosphere';
import { gladeLights } from '../world/gladeLights';
import { GamePortalMarker } from '../world/GamePortalMarker';
import { WorldScene } from '../world/WorldScene';
import { stressWorld } from '../world/stressWorld';
import { GoldenToast } from '../ui/GoldenToast';
import { dayClock } from '../world/dayClock';
import { Rain } from '../world/Rain';
import { Lanterns } from '../couple/Lanterns';
import { Ambience } from '../world/Ambience';
import { FIRE_AT, cottageRoom, toWorld } from '@shared/world/cottage.ts';
import { ReactiveForest } from './ReactiveForest';
import { CallEffects } from './CallEffects';
import { ExperienceChat } from './ExperienceChat';
import { QuickChat } from '../ui/QuickChat';
import { remoteLog } from '../net/remoteLog';
import { GladeAnimals } from './GladeAnimals';
import { FountainAnimals } from './FountainAnimals';
import { Critters, useHandLabel } from './Critters';
import { SeatControls } from '../ui/SeatControls';
import { GladeControls } from '../ui/GladeControls';
import { TogetherControls } from '../ui/TogetherControls';
import { ContextSlot } from '../ui/ContextActions';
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
  // Lo que queda (SC-40): la casita, las notitas, lo encontrado.
  keep?: KeepStore;
  // Secciones del panel que vienen de afuera: red, estado de ella, volver a la sala de espera.
  devSections?: ReactNode;
  // Solo Él: cierra la experiencia y regresa a los dos a la sala de espera.
  // La escena ya se dibujó con los personajes en su lugar: se puede levantar la cortina.
  onSceneReady?: () => void;
};

// ?estres (solo en desarrollo): el jardín cuatro veces más grande, para medir el culling (SC-101).
const STRESS = import.meta.env.DEV && new URLSearchParams(location.search).has('estres');

export function Experience({ keep, net, song, models, world, media, stats, devTools, devSections, onSceneReady }: Props) {
  if (import.meta.env.DEV) (window as unknown as { __keep?: KeepStore }).__keep = keep;
  const [gardenSelection, setGardenSelection] = useState<GardenSelection>(null);
  const input = useMemo(() => new InputState(), []);
  const seated = useSyncExternalStore(input.subscribeSeat, () => input.getSeatStatus().seated);
  const [controlled, setControlled] = useState<0 | 1>(net?.seat ?? 1);
  const [showSkeleton, setShowSkeleton] = useState(false);
  const [devHands, setDevHands] = useState<[boolean, boolean]>([false, false]);
  const [danceActive, setDanceActive] = useState(false);
  // «Mano», o «Agarrar» / «Soltar» / «Dárselo» con los animalitos.
  const handLabel = useHandLabel(net, 'Mano');
  // El baile del claro en curso (canción de verdad, pasos solos, textos y beso), o null.
  const [scene, setScene] = useState<DanceStartMessage | null>(null);
  const sceneRef = useRef(scene);
  sceneRef.current = scene;
  // Las horas del servidor pasadas al reloj de este teléfono (performance.now()).
  const sceneClock = useMemo(() => {
    if (!scene || !net) return null;
    const local = (serverTime: number) => performance.now() + (serverTime - net.serverNow());
    return { startsAt: local(scene.startsAt), kissAt: scene.kissAt === undefined ? null : local(scene.kissAt) };
  }, [scene, net]);
  // Lo que los animalitos del claro necesitan saber del baile.
  const gladeScene = useMemo(() => (scene && sceneClock ? { ...sceneClock, start: scene.start, style: scene.style } : null), [scene, sceneClock]);
  const beatRingRef = useRef<HTMLDivElement>(null);
  const atmosphere = useMemo(() => new LiveAtmosphere(world.atmosphere), [world]);
  const sceneWorld = useMemo(() => (STRESS ? stressWorld(world) : world), [world]);
  // La casita (SC-29): la primera del mundo.
  const house = world.objects.cottage?.[0] ?? null;
  // Los rincones donde el bosque esconde regalitos (SC-65).
  const spots = useMemo(() => findSpots(worldCollision(world)), [world]);
  if (import.meta.env.DEV) (window as unknown as { __atmosphere: LiveAtmosphere }).__atmosphere = atmosphere;
  const director = useMemo(() => new EventDirector(atmosphere, media, () => song.audioContext), [atmosphere, media, song]);
  const zones = useMemo(() => new ZoneTracker(), [world]);
  const games = useMinigames(net);
  // Jardín o minijuego: entre uno y otro baja la cortina, y sube cuando la escena nueva ya se dibujó.
  const target = games.session ? 'minigame' : 'world';
  const [shown, setShown] = useState<'world' | 'minigame'>(target);
  const [shownReady, setShownReady] = useState(false);
  const jukebox = useJukebox(song, net, danceActive || shown !== 'world', house ?? undefined);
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
  // Dónde está la pareja en cada cuadro (para los animalitos del paseo) y, sin servidor, qué zonas pisa.
  const coupleState = useRef<CoupleState | null>(null);
  const nightRamp = useRef<{ value: number; at: number } | null>(null);
  const onCoupleFrame = (state: CoupleState) => {
    coupleState.current = state;
    updateNight(state);
    if (net) return;
    for (const zone of zones.update(world.zones, state.bodies, state.holding)) director.play(zone);
    games.trackLocal(state);
  };
  /**
   * La noche y las estrellas. Después del baile del claro el jardín queda de noche (se va en 5 s, mientras todo vuelve
   * de la escena del baile); y caminando hacia la fuente también anochece, y las estrellas van apareciendo de a poco.
   */
  const fountain = world.objects['grand-fountain']?.[0] ?? null;
  // Las luces del claro empiezan apagadas en cada experiencia (si el baile tiene el momento de encenderlas).
  useEffect(() => {
    gladeLights.armed = true;
    gladeLights.start = null;
    gladeLights.resetOnStop = false;
    return () => {
      gladeLights.armed = false;
      gladeLights.start = null;
      gladeLights.alwaysOn = false;
    };
  }, []);
  const updateNight = (state: CoupleState) => {
    const now = performance.now();
    const danced = net?.night ? 1 : 0;
    // Ya bailaron: las luces del claro quedan encendidas toda la noche (también al recargar).
    gladeLights.alwaysOn = danced === 1;
    // Al entrar ya de noche (por ejemplo, al recargar), sin transición.
    const ramp = (nightRamp.current ??= { value: danced, at: now });
    ramp.value = danced > ramp.value ? Math.min(danced, ramp.value + (now - ramp.at) / NIGHT_FALL_MS) : danced;
    ramp.at = now;
    let approach = 0;
    if (fountain) {
      // Desde el medio de los dos; si el otro no está, desde uno mismo.
      const own = net?.seat ?? null;
      const partner = own === 0 ? 1 : own === 1 ? 0 : null;
      const alone = net !== null && own !== null && partner !== null && (net.solo || !net.connected[partner]);
      const [a, b] = alone && own !== null ? [state.bodies[own], state.bodies[own]] : state.bodies;
      const distance = Math.hypot((a.pos.x + b.pos.x) / 2 - fountain.x, (a.pos.z + b.pos.z) / 2 - fountain.z);
      const u = Math.min(1, Math.max(0, (STARS_FAR - distance) / (STARS_FAR - STARS_NEAR)));
      approach = u * u * (3 - 2 * u);
    }
    atmosphere.nightAmount = Math.max(ramp.value, approach);
    // El día del bosque (JU-40) y la lluvia (JU-41): de noche también hay estrellas (menos si llueve).
    const clock = dayClock();
    atmosphere.setDay(clock.weights, clock.rain);
    atmosphere.starsAmount = Math.max(approach, NIGHT_STARS * ramp.value, clock.weights.noche * 0.8 * (1 - clock.rain));
  };
  // Cuánto anocheció por el baile (no por acercarse a la fuente): la cámara de la caminata se va hacia el cielo.
  const afterDance = () => nightRamp.current?.value ?? 0;

  // Un reloj común a los dos teléfonos, en segundos.
  const sharedClock = useMemo(() => () => (net ? net.serverNow() : performance.now()) / 1000, [net]);
  const audioContext = useMemo(() => () => song.audioContext, [song]);
  // Los cuartos de la cabaña: bajo techo no llueve y los sonidos de afuera se oyen apagados.
  const rooms = useMemo(() => (world.objects.cottage ?? []).map(cottageRoom), [world]);
  // La fogata junto a la cabaña (JU-62).
  const fire = useMemo(() => {
    const house = world.objects.cottage?.[0];
    return house ? toWorld(house, FIRE_AT.x, FIRE_AT.z) : null;
  }, [world]);
  const seatSpots = useMemo(() => worldCollision(world).seats ?? [], [world]);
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
      const delay = (dance.startsAt - net.serverNow()) / 1000;
      song.start(delay, dance.zoneId ? FABLE : PLACEHOLDER_SONG);
      setDanceActive(true);
      // El claro: su línea de tiempo (textos, luz, luciérnagas) acompaña la canción desde el segundo 0.
      const zone = dance.zoneId ? world.zones.find((z) => z.id === dance.zoneId) : undefined;
      setScene(zone ? dance : null);
      if (zone) {
        director.play(zone, performance.now() + delay * 1000);
        // Todo se apaga menos ellos: menos luz y la niebla cerca, que se traga el bosque. Una luz cálida los sigue (Couple).
        const base = world.atmosphere;
        atmosphere.transition({ sunIntensity: base.sunIntensity * 0.3, ambientIntensity: base.ambientIntensity * 0.35, fogNear: 6, fogFar: 26 }, 12);
      }
    };
    const stopSong = () => {
      const wasScene = pendingDance?.zoneId || net.dance?.zoneId || sceneRef.current;
      pendingDance = null;
      song.stop(wasScene ? 3 : 0);
      setDanceActive(false);
      if (sceneRef.current) {
        // Todo vuelve a la normalidad, despacio.
        director.stopAll();
        atmosphere.restore(5);
      }
      setScene(null);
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
        case 'kiss':
          if (net.dance) setScene(net.dance);
          break;
      }
    });
    return () => {
      unsubscribe();
      song.stop();
    };
  }, [net, song, world, director, atmosphere]);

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
    remoteLog('escena lista');
    onSceneReady?.();
    setShownReady(true);
  };

  return (
    <>
      {shown === 'world' ? (
        <>
          <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 45, near: 0.1, far: 500 }} onCreated={({ gl }) => watchContext(gl.domElement)}>
            <WorldScene doc={sceneWorld} atmosphere={atmosphere} cull />
            <Rain rooms={rooms} />
            {net && !danceActive && <TogetherTargets onSeat={index => input.sit(index)} net={net} house={house} bed={world.objects.bed?.[0]} seats={seatSpots} />}
            {house && <JukeboxModel house={house} playing={jukebox.playing} onOpen={jukebox.open} />}
            <Ambience audio={audioContext} rooms={rooms} />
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
                onFrame={onCoupleFrame}
                danceConfig={scene ? FABLE : PLACEHOLDER_SONG}
                scene={sceneClock}
                danceActive={danceActive}
                showSkeleton={showSkeleton}
                beatRingRef={beatRingRef}
                afterDance={afterDance}
              />
              <SceneReady net={net} onReady={sceneReady} />
            </Suspense>
            <FountainAnimals world={world} couple={coupleState} clock={sharedClock} />
            {net && <Critters net={net} input={input} couple={coupleState} world={world} sounds={director.sounds} />}
            <ReactiveForest world={world} seat={net?.seat ?? null} />
            {keep && house && <HouseDecor house={house} keep={keep} />}
            {keep && <Finds3D keep={keep} spots={spots} />}
            {keep && <GardenPlants keep={keep} />}
            {keep && house && <CottageGardenPlants keep={keep} house={house} seat={net?.seat ?? controlled} net={net} selected={gardenSelection} onSelect={setGardenSelection} enabled={!scene && !danceActive && !seated} />}
            {FEATURES.farolitos && keep && <Lanterns keep={keep} net={net} />}
            {keep && net && net.seat !== null && <Notes3D keep={keep} seat={net.seat} mailbox={world.objects.mailbox?.[0] ?? null} />}
            <CallEffects sounds={director.sounds} own={net?.seat ?? null} />
            <GladeAnimals world={world} zone={world.zones.find((zone) => zone.trigger === 'dance')} scene={gladeScene} />
          </Canvas>
          <GoldenToast own={net?.seat ?? null} />
          <Vignette />
          <EventOverlay overlay={director.overlay} />
          {games.portal.open && !games.session && (
            <PortalPanel portal={games.portal} stats={games.stats} seats={localSeats} onReady={games.setReady} onSelect={games.select} />
          )}
          {!danceActive && !seated && <Joystick input={input} />}
          {!danceActive && <SeatControls net={net} seats={seatSpots} paired={!!net && !net.solo && net.connected[net.seat === 0 ? 1 : 0]} input={input} seat={net?.seat ?? controlled} />}
          {/* En el claro no hay nada que tocar: solo mirar y leer, hasta el beso. */}
          {!scene && <HandButton input={input} label={danceActive ? 'Bailar' : handLabel} ringRef={beatRingRef} />}
          {!scene && !danceActive && !seated && <EmoteButtons input={input} />}
          {net && <GladeControls net={net} world={world} danceActive={danceActive} />}
          <ContextSlot />
          {jukebox.controls}
          {net && <TogetherControls net={net} hidden={!!scene || danceActive || seated} busyElsewhere={!!scene || danceActive} bed={world.objects.bed?.[0] ?? null} fire={fire} seats={seatSpots} keep={keep} />}
          {net && !danceActive && <QuickChat net={net} />}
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
      {net && <Presence net={net} />}
      {FEATURES.decoration && keep && house && net && net.seat !== null && !danceActive && <DecorPanel house={house} keep={keep} seat={net.seat} />}
      {keep && net && net.seat !== null && !danceActive && <FindsUI keep={keep} seat={net.seat} spots={spots} world={world} />}
      {keep && house && <CottageGardenControls keep={keep} house={house} seat={net?.seat ?? controlled} net={net} selected={gardenSelection} onSelect={setGardenSelection} enabled={shown === 'world' && !scene && !danceActive && !seated} />}
      {keep && house && net && net.seat !== null && !danceActive && !seated && <GardenUI keep={keep} seat={net.seat} house={house} />}
      {keep && net && net.seat !== null && <Summary keep={keep} net={net} seat={net.seat} room={net.options.room ?? MAIN_ROOM} />}
      {keep && net && net.seat !== null && !danceActive && !seated && (
        <NotesUI keep={keep} seat={net.seat} mailbox={world.objects.mailbox?.[0] ?? null} chest={world.objects.chest?.[0] ?? null} />
      )}
      <Curtain visible={target !== shown || !shownReady} coverKey={target} onCovered={swapView} />
    </>
  );
}

// La noche después del baile: cuánto tarda en caer (lo mismo que tarda todo en volver de la escena del baile).
const NIGHT_FALL_MS = 5000;
// Las estrellas yendo hacia la fuente: empiezan a aparecer a esta distancia (m) y están todas aquí (frente al banco).
const STARS_FAR = 30;
const STARS_NEAR = 9;
// De noche, lejos de la fuente, se ven unas pocas.
const NIGHT_STARS = 0.3;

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

// La escena 3D creada, y si el teléfono se la quita (sin memoria) o se la devuelve: se le cuenta al servidor.
function watchContext(canvas: HTMLCanvasElement) {
  remoteLog('escena 3D creada');
  canvas.addEventListener('webglcontextlost', () => remoteLog('escena 3D perdida (sin memoria)'));
  canvas.addEventListener('webglcontextrestored', () => remoteLog('escena 3D recuperada'));
}

// Cuadros por segundo de la escena, promediados cada segundo, para el reporte que ve Él.
function FpsProbe({ stats }: { stats: ExperienceStats }) {
  const frames = useRef(0);
  const since = useRef(performance.now());
  useFrame(({ gl }) => {
    // En desarrollo: cuántos dibujos y triángulos cuesta cada cuadro (para medir el culling).
    if (import.meta.env.DEV) (window as unknown as { __render: unknown }).__render = { calls: gl.info.render.calls, triangles: gl.info.render.triangles };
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

// Fila de botones de arriba: Dev a la izquierda; quién está, al medio; el chat a la derecha.
const TOP_BAR = 'max(12px, env(safe-area-inset-top))';


