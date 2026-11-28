import { Suspense, lazy, useEffect, useMemo, useState, useSyncExternalStore, type ReactNode } from 'react';
import { PLACEHOLDER_SONG } from '@shared/dance.ts';
import { DEFAULT_BODY_PARAMS, MAIN_ROOM } from '@shared/protocol.ts';
import { SongPlayer } from './couple/SongPlayer';
import type { ExperienceStats } from './experience/Experience';
import { HostExperienceSection } from './lobby/HostExperienceSection';
import { HostPanel } from './lobby/HostPanel';
import { KeepSection } from './keep/KeepSection';
import { KeepStore } from './keep/store';
import { setVoiceAuth, uploadPending } from './notes/voice';
import { Connection } from './net/Connection';
import { useConnection } from './net/useConnection';
import { loadSession, saveSession, type Session } from './session/auth';
import { LoginScreen } from './session/LoginScreen';
import { Preloader } from './session/preload';
import { useReporter } from './session/useReporter';
import { NetSection } from './ui/DevPanel';
import { Curtain } from './ui/Curtain';
import { LoadingChat } from './ui/LoadingChat';
import { remoteLog, setLogToken } from './net/remoteLog';
import { Screen } from './ui/Screen';
import { primaryButton } from './ui/theme';

// ?offline: sin servidor ni contraseña, los dos personajes en este teclado. Solo para desarrollo.
const OFFLINE = new URLSearchParams(location.search).has('offline');
// ?modelos: visor de los personajes, para trabajar en ellos. Solo para desarrollo.
const MODEL_VIEWER = new URLSearchParams(location.search).has('modelos');
const ModelViewer = lazy(() => import('./experience/ModelViewer').then((module) => ({ default: module.ModelViewer })));
// ?editor: el editor del jardín, solo para Él.
const EDITOR_MODE = new URLSearchParams(location.search).has('editor');
const Editor = lazy(() => import('./editor/Editor').then((module) => ({ default: module.Editor })));

// ?assets: galería de los assets del jardín. Solo para desarrollo.
const ASSET_GALLERY = new URLSearchParams(location.search).has('assets');
const AssetGallery = lazy(() => import('./garden/AssetGallery').then((module) => ({ default: module.AssetGallery })));

function roomFromUrl() {
  return new URLSearchParams(location.search).get('room') ?? MAIN_ROOM;
}

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const song = useMemo(() => new SongPlayer(PLACEHOLDER_SONG), []);
  const preloader = useMemo(() => new Preloader(), []);

  // La canción del claro, en cuanto termina de bajar.
  useEffect(
    () =>
      preloader.subscribe(() => {
        if (preloader.song) song.setTrack(preloader.song);
      }),
    [preloader, song],
  );

  // Cualquier toque reanuda el audio: la primera vez lo desbloquea, y después lo recupera si iOS lo interrumpió.
  useEffect(() => {
    const unlock = () => song.unlock();
    window.addEventListener('pointerdown', unlock);
    window.addEventListener('keydown', unlock);
    return () => {
      window.removeEventListener('pointerdown', unlock);
      window.removeEventListener('keydown', unlock);
    };
  }, [song]);

  // Con la sesión, el teléfono le puede contar al servidor qué le pasa (ver remoteLog).
  useEffect(() => setLogToken(session?.token ?? null), [session]);

  // Cada paso de la descarga y sus errores, para ver desde la computadora dónde se traba un teléfono.
  useEffect(() => {
    let last = '';
    return preloader.subscribe(() => {
      const { stage, error, done } = preloader.getState();
      const now = `${stage}${done ? ' (listo)' : ''}${error ? ` ✗ ${error}` : ''}`;
      if (now !== last) remoteLog(`descarga: ${now}`);
      last = now;
    });
  }, [preloader]);

  // La sala de espera y el ingreso cargan primero; la escena y los modelos se descargan detrás.
  useEffect(() => {
    if (OFFLINE) void preloader.start(null);
    else if (session) void preloader.start(session.token);
  }, [preloader, session]);

  if (ASSET_GALLERY) {
    return (
      <Suspense fallback={null}>
        <AssetGallery />
      </Suspense>
    );
  }
  if (MODEL_VIEWER) {
    return (
      <Suspense fallback={null}>
        <ModelViewer />
      </Suspense>
    );
  }
  if (OFFLINE) return <OfflineExperience preloader={preloader} song={song} />;

  if (EDITOR_MODE && session) {
    return (
      <EditorRoute
        session={session}
        song={song}
        preloader={preloader}
        onExit={() => {
          const url = new URL(location.href);
          url.searchParams.delete('editor');
          location.href = url.toString();
        }}
      />
    );
  }

  if (!session) {
    return (
      <LoginScreen
        onLogin={(next) => {
          saveSession(next);
          setSession(next);
        }}
      />
    );
  }

  const logout = () => {
    saveSession(null);
    setSession(null);
  };
  return <SessionView key={session.token} session={session} preloader={preloader} song={song} onLogout={logout} />;
}

