import { useState, type CSSProperties } from 'react';
import type { EventAction, MediaRef, WorldDoc, Zone, ZoneTrigger } from '@shared/world/types.ts';
import { ACTIONS, actionDefinition, actionParams, createAction } from '../../events/registry';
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
  onPlay: () => void;
  onStop: () => void;
};

const TRIGGERS: [ZoneTrigger, string][] = [
  ['hand-in-hand', 'Llegan juntos, de la mano'],
  ['together', 'Llegan juntos'],
  ['anyone', 'Llega cualquiera de los dos'],
  ['dance', 'Al bailar en el claro (aceptan los dos)'],
];

// Un lugar del jardín y lo que pasa cuando llegan: su evento, como una línea de tiempo de momentos.
export function ZonePanel({ zone, doc, token, media, onZone, onDelete, onUploaded, onPlay, onStop }: Props) {
  const [openAction, setOpenAction] = useState<string | null>(zone.actions[0]?.id ?? null);
  const [adding, setAdding] = useState(false);
  const actions = [...zone.actions].sort((a, b) => a.at - b.at);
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
        {actions.length > 0 && <Timeline actions={actions} openId={openAction} onOpen={setOpenAction} />}
        <div style={{ display: 'flex', gap: 6, margin: '8px 0' }}>
          <button style={{ ...button('primary'), flex: 1 }} onClick={onPlay} disabled={actions.length === 0}>
            ▶ Probar aquí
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

      <div style={section}>
        <button style={button('danger')} onClick={onDelete}>
          Borrar este lugar
        </button>
      </div>
    </>
  );
}

function summary(action: EventAction) {
  const params = actionParams(action) as Record<string, unknown>;
  const text = typeof params.text === 'string' ? params.text.split('\n')[0] : typeof params.caption === 'string' ? params.caption : '';
  return `a los ${action.at} s${text ? ` · ${text}` : ''}`;
}

// Barras de cada momento sobre el tiempo, para ver de un vistazo cómo se encadenan.
function Timeline({ actions, openId, onOpen }: { actions: EventAction[]; openId: string | null; onOpen: (id: string) => void }) {
  const spans = actions.map((action) => {
    const duration = actionDefinition(action.type)?.duration(actionParams(action) as never) ?? 5;
    return { action, start: action.at, end: action.at + (Number.isFinite(duration) ? duration : 30), endless: !Number.isFinite(duration) };
  });
  const total = Math.max(10, ...spans.map((s) => s.end));
  return (
    <div style={{ position: 'relative', margin: '4px 0 2px' }}>
      {spans.map(({ action, start, end, endless }) => (
        <div
          key={action.id}
          title={actionDefinition(action.type)?.label}
          onClick={() => onOpen(action.id)}
          style={{
            height: 12,
            margin: '3px 0',
            marginLeft: `${(start / total) * 100}%`,
            width: `${Math.max(2, ((end - start) / total) * 100)}%`,
            borderRadius: 3,
            cursor: 'pointer',
            background: openId === action.id ? EDITOR.accent : 'rgba(242, 219, 232, 0.35)',
            maskImage: endless ? 'linear-gradient(90deg, black 70%, transparent)' : undefined,
          }}
        />
      ))}
      <div style={{ display: 'flex', justifyContent: 'space-between', color: EDITOR.muted, fontSize: 11 }}>
        <span>0 s</span>
        <span>{Math.round(total)} s</span>
      </div>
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
