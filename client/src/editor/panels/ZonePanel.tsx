import { useEffect, useRef, useState, type CSSProperties } from 'react';
import { FABLE, holdStartTime, kissReadyTime, stepsEndTime } from '@shared/dance.ts';
import { newId, type EventAction, type MediaRef, type WorldDoc, type Zone, type ZoneTrigger, type ZoneVersion } from '@shared/world/types.ts';
import { ACTIONS, actionDefinition, actionParams, createAction } from '../../events/registry';
import { lines, readingPace, textSchedule } from '../../events/actions/basic';
import type { FieldSpec } from '../../events/types';
import type { MediaCache } from '../../session/preload';
import { button, card, EDITOR, input, label, row, section, sectionTitle, textarea } from '../ui';
import { MediaPicker } from './MediaPicker';

type Props = {
  zone: Zone;
  doc: WorldDoc;
  token: string;
  media: MediaCache;
  onZone: (update: (zone: Zone) => Zone) => void;
  onDelete: () => void;
  onUploaded: (media: MediaRef) => void;
  // Probar desde ese segundo (en el claro, con la canción).
  onPlay: (from: number) => void;
  onStop: () => void;
  // En qué segundo va la prueba, o null si no se está probando.
  playTime: () => number | null;
};

const TRIGGERS: [ZoneTrigger, string][] = [
  ['hand-in-hand', 'Llegan juntos, de la mano'],
  ['together', 'Llegan juntos'],
  ['anyone', 'Llega cualquiera de los dos'],
  ['dance', 'Al bailar en el claro (aceptan los dos)'],
];

