import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties, type ReactNode } from 'react';
import { DISPLAY_NAMES, type Seat } from '@shared/protocol.ts';
import type { Item } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import type { KeepStore } from '../keep/store';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { useContextAction } from '../ui/ContextActions';
import { NOTES, allNotes, collectedNotes, LETTER_TITLES, lettersBy, lettersFor, worldNotes, type Letter, type Note } from './notes';
import { MAX_SECONDS, playVoice, startRecording, stopVoice, type Recording } from './voice';

/**
 * Notitas, cofre y buzón (SC-24, SC-26 a SC-28, SC-27a, SC-27b, SC-60, SC-61). Un botón «Notita» para dejar una donde
 * uno está; cerca de una notita, del buzón o del cofre aparece un solo botón para abrirlo; y una hoja abajo para
 * escribir (con voz, si se quiere), leer y ver lo guardado.
 */
type Sheet =
  | { kind: 'write-note' }
  | { kind: 'write-letter' }
  | { kind: 'note'; key: string }
  | { kind: 'letter'; key: string }
  | { kind: 'chest' }
  | { kind: 'mailbox' };

const NEAR_NOTE = 1.6;
const NEAR_THING = 2;
const nameOf = (seat: Seat) => DISPLAY_NAMES[seat === 0 ? 'el' : 'ella'];