type SessionProps = { session: Session; preloader: Preloader; song: SongPlayer; onLogout: () => void };

// 'loading': falta la bienvenida del servidor o la descarga. Sin sala de espera (SC-3): después, directo al jardín.
type View = 'loading' | 'experience';
const SOLO_AFTER_MS = 3000;

function SessionView({ session, preloader, song, onLogout }: SessionProps) {
  const [room, setRoom] = useState(roomFromUrl);
  const net = useMemo(
    () => new Connection({ token: session.token, room, params: DEFAULT_BODY_PARAMS, seat: session.role === 'el' ? 0 : 1 }),
    [session.token, room],
  );
  if (import.meta.env.DEV) (window as unknown as { __net: Connection }).__net = net;
  const stats = useMemo<ExperienceStats>(() => ({ fps: null }), []);
  // Lo que queda (SC-40): vive mientras dure la sesión en esta sala.
  const keep = useMemo(() => new KeepStore(room, session.role === 'el' ? 0 : 1, net), [room, session.role, net]);
  useEffect(() => keep.attach(), [keep]);
  // Notas de voz (SC-61): con esta sesión; lo grabado sin conexión se sube al volver.
  useEffect(() => {
    setVoiceAuth(session.token);
    return net.onMessage((message) => {
      if (message.type === 'welcome') void uploadPending();
    });
  }, [net, session.token]);
  if (import.meta.env.DEV) (window as unknown as { __keep: KeepStore }).__keep = keep;
  const [ready, setReady] = useState(false);
  const preload = useSyncExternalStore(preloader.subscribe, preloader.getState);
  useConnection(net);

  useEffect(() => {
    net.connect();
    return () => net.close();
  }, [net]);

  // La contraseña cambió o el token no sirve: de vuelta al ingreso.
  useEffect(() => {
    if (net.status === 'unauthorized') onLogout();
  }, [net.status, onLogout]);

  // La vista que corresponde según el servidor, y la que está en pantalla. Entre una y otra baja la cortina.
  const experienceLoaded = preload.done && preloader.module !== null && preloader.models !== null && preloader.world !== null;
  const [shown, setShown] = useState<View>('loading');
  // Ya dentro de la experiencia, una descarga de fondo (un mundo nuevo guardado en el editor) no la interrumpe.
  // Sin servidor después de unos segundos, se entra igual y se juega sola (SC-1, SC-10).
  const [gaveUp, setGaveUp] = useState(false);
  useEffect(() => {
    const timer = window.setTimeout(() => setGaveUp(true), SOLO_AFTER_MS);
    return () => window.clearTimeout(timer);
  }, []);
  const target: View = !net.welcomed && !gaveUp ? 'loading' : experienceLoaded || shown === 'experience' ? 'experience' : 'loading';
  const [sceneReady, setSceneReady] = useState(false);
  const curtainDown = target !== shown || shown === 'loading' || (shown === 'experience' && !sceneReady);
  // El mundo con que se entra queda fijo durante la experiencia, aunque Jorge guarde cambios en el editor.
  const [experienceWorld, setExperienceWorld] = useState(preloader.world);
  const swapView = () => {
    if (target === shown) return;
    setSceneReady(false);
    if (target === 'experience') setExperienceWorld(preloader.world);
    setShown(target);
  };

  // Jorge guardó cambios en el editor: se descarga el mundo nuevo (y sus fotos y sonidos) para la próxima vez.
  useEffect(
    () =>
      net.onMessage((message) => {
        const outdated = (message.type === 'welcome' ? message.worldRevision : message.type === 'worldChanged' ? message.revision : null) ?? null;
        if (outdated !== null && preloader.world && outdated !== preloader.world.revision) void preloader.refreshWorld();
        // Volvió la conexión: lo que no se pudo bajar sin ella.
        else if (message.type === 'welcome' && preloader.mediaMissing) void preloader.refreshWorld();
      }),
    [net, preloader],
  );
  // Lista en cuanto toca la pantalla (el audio queda desbloqueado con ese toque).
  useEffect(() => {
    const touched = () => setReady(true);
    window.addEventListener('pointerdown', touched, { once: true });
    return () => window.removeEventListener('pointerdown', touched);
  }, []);
  useReporter({ net, preloader, song, stats, view: shown === 'experience' ? 'experience' : 'lobby', ready });

  let curtainMessage: string | null = null;
  if (!net.welcomed && !gaveUp) curtainMessage = 'Entrando…';
  else if (target === 'loading') curtainMessage = `Ya casi empieza… ${Math.round(preload.progress * 100)}%`;
  else if (shown === 'experience' && !sceneReady) curtainMessage = 'Preparando el jardín…';

  // Si la cortina se queda abajo mucho rato, se cuenta en qué estado quedó.
  useEffect(() => {
    if (!curtainDown) return;
    const timer = window.setTimeout(
      () => remoteLog('cortina trabada', { shown, target, sceneReady, status: net.status, phase: net.phase, welcomed: net.welcomed, preload: preloader.getState() }),
      20_000,
    );
    return () => window.clearTimeout(timer);
  }, [curtainDown, shown, target, sceneReady, net, preloader]);

  if (net.status === 'replaced') {
    return (
      <Screen style={{ justifyContent: 'center', alignItems: 'center', gap: 16, paddingInline: 24, textAlign: 'center' }}>
        <p style={{ margin: 0 }}>Entraste desde otra pestaña o teléfono.</p>
        <button style={primaryButton()} onClick={() => net.connect()}>
          Continuar aquí
        </button>
      </Screen>
    );
  }

  const host = session.role === 'el';
  const changeRoom = (next: string) => {
    const url = new URL(location.href);
    if (next === MAIN_ROOM) url.searchParams.delete('room');
    else url.searchParams.set('room', next);
    history.replaceState(null, '', url);
    setRoom(next);
  };
  const netSection = host ? <NetSection net={net} room={room} onRoom={changeRoom} /> : null;

  let content: ReactNode = null;
  if (shown === 'experience') {
    const { Experience } = preloader.module!;
    content = (
      <Experience
        net={net}
        song={song}
        models={preloader.models!}
        world={experienceWorld ?? preloader.world!}
        keep={keep}
        media={preloader.media}
        stats={stats}
        devTools={host}
        onSceneReady={() => setSceneReady(true)}
        devSections={
          <>
            {/* El panel de anfitrión de Jorge, dentro del jardín (SC-3). */}
            <HostPanel net={net} />
            <KeepSection keep={keep} />
            {netSection}
            <HostExperienceSection net={net} />
          </>
        }
      />
    );
  }
  // La cortina ocupa siempre el mismo lugar del árbol: si se volviera a montar, perdería su fundido.
  return (
    <>
      {content}
      <Curtain visible={curtainDown} coverKey={target} onCovered={swapView} message={curtainMessage} />
      {/* Mientras se descarga (o se arma la escena), pueden escribirse. */}
      {curtainDown && net.welcomed && <LoadingChat net={net} />}
    </>
  );
}

