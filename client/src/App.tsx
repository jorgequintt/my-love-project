import { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { PLACEHOLDER_SONG } from '@shared/dance.ts';
import { DEFAULT_BODY_PARAMS, MAIN_ROOM } from '@shared/protocol.ts';
import { SongPlayer } from './couple/SongPlayer';
import type { ExperienceStats } from './experience/Experience';
import { HostExperienceSection } from './lobby/HostExperienceSection';
import { Lobby } from './lobby/Lobby';
import { Connection } from './net/Connection';
import { useConnection } from './net/useConnection';
import { loadSession, saveSession, type Session } from './session/auth';
import { LoginScreen } from './session/LoginScreen';
import { Preloader } from './session/preload';
import { useReporter } from './session/useReporter';
import { DevPanel, NetSection } from './ui/DevPanel';
import { Screen } from './ui/Screen';
import { primaryButton } from './ui/theme';

// ?offline: sin servidor ni contraseña, los dos personajes en este teclado. Solo para desarrollo.
const OFFLINE = new URLSearchParams(location.search).has('offline');

function roomFromUrl() {
  return new URLSearchParams(location.search).get('room') ?? MAIN_ROOM;
}

export function App() {
  const [session, setSession] = useState<Session | null>(loadSession);
  const song = useMemo(() => new SongPlayer(PLACEHOLDER_SONG), []);
  const preloader = useMemo(() => new Preloader(), []);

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

  // La sala de espera y el ingreso cargan primero; la escena y los modelos se descargan detrás.
  useEffect(() => {
    if (OFFLINE || session) void preloader.start();
  }, [preloader, session]);

  if (OFFLINE) return <OfflineExperience preloader={preloader} song={song} />;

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

function SessionView({ session, preloader, song, onLogout }: SessionProps) {
  const [room, setRoom] = useState(roomFromUrl);
  const net = useMemo(() => new Connection({ token: session.token, room, params: DEFAULT_BODY_PARAMS }), [session.token, room]);
  const stats = useMemo<ExperienceStats>(() => ({ fps: null }), []);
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

  const inExperience = net.phase === 'experience' && preload.done && preloader.module !== null && preloader.models !== null;
  useReporter({ net, preloader, song, stats, view: inExperience ? 'experience' : 'lobby', ready });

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

  if (inExperience) {
    const { Experience } = preloader.module!;
    return (
      <Experience
        net={net}
        song={song}
        models={preloader.models!}
        stats={stats}
        devTools={host}
        onClose={host ? () => net.send({ type: 'endExperience' }) : undefined}
        devSections={
          <>
            {netSection}
            <HostExperienceSection net={net} />
          </>
        }
      />
    );
  }

  return (
    <Lobby
      net={net}
      role={session.role}
      preloader={preloader}
      ready={ready}
      onReady={() => {
        song.unlock();
        setReady(true);
      }}
      onLogout={onLogout}
      devPanel={host ? <DevPanel>{netSection}</DevPanel> : undefined}
    />
  );
}

function OfflineExperience({ preloader, song }: { preloader: Preloader; song: SongPlayer }) {
  const preload = useSyncExternalStore(preloader.subscribe, preloader.getState);
  const stats = useMemo<ExperienceStats>(() => ({ fps: null }), []);
  if (!preload.done || !preloader.module || !preloader.models) {
    return <Screen style={{ justifyContent: 'center', alignItems: 'center' }}>{`Cargando ${Math.round(preload.progress * 100)}%`}</Screen>;
  }
  const { Experience } = preloader.module;
  return <Experience net={null} song={song} models={preloader.models} stats={stats} devTools />;
}
