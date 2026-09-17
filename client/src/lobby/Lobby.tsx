import { useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { DISPLAY_NAMES, type Role } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import type { Preloader } from '../session/preload';
import { COLORS, SERIF, primaryButton, screen } from '../ui/theme';
import { Chat } from './Chat';
import { HostPanel } from './HostPanel';

type Props = {
  net: Connection;
  role: Role;
  preloader: Preloader;
  ready: boolean;
  onReady: () => void;
  onLogout: () => void;
  // Herramientas de desarrollo de Él, encima de todo.
  devPanel?: ReactNode;
};

export function Lobby({ net, role, preloader, ready, onReady, onLogout, devPanel }: Props) {
  const preload = useSyncExternalStore(preloader.subscribe, preloader.getState);
  const partner = net.partner;
  const partnerRole: Role = role === 'el' ? 'ella' : 'el';
  const partnerHere = partner !== null && net.connected[partner];
  const online = net.status === 'online';
  const launching = net.phase === 'experience';

  let presence: string;
  if (!online) presence = net.status === 'connecting' ? 'Conectando…' : 'Sin conexión, reintentando…';
  else presence = partnerHere ? `${DISPLAY_NAMES[partnerRole]} está aquí` : `${DISPLAY_NAMES[partnerRole]} aún no llega`;

  return (
    <div style={screen}>
      {devPanel}
      <header style={header}>
        <h1 style={title}>Sala de espera</h1>
        <p style={subtitle}>
          <span style={dot(online && partnerHere)} />
          {presence}
        </p>
        <button style={logout} onClick={onLogout}>
          Salir
        </button>
      </header>

      <section style={readiness}>
        {!preload.done ? (
          <>
            <div style={progressText}>
              <span>{launching ? 'Ya casi empieza…' : 'Preparando todo'}</span>
              <span>{`${Math.round(preload.progress * 100)}%`}</span>
            </div>
            <div style={track}>
              <div style={{ ...bar, transform: `scaleX(${preload.progress})` }} />
            </div>
            {preload.error && <p style={retry}>La conexión falló, volviendo a intentar…</p>}
          </>
        ) : ready ? (
          <p style={waiting}>{role === 'ella' ? 'Lista. Espera a que él empiece ♡' : 'Listo.'}</p>
        ) : (
          // El toque también desbloquea el audio: la música podrá sonar cuando empiece.
          <button style={{ ...primaryButton(), width: '100%' }} onClick={onReady}>
            {role === 'ella' ? 'Estoy lista' : 'Estoy listo'}
          </button>
        )}
      </section>

      {role === 'el' && <HostPanel net={net} />}

      <Chat messages={net.chat} seat={net.seat} canSend={online} onSend={(text) => net.send({ type: 'chat', text })} />
    </div>
  );
}

const header: CSSProperties = { position: 'relative', padding: '16px 16px 8px', textAlign: 'center' };
const title: CSSProperties = { margin: 0, font: `italic 26px ${SERIF}` };
const subtitle: CSSProperties = { margin: '4px 0 0', fontSize: 13, color: COLORS.muted, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 };
const dot = (on: boolean): CSSProperties => ({ width: 8, height: 8, borderRadius: '50%', background: on ? COLORS.ok : 'rgba(233, 223, 201, 0.3)' });
const logout: CSSProperties = { position: 'absolute', top: 16, right: 12, border: 'none', background: 'none', color: COLORS.muted, fontSize: 13, padding: 6 };
const readiness: CSSProperties = { margin: '8px 16px 12px' };
const progressText: CSSProperties = { display: 'flex', justifyContent: 'space-between', fontSize: 13, color: COLORS.muted, marginBottom: 6 };
const track: CSSProperties = { height: 6, borderRadius: 3, background: COLORS.surface, overflow: 'hidden' };
const bar: CSSProperties = { height: '100%', background: COLORS.accent, transformOrigin: 'left', transition: 'transform 0.3s ease' };
const retry: CSSProperties = { margin: '6px 0 0', fontSize: 12, color: COLORS.warn };
const waiting: CSSProperties = { margin: 0, textAlign: 'center', font: `italic 17px ${SERIF}`, color: COLORS.text };