// El editor necesita lo mismo que la experiencia (escena, personajes) más el mundo y sus archivos.
function EditorRoute({ session, song, preloader, onExit }: { session: Session; song: SongPlayer; preloader: Preloader; onExit: () => void }) {
  const preload = useSyncExternalStore(preloader.subscribe, preloader.getState);
  if (session.role !== 'el') {
    return <Screen style={{ justifyContent: 'center', alignItems: 'center', paddingInline: 24, textAlign: 'center' }}>El editor del jardín es de Él.</Screen>;
  }
  if (!preload.done || !preloader.module || !preloader.models || !preloader.world) {
    return <Screen style={{ justifyContent: 'center', alignItems: 'center' }}>{`Cargando el jardín ${Math.round(preload.progress * 100)}%`}</Screen>;
  }
  return (
    <Suspense fallback={null}>
      <Editor token={session.token} song={song} preloader={preloader} onExit={onExit} />
    </Suspense>
  );
}

function OfflineExperience({ preloader, song }: { preloader: Preloader; song: SongPlayer }) {
  const preload = useSyncExternalStore(preloader.subscribe, preloader.getState);
  const stats = useMemo<ExperienceStats>(() => ({ fps: null }), []);
  const [sceneReady, setSceneReady] = useState(false);
  const loaded = preload.done && preloader.module !== null && preloader.models !== null && preloader.world !== null;
  const Experience = loaded ? preloader.module!.Experience : null;
  return (
    <>
      {Experience && <Experience net={null} song={song} models={preloader.models!} world={preloader.world!} media={preloader.media} stats={stats} devTools onSceneReady={() => setSceneReady(true)} />}
      <Curtain visible={!sceneReady} message={`Cargando ${Math.round(preload.progress * 100)}%`} />
    </>
  );
}
