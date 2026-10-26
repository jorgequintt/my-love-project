import { useEffect, useState, type CSSProperties, type ReactNode } from 'react';
import { MAIN_ROOM, NET_PRESETS, type NetPreset, type RoomSummary } from '@shared/protocol.ts';
import type { Connection, ConnectionStatus } from '../net/Connection';
import { serverHttpUrl } from '../net/server';
import { useConnection } from '../net/useConnection';
import { COLORS, ON_DARK, PALETTE, alpha } from './theme';

const OPEN_KEY = 'devPanelOpen';
const DEFAULT_ROOMS = [MAIN_ROOM, 'dev', 'prueba'];
const ROOMS_REFRESH_MS = 3000;
const RTT_REFRESH_MS = 1000;

export const STATUS_LABEL: Record<ConnectionStatus, string> = {
  connecting: 'conectando…',
  online: 'en línea',
  offline: 'sin conexión',
  unauthorized: 'sesión rechazada',
  replaced: 'abierta en otra pestaña',
};

function readOpen() {
  try {
    return localStorage.getItem(OPEN_KEY) === '1';
  } catch {
    return false;
  }
}

// Las herramientas que hicimos, cada una en su pestaña. El editor de poses guarda solo en desarrollo (npm run dev).
const TOOLS: [string, string][] = [
  ['Editor del jardín', '?editor'],
  ['Editor de poses del baile', '?modelos=pose'],
  ['Variantes del baile', '?modelos=baile'],
  ['Ojos de los chibis', '?modelos=ojos'],
  ['Ojos de los personajes', '?modelos=caras'],
  ['Personajes', '?modelos'],
  ['Chibis de los minijuegos', '?modelos=chibi'],
  ['Cara de él', '?modelos=el'],
  ['Cara de ella', '?modelos=ella'],
  ['Galería de assets', '?assets'],
];

function ToolsSection() {
  return (
    <Section title="Herramientas">
      <div style={tools}>
        {TOOLS.map(([label, href]) => (
          <a key={href} style={toolLink} href={href} target="_blank" rel="noreferrer">
            {label}
          </a>
        ))}
      </div>
    </Section>
  );
}

// Panel plegable de herramientas de desarrollo. Cada vista le pone sus propias secciones; al final, los enlaces a
// las herramientas.
export function DevPanel({ children }: { children: ReactNode }) {
  const [open, setOpen] = useState(readOpen);

  const toggleOpen = () => {
    setOpen(!open);
    try {
      localStorage.setItem(OPEN_KEY, open ? '0' : '1');
    } catch {
      // Sin almacenamiento el panel simplemente no recuerda su estado.
    }
  };

  return (
    <>
      <button style={toggleButton(open)} onClick={toggleOpen} aria-expanded={open}>
        {open ? '✕ Dev' : 'Dev'}
      </button>
      {open && (
        <div style={panel}>
          {children}
          <ToolsSection />
        </div>
      )}
    </>
  );
}

type NetSectionProps = { net: Connection; room: string; onRoom: (room: string) => void };

export function NetSection({ net, room, onRoom }: NetSectionProps) {
  useConnection(net);
  const [liveRooms, setLiveRooms] = useState<RoomSummary[]>([]);
  const [, setTick] = useState(0);

  // Se consultan las salas vivas, para ver dónde hay alguien esperando.
  useEffect(() => {
    let cancelled = false;
    const load = () =>
      fetch(serverHttpUrl('/rooms'))
        .then((response) => response.json() as Promise<RoomSummary[]>)
        .then((rooms) => !cancelled && setLiveRooms(rooms))
        .catch(() => !cancelled && setLiveRooms([]));
    void load();
    const timer = window.setInterval(load, ROOMS_REFRESH_MS);
    return () => {
      cancelled = true;
      window.clearInterval(timer);
    };
  }, []);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((tick) => tick + 1), RTT_REFRESH_MS);
    return () => window.clearInterval(timer);
  }, []);

  const partner = net.partner;
  const roomOptions = [...new Set([...DEFAULT_ROOMS, room, ...liveRooms.map((live) => live.id)])];

  return (
    <Section title="Red">
      <Row label="Sala">
        <select style={textInput} value={room} onChange={(e) => onRoom(e.target.value)}>
          {roomOptions.map((id) => {
            const live = liveRooms.find((entry) => entry.id === id);
            const people = live ? live.connected.filter(Boolean).length : 0;
            return <option key={id} value={id}>{`${id} (${people}/2)`}</option>;
          })}
        </select>
      </Row>
      <p style={note}>
        {STATUS_LABEL[net.status]}
        {net.status === 'online' &&
          ` · ${Math.round(net.rttMs)} ms · ${partner !== null && net.connected[partner] ? 'pareja conectada' : 'esperando a la pareja'}`}
      </p>
      <Row label="Simular red">
        <select style={textInput} value={net.netPreset} onChange={(e) => net.setNetPreset(e.target.value as NetPreset)}>
          {Object.entries(NET_PRESETS).map(([id, preset]) => (
            <option key={id} value={id}>
              {preset.label}
            </option>
          ))}
        </select>
      </Row>
    </Section>
  );
}