export function NotesUI({ keep, seat, mailbox, chest }: { keep: KeepStore; seat: Seat; mailbox: Item | null; chest: Item | null }) {
  useSyncExternalStore(keep.subscribe, keep.getVersion);
  const [sheet, setSheet] = useState<Sheet | null>(null);
  const [near, setNear] = useState<{ kind: 'note' | 'own-note' | 'mailbox' | 'chest'; key?: string; x: number; z: number } | null>(null);

  // Qué hay cerca, unas veces por segundo.
  useEffect(() => {
    const timer = window.setInterval(() => {
      const x = coupleView.x[seat];
      const z = coupleView.z[seat];
      let best: { kind: 'note' | 'own-note' | 'mailbox' | 'chest'; key?: string; x: number; z: number; d: number } | null = null;
      for (const note of worldNotes(keep)) {
        const d = Math.hypot(note.x - x, note.z - z);
        if (d < NEAR_NOTE && (!best || d < best.d)) best = { kind: note.by === seat ? 'own-note' : 'note', key: note.key, x: note.x, z: note.z, d };
      }
      for (const [kind, item] of [['mailbox', mailbox], ['chest', NOTES ? chest : null]] as const) {
        if (!item) continue;
        const d = Math.hypot(item.x - x, item.z - z);
        if (d < NEAR_THING && (!best || d < best.d)) best = { kind, x: item.x, z: item.z, d };
      }
      const next = best;
      setNear(now => now?.kind === next?.kind && now?.key === next?.key && now?.x === next?.x && now?.z === next?.z ? now : next);
    }, 250);
    return () => window.clearInterval(timer);
  }, [keep, seat, mailbox, chest]);

  const close = () => {
    stopVoice();
    setSheet(null);
  };

  const unread = lettersFor(keep, seat).filter((letter) => !letter.opened).length;
  const openNear = () => {
    if (!near) return;
    if (near.kind === 'note' && near.key) {
      // Leerla es recogerla: sale del mundo y queda en el cofre (SC-27b).
      keep.set('notita', near.key, { recogida: true, recogidaAt: Date.now() });
      setSheet({ kind: 'note', key: near.key });
    } else if (near.kind === 'own-note' && near.key) setSheet({ kind: 'note', key: near.key });
    else if (near.kind === 'mailbox') setSheet({ kind: 'mailbox' });
    else if (near.kind === 'chest') setSheet({ kind: 'chest' });
  };
  // Lo de cerca (leer una notita, el buzón, el cofre) sale en el lugar de las acciones (ContextActions).
  const nearIcon = !near ? '' : near.kind === 'note' ? '💌' : near.kind === 'own-note' ? '📝' : near.kind === 'mailbox' ? '📬' : '🧰';
  const nearLabel = !near ? null : near.kind === 'note' ? 'Leer la notita' : near.kind === 'own-note' ? 'Tu notita' : near.kind === 'mailbox' ? (unread > 0 ? `Buzón (${unread})` : 'Buzón') : 'El cofre';

  useContextAction(!sheet && nearLabel ? { id: 'cerca', icon: nearIcon, label: nearLabel, priority: 4, distance: () => near ? Math.hypot(near.x - coupleView.x[seat], near.z - coupleView.z[seat]) : Infinity, run: openNear } : null);

  return (
    <>
      {NOTES && !sheet && (
        <button style={noteButton} data-juntos-hide onPointerDown={(e) => e.stopPropagation()} onClick={() => setSheet({ kind: 'write-note' })}>
          Notita
        </button>
      )}

      {sheet && (
        <div style={sheetStyle} onPointerDown={(e) => e.stopPropagation()}>
          <div style={header}>
            <strong style={{ flex: 1 }}>{sheetTitle(sheet)}</strong>
            <button style={closeButton} aria-label="Cerrar" onClick={close}>
              ✕
            </button>
          </div>
          {sheet.kind === 'write-note' && (
            <WriteForm
              placeholder="Escríbele algo bonito…"
              saveLabel="Dejarla aquí"
              onSave={(text, voice) => {
                const x = coupleView.x[seat] + Math.sin(coupleView.yaw[seat]) * 0.7;
                const z = coupleView.z[seat] + Math.cos(coupleView.yaw[seat]) * 0.7;
                keep.set('notita', keep.newKey('n'), { texto: text, ...(voice ? { voz: voice } : {}), x: round(x), z: round(z) });
                close();
              }}
            />
          )}
          {sheet.kind === 'write-letter' && (
            <WriteForm
              titles={LETTER_TITLES}
              placeholder="Tu carta…"
              saveLabel="Dejarla en el buzón"
              onSave={(text, voice, title) => {
                keep.set('carta', keep.newKey('c'), { titulo: title ?? LETTER_TITLES[0], texto: text, ...(voice ? { voz: voice } : {}) });
                setSheet({ kind: 'mailbox' });
              }}
            />
          )}
          {sheet.kind === 'note' && <NoteCard note={allNotes(keep).find((n) => n.key === sheet.key) ?? null} seat={seat} onDelete={(key) => (keep.remove('notita', key), close())} />}
          {sheet.kind === 'letter' && <LetterCard letter={[...lettersFor(keep, seat), ...lettersBy(keep, seat)].find((l) => l.key === sheet.key) ?? null} seat={seat} onDelete={(key) => (keep.remove('carta', key), setSheet({ kind: 'mailbox' }))} />}
          {sheet.kind === 'chest' && <ChestList notes={collectedNotes(keep)} onOpen={(key) => setSheet({ kind: 'note', key })} />}
          {sheet.kind === 'mailbox' && (
            <div style={body}>
              {lettersFor(keep, seat).length === 0 && <p style={note}>Todavía no hay cartas para ti.</p>}
              {lettersFor(keep, seat).map((letter) => (
                <button
                  key={letter.key}
                  style={listItem(!letter.opened)}
                  onClick={() => {
                    if (!letter.opened) keep.set('carta', letter.key, { abierta: true });
                    setSheet({ kind: 'letter', key: letter.key });
                  }}
                >
                  {letter.opened ? '' : '● '}
                  {letter.title}
                </button>
              ))}
              <button style={primary} onClick={() => setSheet({ kind: 'write-letter' })}>
                Escribirle una carta
              </button>
              {lettersBy(keep, seat).length > 0 && <p style={note}>Las que escribiste</p>}
              {lettersBy(keep, seat).map((letter) => (
                <button key={letter.key} style={listItem(false)} onClick={() => setSheet({ kind: 'letter', key: letter.key })}>
                  {letter.title}
                  {letter.opened ? ' · la abrió ♡' : ''}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
    </>
  );
}

function sheetTitle(sheet: Sheet) {
  switch (sheet.kind) {
    case 'write-note':
      return 'Una notita aquí';
    case 'write-letter':
      return 'Una carta para el buzón';
    case 'note':
      return 'Notita';
    case 'letter':
      return 'Carta';
    case 'chest':
      return 'El cofre de las notitas';
    case 'mailbox':
      return 'El buzón';
  }
}

// Escribir (y si se quiere, grabar la voz): el botón de guardar se activa con texto o con voz.
function WriteForm({ titles, placeholder, saveLabel, onSave }: { titles?: string[]; placeholder: string; saveLabel: string; onSave: (text: string, voice: string | null, title?: string) => void }) {
  const [text, setText] = useState('');
  const [title, setTitle] = useState(titles?.[0]);
  const [voice, setVoice] = useState<string | null>(null);
  const [seconds, setSeconds] = useState<number | null>(null);
  const [error, setError] = useState<string | null>(null);
  const recording = useRef<Recording | null>(null);

  useEffect(() => () => recording.current?.cancel(), []);
  useEffect(() => {
    if (seconds === null) return;
    const timer = window.setTimeout(() => setSeconds((s) => (s === null ? null : s + 1)), 1000);
    if (seconds >= MAX_SECONDS) void stop();
    return () => window.clearTimeout(timer);
  });

  const start = async () => {
    setError(null);
    try {
      recording.current = await startRecording();
      setSeconds(0);
    } catch {
      setError('No se pudo usar el micrófono.');
    }
  };
  const stop = async () => {
    const done = await recording.current?.stop();
    recording.current = null;
    setSeconds(null);
    if (done) setVoice(done.id);
  };

  return (
    <div style={body}>
      {titles && (
        <div style={chips}>
          {titles.map((t) => (
            <button key={t} style={chip(t === title)} onClick={() => setTitle(t)}>
              {t}
            </button>
          ))}
        </div>
      )}
      <textarea style={textarea} value={text} maxLength={600} placeholder={placeholder} onChange={(e) => setText(e.target.value)} rows={4} />
      <div style={chips}>
        {seconds !== null ? (
          <button style={recordButton(true)} onClick={() => void stop()}>
            ■ Parar ({seconds} s)
          </button>
        ) : (
          <button style={recordButton(false)} onClick={() => void start()}>
            {voice ? '● Grabar de nuevo' : '● Grabar mi voz'}
          </button>
        )}
        {voice && seconds === null && (
          <button style={chip(false)} onClick={() => void playVoice(voice)}>
            ▶ Escuchar
          </button>
        )}
      </div>
      {error && <p style={note}>{error}</p>}
      <button style={primary} disabled={!text.trim() && !voice} onClick={() => onSave(text.trim(), voice, title)}>
        {saveLabel}
      </button>
    </div>
  );
}

function Card({ from, title, text, voice, children }: { from: string; title?: string; text: string; voice: string | null; children?: ReactNode }) {
  const [state, setState] = useState<'idle' | 'playing' | 'missing'>('idle');
  return (
    <div style={body}>
      <div style={paper}>
        {title && <div style={{ fontWeight: 700, marginBottom: 6 }}>{title}</div>}
        {text && <div style={{ whiteSpace: 'pre-wrap' }}>{text}</div>}
        <div style={{ marginTop: 8, opacity: 0.7, fontSize: 12 }}>{from}</div>
      </div>
      {voice && (
        <button
          style={chip(state === 'playing')}
          onClick={async () => {
            setState('playing');
            const ok = await playVoice(voice, () => setState('idle'));
            if (!ok) setState('missing');
          }}
        >
          {state === 'missing' ? 'La voz llega cuando haya conexión' : state === 'playing' ? '♪ Sonando…' : '▶ Escuchar su voz'}
        </button>
      )}
      {children}
    </div>
  );
}

function NoteCard({ note, seat, onDelete }: { note: Note | null; seat: Seat; onDelete: (key: string) => void }) {
  if (!note) return <p style={note_}>Esta notita ya no está.</p>;
  return (
    <Card from={`De ${nameOf(note.by)} · ${dateOf(note.at)}`} text={note.text} voice={note.voice}>
      {/* Solo quien la escribió la puede borrar (SC-27b). */}
      {note.by === seat && (
        <button style={dangerButton} onClick={() => onDelete(note.key)}>
          Borrarla
        </button>
      )}
    </Card>
  );
}

function LetterCard({ letter, seat, onDelete }: { letter: Letter | null; seat: Seat; onDelete: (key: string) => void }) {
  if (!letter) return <p style={note_}>Esta carta ya no está.</p>;
  return (
    <Card from={`De ${nameOf(letter.by)} · ${dateOf(letter.at)}`} title={letter.title} text={letter.text} voice={letter.voice}>
      {letter.by === seat && (
        <button style={dangerButton} onClick={() => onDelete(letter.key)}>
          Borrarla
        </button>
      )}
    </Card>
  );
}

function ChestList({ notes, onOpen }: { notes: Note[]; onOpen: (key: string) => void }) {
  const [from, setFrom] = useState<Seat>(0);
  const list = notes.filter((n) => n.by === from);
  return (
    <div style={body}>
      <div style={chips}>
        {([0, 1] as const).map((s) => (
          <button key={s} style={chip(from === s)} onClick={() => setFrom(s)}>
            De {nameOf(s)}
          </button>
        ))}
      </div>
      {list.length === 0 && <p style={note_}>Todavía no hay notitas aquí.</p>}
      {list.map((n) => (
        <button key={n.key} style={listItem(false)} onClick={() => onOpen(n.key)}>
          {n.voice ? '♪ ' : ''}
          {(n.text || 'Una nota de voz').slice(0, 48)}
          {n.text.length > 48 ? '…' : ''} <span style={{ opacity: 0.6 }}>· {dateOf(n.at)}</span>
        </button>
      ))}
    </div>
  );
}

const round = (v: number) => Math.round(v * 100) / 100;
const dateOf = (at: number) => new Date(at).toLocaleDateString('es', { day: 'numeric', month: 'short' });

const noteButton: CSSProperties = {
  position: 'fixed',
  right: 148,
  bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 116px)',
  width: 50,
  height: 50,
  borderRadius: '50%',
  border: `1px solid ${alpha(PALETTE.pink, 0.55)}`,
  background: COLORS.overlay,
  color: COLORS.overlayText,
  font: `600 11px ${SANS}`,
  zIndex: 2,
  touchAction: 'manipulation',
};
const sheetStyle: CSSProperties = {
  position: 'fixed',
  left: 0,
  right: 0,
  bottom: 0,
  zIndex: 6,
  maxHeight: '70vh',
  overflowY: 'auto',
  padding: '12px 16px max(16px, env(safe-area-inset-bottom))',
  background: COLORS.panel,
  borderTop: `1px solid ${COLORS.line}`,
  borderRadius: '18px 18px 0 0',
  color: COLORS.text,
  font: `14px ${SANS}`,
};
const header: CSSProperties = { display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 };
const closeButton: CSSProperties = { width: 44, height: 44, borderRadius: 12, border: `1px solid ${COLORS.line}`, background: 'transparent', color: COLORS.text, fontSize: 16 };
const body: CSSProperties = { display: 'flex', flexDirection: 'column', gap: 10 };
const chips: CSSProperties = { display: 'flex', flexWrap: 'wrap', gap: 6 };
const chip = (active: boolean): CSSProperties => ({
  minHeight: 40,
  padding: '8px 14px',
  borderRadius: 999,
  border: `1px solid ${active ? PALETTE.candle : COLORS.line}`,
  background: active ? alpha(PALETTE.candle, 0.2) : COLORS.surface,
  color: COLORS.text,
  font: `500 13px ${SANS}`,
});
const recordButton = (on: boolean): CSSProperties => ({ ...chip(on), color: on ? '#f19a9a' : COLORS.text, borderColor: on ? '#f19a9a' : COLORS.line });
const primary: CSSProperties = { minHeight: 48, borderRadius: 14, border: 'none', background: COLORS.candle, color: COLORS.onCandle, font: `600 15px ${SANS}` };
const dangerButton: CSSProperties = { ...chip(false), alignSelf: 'flex-start', color: '#f19a9a' };
const textarea: CSSProperties = {
  width: '100%',
  boxSizing: 'border-box',
  padding: 12,
  borderRadius: 12,
  border: `1px solid ${COLORS.line}`,
  background: COLORS.surface,
  color: COLORS.text,
  font: `16px ${SANS}`,
  resize: 'none',
};
const paper: CSSProperties = { padding: 14, borderRadius: 12, background: '#fbf2ec', color: '#4a3040', font: `15px Georgia, serif`, lineHeight: 1.45 };
const listItem = (fresh: boolean): CSSProperties => ({
  minHeight: 48,
  textAlign: 'left',
  padding: '10px 14px',
  borderRadius: 12,
  border: `1px solid ${fresh ? PALETTE.candle : COLORS.line}`,
  background: fresh ? alpha(PALETTE.candle, 0.12) : COLORS.surface,
  color: COLORS.text,
  font: `500 14px ${SANS}`,
});
const note: CSSProperties = { margin: 0, color: COLORS.muted };
const note_ = note;
