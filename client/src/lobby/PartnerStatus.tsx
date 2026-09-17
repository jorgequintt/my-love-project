import { useEffect, useState, type CSSProperties } from 'react';
import type { ClientReport } from '@shared/protocol.ts';
import type { Connection } from '../net/Connection';
import { describeBrowser, describeDevice } from '../session/deviceInfo';
import { COLORS, ON_DARK } from '../ui/theme';

// Sin reporte en este tiempo, su página probablemente está congelada (app en segundo plano, pantalla bloqueada).
const SILENT_AFTER_MS = 6000;

type Tone = 'ok' | 'warn' | 'bad' | 'plain';
type Line = [label: string, value: string, tone: Tone];

const AUDIO_LABEL: Record<ClientReport['audio'], [string, Tone]> = {
  locked: ['bloqueado (falta un toque)', 'warn'],
  suspended: ['suspendido', 'warn'],
  interrupted: ['interrumpido por el sistema', 'bad'],
  running: ['activo', 'ok'],
  closed: ['cerrado', 'bad'],
};

function useNow(intervalMs = 1000) {
  const [now, setNow] = useState(Date.now);
  useEffect(() => {
    const timer = window.setInterval(() => setNow(Date.now()), intervalMs);
    return () => window.clearInterval(timer);
  }, [intervalMs]);
  return now;
}

const ago = (ms: number) => (ms < 1500 ? 'ahora' : ms < 90_000 ? `hace ${Math.round(ms / 1000)} s` : `hace ${Math.round(ms / 60_000)} min`);

export function partnerReadiness(net: Connection) {
  const partner = net.partner;
  const connected = partner !== null && net.connected[partner];
  const stored = partner === null ? null : net.reports[partner];
  const report = stored?.report ?? null;
  return {
    connected,
    downloaded: report?.preload.done ?? false,
    audio: report?.audio === 'running',
    ready: report?.ready ?? false,
  };
}

// Lo que Él ve del teléfono de ella: conexión, descarga, audio y el aparato en sí.
// onDark: dentro del panel de desarrollo, que es oscuro.
export function PartnerStatus({ net, compact = false, onDark = false }: { net: Connection; compact?: boolean; onDark?: boolean }) {
  const now = useNow();
  const partner = net.partner;
  if (partner === null) return null;
  const connected = net.connected[partner];
  const stored = net.reports[partner];

  const lines: Line[] = [['Conexión', connected ? 'conectada' : 'desconectada', connected ? 'ok' : 'bad']];
  if (!stored) {
    lines.push(['Reporte', 'todavía no ha entrado', 'plain']);
    return <StatusLines lines={lines} onDark={onDark} />;
  }

  const { report } = stored;
  const age = now - stored.receivedAt;
  lines.push(['Señal', connected && age > SILENT_AFTER_MS ? `${ago(age)} · ¿app en segundo plano?` : ago(age), connected && age > SILENT_AFTER_MS ? 'bad' : 'plain']);
  if (!report.visible) lines.push(['Página', 'en segundo plano', 'bad']);
  lines.push(['Vista', report.view === 'lobby' ? 'sala de espera' : 'experiencia', 'plain']);
  const preload = report.preload;
  lines.push([
    'Descarga',
    preload.done ? 'completa' : preload.error ? `reintentando · ${preload.error}` : `${Math.round(preload.progress * 100)}% · ${preload.stage}`,
    preload.done ? 'ok' : preload.error ? 'bad' : 'warn',
  ]);
  const [audioText, audioTone] = AUDIO_LABEL[report.audio] ?? [report.audio, 'plain'];
  lines.push(['Audio', audioText, audioTone]);
  lines.push(['Lista', report.ready ? 'sí' : 'todavía no', report.ready ? 'ok' : 'warn']);
  lines.push(['Latencia', `${report.rttMs} ms`, report.rttMs > 800 ? 'warn' : 'plain']);
  if (report.fps !== null) lines.push(['FPS', String(report.fps), report.fps < 30 ? 'warn' : 'ok']);

  if (!compact) {
    const d = report.device;
    lines.push(['Teléfono', [describeDevice(d.userAgent), describeBrowser(d.userAgent)].filter(Boolean).join(' · '), 'plain']);
    lines.push(['Pantalla', `${d.screen} @${d.pixelRatio}x · ${report.orientation === 'portrait' ? 'vertical' : 'horizontal'}`, report.orientation === 'portrait' ? 'plain' : 'warn']);
    lines.push(['WebGL', d.webgl ? `${d.webgl} · ${d.gpu ?? '?'} · texturas ${d.maxTextureSize}` : 'no disponible', d.webgl ? 'plain' : 'bad']);
    if (d.cores || d.memoryGb) lines.push(['Hardware', [d.cores && `${d.cores} núcleos`, d.memoryGb && `${d.memoryGb} GB`].filter(Boolean).join(' · '), 'plain']);
    if (d.network) lines.push(['Red', d.network, 'plain']);
  }
  return <StatusLines lines={lines} onDark={onDark} />;
}

function StatusLines({ lines, onDark }: { lines: Line[]; onDark: boolean }) {
  const colors = onDark ? ON_DARK : COLORS;
  return (
    <dl style={list}>
      {lines.map(([label, value, tone]) => (
        <div key={label} style={row}>
          <dt style={{ ...term, color: colors.muted }}>{label}</dt>
          <dd style={{ ...definition, color: tone === 'plain' ? colors.text : colors[tone] }}>{value}</dd>
        </div>
      ))}
    </dl>
  );
}

const list: CSSProperties = { margin: 0, display: 'grid', gap: 3, fontSize: 13 };
const row: CSSProperties = { display: 'flex', gap: 10 };
const term: CSSProperties = { flex: '0 0 76px' };
const definition: CSSProperties = { margin: 0, flex: 1, minWidth: 0, overflowWrap: 'anywhere', fontVariantNumeric: 'tabular-nums' };