// Un lugar del jardín y lo que pasa cuando llegan: su evento, como una línea de tiempo de momentos.
export function ZonePanel({ zone, doc, token, media, onZone, onDelete, onUploaded, onPlay, onStop, playTime }: Props) {
  const [openAction, setOpenAction] = useState<string | null>(zone.actions[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  // Desde qué segundo se prueba (se elige tocando la línea de tiempo, o con «Desde aquí» en cada momento).
  const [from, setFrom] = useState(0);
  const dance = zone.trigger === 'dance';
  const actions = [...zone.actions].sort((a, b) => a.at - b.at);
  const playFrom = (seconds: number) => {
    setFrom(seconds);
    onPlay(seconds);
  };
  const setAction = (id: string, update: (action: EventAction) => EventAction) =>
    onZone((z) => ({ ...z, actions: z.actions.map((a) => (a.id === id ? update(a) : a)) }));

  const add = (type: string) => {
    const last = actions[actions.length - 1];
    const definition = last ? actionDefinition(last.type) : undefined;
    // Empieza cuando termina el último momento, para encadenar sin pensar en los segundos.
    const end = last && definition ? last.at + Math.min(definition.duration(actionParams(last) as never), 30) : 0;
    const action = createAction(type, Number.isFinite(end) ? Math.round(end * 2) / 2 : 0);
    onZone((z) => ({ ...z, actions: [...z.actions, action] }));
    setOpenAction(action.id);
    setAdding(false);
  };

  return (
    <>
      <div style={section}>
        <h3 style={sectionTitle}>Lugar</h3>
        <input style={{ ...input, width: '100%', boxSizing: 'border-box', font: `italic 16px Georgia, serif` }} value={zone.name} onChange={(e) => onZone((z) => ({ ...z, name: e.target.value }))} />
        <Slider label="Radio" value={zone.radius} min={1} max={20} step={0.5} unit="m" onChange={(radius) => onZone((z) => ({ ...z, radius }))} />
        <div style={row}>
          <span style={label}>Se activa cuando</span>
          <select style={input} value={zone.trigger} onChange={(e) => onZone((z) => ({ ...z, trigger: e.target.value as ZoneTrigger }))}>
            {TRIGGERS.map(([value, text]) => (
              <option key={value} value={value}>
                {text}
              </option>
            ))}
          </select>
        </div>
        <label style={row}>
          <span style={label}>Se repite al volver a entrar</span>
          <input type="checkbox" checked={zone.repeat} onChange={(e) => onZone((z) => ({ ...z, repeat: e.target.checked }))} />
        </label>
      </div>

      <div style={section}>
        <h3 style={sectionTitle}>Lo que pasa aquí</h3>
        {(actions.length > 0 || dance) && <Timeline zone={zone} actions={actions} openId={openAction} onOpen={setOpenAction} dance={dance} from={from} onFrom={setFrom} playTime={playTime} />}
        {dance && <p style={hint}>Se prueba con la canción. Toca la línea de tiempo para elegir desde dónde.</p>}
        {actions.filter((a) => a.type === 'text').length > 2 && (
          <button
            style={{ ...button(), width: '100%' }}
            title="El primer texto y el último quedan donde están; los del medio se mueven según cuántas palabras tiene cada uno, y lo que empezaba con un texto (las luces) se mueve con él. Antes se guarda una versión."
            onClick={() => onZone(spreadByWords)}
          >
            Repartir los textos según las palabras
          </button>
        )}
        <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
          <button style={{ ...button('primary'), flex: 1 }} onClick={() => playFrom(from)} disabled={actions.length === 0 && !dance}>
            ▶ Probar{from > 0 ? ` desde ${clock(from)}` : ' aquí'}
          </button>
          <button style={button()} onClick={onStop}>
            ■ Detener
          </button>
        </div>

        {actions.map((action) => {
          const definition = actionDefinition(action.type);
          const open = openAction === action.id;
          const params = actionParams(action);
          return (
            <div key={action.id} style={card}>
              <div style={{ ...row, cursor: 'pointer' }} onClick={() => setOpenAction(open ? null : action.id)}>
                <strong style={{ color: EDITOR.accent }}>{definition?.label ?? action.type}</strong>
                <span style={{ color: EDITOR.muted, flex: 1, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{summary(action)}</span>
                {action.type === 'text' && <Pace pace={readingPace(params as never, action.at, zone)} />}
                <span style={{ color: EDITOR.muted }}>{open ? '▴' : '▾'}</span>
              </div>
              {open && (
                <>
                  <Slider label="Empieza a los" value={action.at} min={0} max={180} step={0.5} unit="s" onChange={(at) => setAction(action.id, (a) => ({ ...a, at }))} />
                  {definition?.fields.map((field) => (
                    <Field
                      key={field.key}
                      field={field}
                      value={params[field.key]}
                      onChange={(value) => setAction(action.id, (a) => ({ ...a, params: { ...a.params, [field.key]: value } }))}
                      doc={doc}
                      token={token}
                      media={media}
                      onUploaded={onUploaded}
                    />
                  ))}
                  <div style={{ display: 'flex', gap: 6, marginTop: 8 }}>
                    <button style={button()} onClick={() => playFrom(Math.max(0, action.at - 1))}>
                      ▶ Desde aquí
                    </button>
                    <button
                      style={button()}
                      onClick={() => {
                        const copy = { ...structuredClone(action), id: createAction(action.type).id, at: action.at + 1 };
                        onZone((z) => ({ ...z, actions: [...z.actions, copy] }));
                        setOpenAction(copy.id);
                      }}
                    >
                      Duplicar
                    </button>
                    <span style={{ flex: 1 }} />
                    <button style={button('danger')} onClick={() => onZone((z) => ({ ...z, actions: z.actions.filter((a) => a.id !== action.id) }))}>
                      Quitar
                    </button>
                  </div>
                </>
              )}
            </div>
          );
        })}

        {adding ? (
          <div style={card}>
            {ACTIONS.map((definition) => (
              <button key={definition.type} style={addOption} onClick={() => add(definition.type)}>
                <strong>{definition.label}</strong>
                <span style={{ color: EDITOR.muted }}>{definition.description}</span>
              </button>
            ))}
            <button style={{ ...button(), marginTop: 4 }} onClick={() => setAdding(false)}>
              Cancelar
            </button>
          </div>
        ) : (
          <button style={{ ...button(), width: '100%' }} onClick={() => setAdding(true)}>
            + Agregar un momento
          </button>
        )}
      </div>

      <Versions zone={zone} onZone={onZone} />

      <div style={section}>
        <button style={button('danger')} onClick={onDelete}>
          Borrar este lugar
        </button>
      </div>
    </>
  );
}

// Palabras por segundo: verde, se lee tranquila; ámbar, justo; rojo, muy rápido.
function Pace({ pace }: { pace: number }) {
  const color = pace <= 2 ? '#8fd19e' : pace <= 2.6 ? '#e2bd7e' : '#e08a8a';
  return (
    <span style={{ color, fontSize: 11, whiteSpace: 'nowrap' }} title="Palabras por segundo (cómodo: 2 o menos)">
      {pace.toFixed(1)} pal/s
    </span>
  );
}

/**
 * Reparte los textos según cuántas palabras tiene cada uno: el primero y el último quedan donde están (el último cae
 * con el final de la canción), y los del medio se mueven para que todos se lean a la misma velocidad. Lo que empezaba
 * justo con un texto (las luces, con el juramento) se mueve con él; lo demás (las luciérnagas, el cielo) se queda.
 * Antes, lo de ahora se guarda como versión.
 */
function spreadByWords(zone: Zone): Zone {
  const texts = zone.actions.filter((a) => a.type === 'text' && lines(String(a.params.text ?? '')).length > 0).sort((a, b) => a.at - b.at);
  if (texts.length < 3) return zone;
  const first = texts[0].at;
  const last = texts[texts.length - 1].at;
  const weight = (a: EventAction) => lines(String(a.params.text)).reduce((sum, line) => sum + line.split(/\s+/).filter(Boolean).length, 0) + 4;
  const weights = texts.slice(0, -1).map(weight);
  const sum = weights.reduce((a, b) => a + b, 0);
  const moved = new Map<string, number>();
  let time = first;
  texts.slice(0, -1).forEach((text, i) => {
    moved.set(text.id, Math.round(time * 2) / 2);
    time += ((last - first) * weights[i]) / sum;
  });
  const shift = new Map(texts.map((t) => [t.at, (moved.get(t.id) ?? t.at) - t.at]));
  const version: ZoneVersion = { id: newId('v'), name: `Antes de repartir · ${new Date().toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}`, savedAt: Date.now(), actions: structuredClone(zone.actions) };
  return {
    ...zone,
    versions: [version, ...(zone.versions ?? [])],
    actions: zone.actions.map((a) => {
      if (moved.has(a.id)) return { ...a, at: moved.get(a.id)!, params: { ...a.params, pace: 'words' } };
      if (a.type !== 'text' && shift.has(a.at)) return { ...a, at: a.at + shift.get(a.at)! };
      return a;
    }),
  };
}

function summary(action: EventAction) {
  const params = actionParams(action) as Record<string, unknown>;
  const text = typeof params.text === 'string' ? params.text.split('\n')[0] : typeof params.caption === 'string' ? params.caption : '';
  return `a los ${action.at} s${text ? ` · ${text}` : ''}`;
}

// m:ss
const clock = (seconds: number) => `${Math.floor(seconds / 60)}:${String(Math.floor(seconds % 60)).padStart(2, '0')}`;

// Los momentos del baile del claro que conviene tener a la vista al escribir.
const DANCE_MARKS: [number, string][] = [
  [holdStartTime(FABLE), 'de la mano'],
  [stepsEndTime(FABLE), 'termina el baile'],
  [kissReadyTime(FABLE), 'botón del beso'],
];

/**
 * Barras de cada momento sobre el tiempo, para ver de un vistazo cómo se encadenan. En el claro, a lo largo de toda
 * la canción y con sus momentos marcados. Tocar elige desde dónde probar; mientras se prueba, una raya marca por dónde va.
 */
function Timeline({
  zone,
  actions,
  openId,
  onOpen,
  dance,
  from,
  onFrom,
  playTime,
}: {
  zone: Zone;
  actions: EventAction[];
  openId: string | null;
  onOpen: (id: string) => void;
  dance: boolean;
  from: number;
  onFrom: (seconds: number) => void;
  playTime: () => number | null;
}) {
  const spans = actions.map((action) => {
    const duration =
      action.type === 'text' ? textSchedule(actionParams(action) as never, action.at, zone).total : (actionDefinition(action.type)?.duration(actionParams(action) as never) ?? 5);
    return { action, start: action.at, end: action.at + (Number.isFinite(duration) ? duration : 30), endless: !Number.isFinite(duration) };
  });
  const total = dance ? FABLE.durationSeconds : Math.max(10, ...spans.map((s) => s.end));
  const area = useRef<HTMLDivElement>(null);
  const head = useRef<HTMLDivElement>(null);
  const readout = useRef<HTMLSpanElement>(null);

  // La raya de la prueba, cuadro a cuadro (sin volver a dibujar el panel).
  useEffect(() => {
    let frame = 0;
    const tick = () => {
      const time = playTime();
      if (head.current) {
        head.current.style.display = time === null ? 'none' : 'block';
        if (time !== null) head.current.style.left = `${Math.min(100, Math.max(0, (time / total) * 100))}%`;
      }
      if (readout.current) readout.current.textContent = time === null ? '' : clock(Math.max(0, time));
      frame = requestAnimationFrame(tick);
    };
    frame = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(frame);
  }, [playTime, total]);

  const pick = (clientX: number) => {
    const box = area.current?.getBoundingClientRect();
    if (!box) return;
    const seconds = Math.round(((clientX - box.left) / box.width) * total * 2) / 2;
    onFrom(Math.min(total, Math.max(0, seconds)));
  };

  return (
    <div style={{ margin: '4px 0 2px' }}>
      <div ref={area} style={{ position: 'relative', padding: '4px 0', cursor: 'pointer' }} onClick={(e) => pick(e.clientX)}>
        {spans.map(({ action, start, end, endless }) => (
          <div
            key={action.id}
            title={actionDefinition(action.type)?.label}
            onClick={(e) => {
              e.stopPropagation();
              onOpen(action.id);
            }}
            style={{
              height: 12,
              margin: '3px 0',
              marginLeft: `${(start / total) * 100}%`,
              width: `${Math.max(2, ((Math.min(end, total) - start) / total) * 100)}%`,
              borderRadius: 3,
              cursor: 'pointer',
              background: openId === action.id ? EDITOR.accent : 'rgba(242, 219, 232, 0.35)',
              maskImage: endless ? 'linear-gradient(90deg, black 70%, transparent)' : undefined,
            }}
          />
        ))}
        {spans.length === 0 && <div style={{ height: 12 }} />}
        {dance && DANCE_MARKS.map(([at, text]) => <div key={text} title={`${text} · ${clock(at)}`} style={{ ...mark, left: `${(at / total) * 100}%` }} />)}
        <div style={{ ...mark, left: `${(from / total) * 100}%`, background: EDITOR.accent, width: 2 }} title={`desde ${clock(from)}`} />
        <div ref={head} style={{ ...mark, display: 'none', background: '#ffffff', width: 2 }} />
      </div>
      <div style={{ display: 'flex', justifyContent: 'space-between', color: EDITOR.muted, fontSize: 11 }}>
        <span>0:00</span>
        <span ref={readout} style={{ color: EDITOR.text }} />
        <span>{clock(total)}</span>
      </div>
      {dance && (
        <div style={{ color: EDITOR.muted, fontSize: 11, marginTop: 2 }}>
          {DANCE_MARKS.map(([at, text]) => `${text} ${clock(at)}`).join(' · ')}
        </div>
      )}
    </div>
  );
}

/**
 * Versiones de la línea de tiempo: copias guardadas para reescribir todo sin perder lo de antes. El juego usa la de
 * ahora; al pasar a otra versión, si lo de ahora no estaba guardado, se guarda solo antes de cambiar.
 */
function Versions({ zone, onZone }: { zone: Zone; onZone: (update: (zone: Zone) => Zone) => void }) {
  const versions = zone.versions ?? [];
  const [naming, setNaming] = useState<string | null>(null);
  const same = (a: EventAction[], b: EventAction[]) => JSON.stringify(a) === JSON.stringify(b);
  const snapshot = (name: string): ZoneVersion => ({ id: newId('v'), name, savedAt: Date.now(), actions: structuredClone(zone.actions) });
  const when = (at: number) => new Date(at).toLocaleString('es', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' });
  const preview = (version: ZoneVersion) => {
    const first = [...version.actions].sort((a, b) => a.at - b.at).find((a) => typeof a.params.text === 'string' && a.params.text);
    return first ? String(first.params.text).split('\n')[0] : '';
  };
  const savedNow = versions.some((v) => same(v.actions, zone.actions));

  const save = (name: string) => {
    onZone((z) => ({ ...z, versions: [snapshot(name.trim() || `Versión ${versions.length + 1}`), ...(z.versions ?? [])] }));
    setNaming(null);
  };
  const use = (version: ZoneVersion) => {
    onZone((z) => {
      const kept = z.versions ?? [];
      const unsaved = z.actions.length > 0 && !kept.some((v) => same(v.actions, z.actions));
      const backup = unsaved ? [{ id: newId('v'), name: `Antes de cambiar · ${when(Date.now())}`, savedAt: Date.now(), actions: structuredClone(z.actions) }] : [];
      return { ...z, actions: structuredClone(version.actions), versions: [...backup, ...kept] };
    });
  };

  return (
    <div style={section}>
      <h3 style={sectionTitle}>Versiones</h3>
      <p style={hint}>
        {savedNow ? 'Lo de ahora ya está guardado en una versión.' : 'Guarda una copia antes de reescribir: después puedes volver a ella.'} El juego usa siempre lo de ahora.
      </p>
      {naming !== null ? (
        <div style={{ display: 'flex', gap: 6, margin: '6px 0' }}>
          <input
            autoFocus
            style={{ ...input, flex: 1 }}
            value={naming}
            placeholder={`Versión ${versions.length + 1}`}
            onChange={(e) => setNaming(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && save(naming)}
          />
          <button style={button('primary')} onClick={() => save(naming)}>
            Guardar
          </button>
          <button style={button()} onClick={() => setNaming(null)}>
            Cancelar
          </button>
        </div>
      ) : (
        <button style={{ ...button(), width: '100%', margin: '6px 0' }} onClick={() => setNaming('')} disabled={zone.actions.length === 0}>
          Guardar una copia de lo de ahora
        </button>
      )}
      {versions.map((version) => {
        const current = same(version.actions, zone.actions);
        return (
          <div key={version.id} style={card}>
            <div style={row}>
              <input
                style={{ ...input, flex: 1, fontWeight: 600 }}
                value={version.name}
                onChange={(e) => onZone((z) => ({ ...z, versions: (z.versions ?? []).map((v) => (v.id === version.id ? { ...v, name: e.target.value } : v)) }))}
              />
            </div>
            <div style={{ color: EDITOR.muted, fontSize: 12, margin: '4px 0' }}>
              {when(version.savedAt)} · {version.actions.length} momentos{preview(version) ? ` · «${preview(version)}»` : ''}
            </div>
            <div style={{ display: 'flex', gap: 6 }}>
              <button style={button(current ? undefined : 'primary')} disabled={current} onClick={() => use(version)}>
                {current ? 'Es la de ahora' : 'Usar esta'}
              </button>
              <span style={{ flex: 1 }} />
              <button
                style={button('danger')}
                onClick={() => window.confirm(`¿Borrar «${version.name}»? No se puede deshacer.`) && onZone((z) => ({ ...z, versions: (z.versions ?? []).filter((v) => v.id !== version.id) }))}
              >
                Borrar
              </button>
            </div>
          </div>
        );
      })}
    </div>
  );
}

type FieldProps = {
  field: FieldSpec;
  value: unknown;
  onChange: (value: unknown) => void;
  doc: WorldDoc;
  token: string;
  media: MediaCache;
  onUploaded: (media: MediaRef) => void;
};

function Field({ field, value, onChange, doc, token, media, onUploaded }: FieldProps) {
  switch (field.kind) {
    case 'multiline':
      return (
        <div style={{ margin: '6px 0' }}>
          <div style={label}>{field.label}</div>
          <textarea style={textarea} value={String(value ?? '')} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    case 'text':
      return (
        <div style={row}>
          <span style={label}>{field.label}</span>
          <input style={{ ...input, flex: 1 }} value={String(value ?? '')} placeholder={field.placeholder} onChange={(e) => onChange(e.target.value)} />
        </div>
      );
    case 'number':
      return <Slider label={field.label} value={Number(value ?? 0)} min={field.min} max={field.max} step={field.step} unit={field.unit} onChange={onChange} />;
    case 'color':
      return (
        <label style={row}>
          <span style={label}>{field.label}</span>
          <input type="color" value={String(value ?? '#ffffff')} onChange={(e) => onChange(e.target.value)} style={colorInput} />
        </label>
      );
    case 'select':
      return (
        <div style={row}>
          <span style={label}>{field.label}</span>
          <select style={{ ...input, maxWidth: 190 }} value={String(value)} onChange={(e) => onChange(e.target.value)}>
            {field.options.map(([option, text]) => (
              <option key={option} value={option}>
                {text}
              </option>
            ))}
          </select>
        </div>
      );
    case 'toggle':
      return (
        <label style={row}>
          <span style={label}>{field.label}</span>
          <input type="checkbox" checked={Boolean(value)} onChange={(e) => onChange(e.target.checked)} />
        </label>
      );
    case 'media':
      return (
        <div style={{ margin: '6px 0' }}>
          <div style={{ ...label, marginBottom: 4 }}>{field.label}</div>
          <MediaPicker kind={field.media} value={String(value ?? '')} onChange={onChange} doc={doc} token={token} media={media} onUploaded={onUploaded} />
        </div>
      );
  }
}

export function Slider({ label: text, value, min, max, step, unit, onChange }: { label: string; value: number; min: number; max: number; step: number; unit?: string; onChange: (value: number) => void }) {
  return (
    <div style={{ ...row, gap: 8 }}>
      <span style={label}>{text}</span>
      <input type="range" min={min} max={max} step={step} value={value} onChange={(e) => onChange(Number(e.target.value))} style={{ flex: 1, minWidth: 60, accentColor: EDITOR.accent }} />
      <input
        type="number"
        min={min}
        max={max}
        step={step}
        value={value}
        onChange={(e) => e.target.value !== '' && onChange(Number(e.target.value))}
        style={{ ...input, width: 58, textAlign: 'right' }}
      />
      {unit && <span style={{ color: EDITOR.muted, width: 12 }}>{unit}</span>}
    </div>
  );
}


const hint: CSSProperties = { margin: '4px 0', color: EDITOR.muted, fontSize: 12, lineHeight: 1.35 };
const mark: CSSProperties = { position: 'absolute', top: 0, bottom: 0, width: 1, background: 'rgba(242, 219, 232, 0.55)', pointerEvents: 'none' };
const colorInput: CSSProperties = { width: 44, height: 26, padding: 0, border: 'none', background: 'none' };
const addOption: CSSProperties = {
  display: 'flex',
  flexDirection: 'column',
  alignItems: 'flex-start',
  gap: 2,
  width: '100%',
  padding: '7px 8px',
  border: 'none',
  borderRadius: 6,
  background: 'transparent',
  color: EDITOR.text,
  font: '13px system-ui, sans-serif',
  textAlign: 'left',
  cursor: 'pointer',
};