export function Section({ title, children }: { title: string; children: ReactNode }) {
  return (
    <section style={section}>
      <h3 style={sectionTitle}>{title}</h3>
      {children}
    </section>
  );
}

export function Row({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div style={row}>
      <span>{label}</span>
      {children}
    </div>
  );
}

export function Toggle({ label, on, onChange }: { label: string; on: boolean; onChange: (on: boolean) => void }) {
  return (
    <label style={row}>
      <span>{label}</span>
      <input type="checkbox" checked={on} onChange={(e) => onChange(e.target.checked)} style={checkbox} />
    </label>
  );
}

export function Segmented<T extends string | number>({ options, value, onChange }: { options: [string, T][]; value: T; onChange: (value: T) => void }) {
  return (
    <div style={segmented}>
      {options.map(([label, option]) => (
        <button key={String(option)} style={segment(option === value)} onClick={() => onChange(option)}>
          {label}
        </button>
      ))}
    </div>
  );
}

// Panel oscuro sobre la escena: acento vela y texto claro.
const ACCENT = COLORS.candle;
const TEXT = ON_DARK.text;

const toggleButton = (open: boolean): CSSProperties => ({
  position: 'fixed',
  top: 'max(12px, env(safe-area-inset-top))',
  left: 16,
  zIndex: 3,
  font: '600 13px system-ui, sans-serif',
  padding: '7px 12px',
  borderRadius: 8,
  border: `1px dashed ${ACCENT}`,
  background: open ? ACCENT : COLORS.overlay,
  color: open ? COLORS.onCandle : ACCENT,
});

const panel: CSSProperties = {
  position: 'fixed',
  top: 'calc(max(12px, env(safe-area-inset-top)) + 44px)',
  left: 16,
  zIndex: 3,
  width: 'min(300px, calc(100vw - 32px))',
  maxHeight: 'calc(100vh - 220px)',
  overflowY: 'auto',
  boxSizing: 'border-box',
  padding: '4px 12px 12px',
  borderRadius: 12,
  background: COLORS.panel,
  border: `1px solid ${alpha(PALETTE.candle, 0.35)}`,
  font: '13px system-ui, sans-serif',
  color: TEXT,
};

const tools: CSSProperties = { display: 'grid', gridTemplateColumns: 'minmax(0, 1fr) minmax(0, 1fr)', gap: 6 };
const toolLink: CSSProperties = {
  display: 'flex',
  alignItems: 'center',
  minHeight: 36,
  padding: '6px 8px',
  borderRadius: 8,
  border: `1px solid ${ON_DARK.muted}`,
  color: TEXT,
  textDecoration: 'none',
  fontSize: 12,
  lineHeight: 1.2,
};
const section: CSSProperties = { borderTop: `1px solid ${ON_DARK.line}`, paddingTop: 8, marginTop: 8 };
const sectionTitle: CSSProperties = { margin: '0 0 6px', font: '600 11px system-ui, sans-serif', letterSpacing: '0.08em', textTransform: 'uppercase', color: ACCENT };
const row: CSSProperties = { display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 12, minHeight: 32 };
export const note: CSSProperties = { margin: '4px 0 0', fontSize: 12, opacity: 0.65 };
const checkbox: CSSProperties = { width: 18, height: 18, accentColor: ACCENT };
const segmented: CSSProperties = { display: 'flex', borderRadius: 8, overflow: 'hidden', border: `1px solid ${ON_DARK.muted}` };
const textInput: CSSProperties = {
  width: 140,
  font: '13px system-ui, sans-serif',
  padding: '5px 8px',
  borderRadius: 6,
  border: `1px solid ${ON_DARK.muted}`,
  background: alpha(PALETTE.pink, 0.08),
  color: TEXT,
};

const segment = (active: boolean): CSSProperties => ({
  font: '600 12px system-ui, sans-serif',
  padding: '6px 10px',
  border: 'none',
  background: active ? TEXT : 'transparent',
  color: active ? COLORS.onCandle : TEXT,
});

export const actionButton = (active: boolean): CSSProperties => ({
  width: '100%',
  font: '600 13px system-ui, sans-serif',
  padding: '8px 12px',
  borderRadius: 8,
  border: `1px solid ${ACCENT}`,
  background: active ? ACCENT : 'transparent',
  color: active ? COLORS.onCandle : ACCENT,
});
