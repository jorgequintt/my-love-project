import type { CSSProperties } from 'react';
import { ASSET_TYPES, CATALOG, VARIANTS, type AssetCategory } from '@shared/world/catalog.ts';
import type { AssetType, Atmosphere, MediaRef, Path, WorldDoc } from '@shared/world/types.ts';
import type { MediaCache } from '../../session/preload';
import type { BrushSettings, EraseFilter, PlaceOptions } from '../EditorCanvas';
import { findItem, removeItems, updateItems, updateZone, withItems, type DocChange, type Selection, type Tool } from '../model';
import { button, chip, EDITOR, hint, label, row, section, sectionTitle } from '../ui';
import { Slider, ZonePanel } from './ZonePanel';

type Props = {
  doc: WorldDoc;
  change: DocChange;
  tool: Tool;
  selection: Selection;
  setSelection: (selection: Selection) => void;
  placeType: AssetType;
  setPlaceType: (type: AssetType) => void;
  placeOptions: PlaceOptions;
  setPlaceOptions: (options: PlaceOptions) => void;
  brush: BrushSettings;
  setBrush: (brush: BrushSettings) => void;
  eraseFilter: EraseFilter;
  setEraseFilter: (filter: EraseFilter) => void;
  token: string;
  media: MediaCache;
  onPlayZone: (id: string, from: number) => void;
  onStopEvents: () => void;
  playTime: () => number | null;
};

const TOOL_HELP: Record<Tool, string> = {
  select: 'Clic para elegir, Mayús+clic para sumar. Arrastra para mover. Q/E giran, +/− cambian el tamaño, Supr borra, Ctrl+D duplica.',
  place: 'Elige qué plantar y haz clic en el jardín. Cada clic, una copia.',
  paint: 'Mantén presionado y arrastra para sembrar. Mezcla varios tipos a la vez.',
  erase: 'Mantén presionado y arrastra para quitar.',
  path: 'Clic para agregar puntos al sendero elegido, o empezar uno nuevo. Arrastra los puntos para moverlos.',
  pond: 'Clic en el jardín para crear un estanque. Arrastra su marca para moverlo.',
  zone: 'Clic en el jardín para crear un lugar donde pasará algo cuando lleguen. Arrastra su círculo para moverlo.',
  spawn: 'Clic o arrastra para elegir dónde empiezan. Q/E los giran.',
};

export function Inspector(props: Props) {
  const { doc, change, tool, selection, setSelection } = props;

  if (selection?.kind === 'zone') {
    const zone = doc.zones.find((z) => z.id === selection.id);
    if (zone)
      return (
        <ZonePanel
          key={zone.id}
          zone={zone}
          doc={doc}
          token={props.token}
          media={props.media}
          onZone={(update) => change((d) => updateZone(d, zone.id, update))}
          onDelete={() => {
            change((d) => ({ ...d, zones: d.zones.filter((z) => z.id !== zone.id) }));
            setSelection(null);
          }}
          onUploaded={(ref) => change((d) => addMedia(d, ref))}
          onPlay={(from) => props.onPlayZone(zone.id, from)}
          onStop={props.onStopEvents}
          playTime={props.playTime}
        />
      );
  }

  return (
    <>
      <div style={section}>
        <p style={hint}>{TOOL_HELP[tool]}</p>
      </div>
      {selection?.kind === 'items' && selection.refs.length > 0 && <ItemsPanel {...props} refs={selection.refs} />}
      {selection?.kind === 'pond' && <PondPanel {...props} id={selection.id} />}
      {selection?.kind === 'path' && <PathPanel {...props} id={selection.id} point={selection.point} />}
      {selection?.kind === 'spawn' && (
        <div style={section}>
          <h3 style={sectionTitle}>Inicio</h3>
          <Slider
            label="Mirando hacia"
            value={Math.round((((doc.spawn.yaw * 180) / Math.PI) % 360) + 360) % 360}
            min={0}
            max={359}
            step={1}
            unit="°"
            onChange={(degrees) => change((d) => ({ ...d, spawn: { ...d.spawn, yaw: (degrees * Math.PI) / 180 } }))}
          />
        </div>
      )}
      {(tool === 'place' || tool === 'paint' || tool === 'erase') && <AssetOptions {...props} />}
      {!selection && (tool === 'select' || tool === 'spawn') && <WorldPanel doc={doc} change={change} />}
    </>
  );
}

function addMedia(doc: WorldDoc, ref: MediaRef): WorldDoc {
  return doc.media.some((m) => m.id === ref.id) ? doc : { ...doc, media: [...doc.media, ref] };
}

function ItemsPanel({ doc, change, setSelection, refs }: Props & { refs: { type: AssetType; id: string }[] }) {
  const first = findItem(doc, refs[0]);
  if (!first) return null;
  const types = [...new Set(refs.map((r) => CATALOG[r.type].label))];
  return (
    <div style={section}>
      <h3 style={sectionTitle}>{refs.length === 1 ? types[0] : `${refs.length} elegidos`}</h3>
      {refs.length > 1 && <p style={hint}>{types.join(', ')}</p>}
      <Slider
        label="Giro"
        value={Math.round((((first.r * 180) / Math.PI) % 360) + 360) % 360}
        min={0}
        max={359}
        step={1}
        unit="°"
        onChange={(degrees) => change((d) => updateItems(d, refs, (item) => ({ ...item, r: (degrees * Math.PI) / 180 })))}
      />
      <Slider label="Tamaño" value={first.s} min={0.1} max={4} step={0.05} onChange={(s) => change((d) => updateItems(d, refs, (item) => ({ ...item, s })))} />
      <div style={{ display: 'flex', gap: 6, marginTop: 6 }}>
        <button style={button()} onClick={() => change((d) => updateItems(d, refs, (item) => ({ ...item, v: (item.v + 1) % VARIANTS })))}>
          Otra forma
        </button>
        <span style={{ flex: 1 }} />
        <button
          style={button('danger')}
          onClick={() => {
            change((d) => removeItems(d, refs));
            setSelection(null);
          }}
        >
          Borrar
        </button>
      </div>
    </div>
  );
}

function PondPanel({ doc, change, setSelection, id }: Props & { id: string }) {
  const pond = doc.ponds.find((p) => p.id === id);
  if (!pond) return null;
  return (
    <div style={section}>
      <h3 style={sectionTitle}>Estanque</h3>
      <Slider label="Radio" value={pond.radius} min={1} max={15} step={0.1} unit="m" onChange={(radius) => change((d) => ({ ...d, ponds: d.ponds.map((p) => (p.id === id ? { ...p, radius } : p)) }))} />
      <button
        style={{ ...button('danger'), marginTop: 6 }}
        onClick={() => {
          change((d) => ({ ...d, ponds: d.ponds.filter((p) => p.id !== id) }));
          setSelection(null);
        }}
      >
        Borrar estanque
      </button>
    </div>
  );
}

function PathPanel({ doc, change, setSelection, id, point }: Props & { id: string; point: number | null }) {
  const path = doc.paths.find((p) => p.id === id);
  if (!path) return null;
  const setPath = (update: (p: Path) => Path) => change((d) => ({ ...d, paths: d.paths.map((p) => (p.id === id ? update(p) : p)) }));
  return (
    <div style={section}>
      <h3 style={sectionTitle}>Sendero</h3>
      <p style={hint}>{path.points.length < 2 ? 'Agrega al menos otro punto para verlo.' : `${path.points.length} puntos.`}</p>
      <Slider label="Ancho" value={path.width} min={0.4} max={4} step={0.1} unit="m" onChange={(width) => setPath((p) => ({ ...p, width }))} />
      <div style={{ display: 'flex', gap: 6, marginTop: 6, flexWrap: 'wrap' }}>
        {point !== null && (
          <button
            style={button()}
            onClick={() => {
              setPath((p) => ({ ...p, points: p.points.filter((_, i) => i !== point) }));
              setSelection({ kind: 'path', id, point: null });
            }}
          >
            Quitar punto
          </button>
        )}
        <button style={button()} onClick={() => setSelection(null)}>
          Empezar otro sendero
        </button>
        <button
          style={button('danger')}
          onClick={() => {
            change((d) => ({ ...d, paths: d.paths.filter((p) => p.id !== id) }));
            setSelection(null);
          }}
        >
          Borrar sendero
        </button>
      </div>
    </div>
  );
}

const CATEGORIES: AssetCategory[] = ['Árboles', 'Arbustos y setos', 'Flores y pasto', 'Agua', 'Estructuras', 'Luces y detalles', 'Feria'];

function AssetOptions({ tool, placeType, setPlaceType, placeOptions, setPlaceOptions, brush, setBrush, eraseFilter, setEraseFilter, doc, change }: Props) {
  const multi = tool !== 'place';
  const active = (type: AssetType) => (multi ? brush.types.includes(type) : placeType === type);
  const toggle = (type: AssetType) => {
    if (!multi) setPlaceType(type);
    else setBrush({ ...brush, types: brush.types.includes(type) ? brush.types.filter((t) => t !== type) : [...brush.types, type] });
  };

  return (
    <>
      {tool !== 'place' && (
        <div style={section}>
          <h3 style={sectionTitle}>{tool === 'paint' ? 'Pincel' : 'Borrador'}</h3>
          <Slider label="Radio" value={brush.radius} min={0.3} max={10} step={0.1} unit="m" onChange={(radius) => setBrush({ ...brush, radius })} />
          {tool === 'paint' && <Slider label="Densidad" value={brush.density} min={0.05} max={1} step={0.05} onChange={(density) => setBrush({ ...brush, density })} />}
          {tool === 'erase' && (
            <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap', marginTop: 4 }}>
              {(
                [
                  ['small', 'Plantas pequeñas'],
                  ['brush', 'Solo lo elegido abajo'],
                  ['all', 'Todo'],
                ] as [EraseFilter, string][]
              ).map(([value, text]) => (
                <button key={value} style={chip(eraseFilter === value)} onClick={() => setEraseFilter(value)}>
                  {text}
                </button>
              ))}
            </div>
          )}
        </div>
      )}
      {tool === 'place' && (
        <div style={section}>
          <h3 style={sectionTitle}>Al plantar</h3>
          <label style={row}>
            <span style={label}>Giro al azar</span>
            <input type="checkbox" checked={placeOptions.randomRotation} onChange={(e) => setPlaceOptions({ ...placeOptions, randomRotation: e.target.checked })} />
          </label>
          <Slider label="Tamaño" value={placeOptions.sizeFactor} min={0.3} max={3} step={0.05} onChange={(sizeFactor) => setPlaceOptions({ ...placeOptions, sizeFactor })} />
        </div>
      )}
      {(tool !== 'erase' || eraseFilter === 'brush') && (
        <div style={section}>
          <h3 style={sectionTitle}>{multi ? 'Qué (puedes mezclar)' : 'Qué plantar'}</h3>
          {CATEGORIES.map((category) => (
            <div key={category} style={{ marginBottom: 8 }}>
              <div style={{ ...label, marginBottom: 4 }}>{category}</div>
              <div style={{ display: 'flex', gap: 5, flexWrap: 'wrap' }}>
                {ASSET_TYPES.filter((type) => CATALOG[type].category === category).map((type) => (
                  <button key={type} style={chip(active(type))} onClick={() => toggle(type)}>
                    {CATALOG[type].label} <span style={count}>{doc.objects[type]?.length ?? 0}</span>
                  </button>
                ))}
              </div>
            </div>
          ))}
          {tool === 'erase' && (
            <button
              style={{ ...button('danger'), marginTop: 4 }}
              onClick={() => {
                if (!window.confirm(`¿Quitar todos los elementos elegidos del jardín? Se puede deshacer.`)) return;
                change((d) => brush.types.reduce((next, type) => withItems(next, type, () => []), d));
              }}
            >
              Quitar todos los elegidos del jardín
            </button>
          )}
        </div>
      )}
    </>
  );
}

const count: CSSProperties = { color: EDITOR.muted, marginLeft: 2 };

function WorldPanel({ doc, change }: { doc: WorldDoc; change: DocChange }) {
  const setAtmosphere = (update: Partial<Atmosphere>) => change((d) => ({ ...d, atmosphere: { ...d.atmosphere, ...update } }));
  const color = (key: keyof Atmosphere, text: string) => (
    <label style={row}>
      <span style={label}>{text}</span>
      <input type="color" value={String(doc.atmosphere[key])} onChange={(e) => setAtmosphere({ [key]: e.target.value })} style={{ width: 44, height: 26, padding: 0, border: 'none', background: 'none' }} />
    </label>
  );
  return (
    <>
      <div style={section}>
        <h3 style={sectionTitle}>Cielo y luz</h3>
        <p style={hint}>El cielo de siempre. Un lugar puede cambiarlo durante su evento.</p>
        {color('skyTop', 'Cielo arriba')}
        {color('skyHorizon', 'Horizonte y niebla')}
        {color('skyGlow', 'Resplandor')}
        {color('sunColor', 'Luz principal')}
        <Slider label="Intensidad" value={doc.atmosphere.sunIntensity} min={0} max={4} step={0.05} onChange={(sunIntensity) => setAtmosphere({ sunIntensity })} />
        {color('ambientColor', 'Luz ambiente')}
        <Slider label="Intensidad" value={doc.atmosphere.ambientIntensity} min={0} max={4} step={0.05} onChange={(ambientIntensity) => setAtmosphere({ ambientIntensity })} />
        <Slider label="Niebla desde" value={doc.atmosphere.fogNear} min={0} max={100} step={1} unit="m" onChange={(fogNear) => setAtmosphere({ fogNear })} />
        <Slider label="Niebla hasta" value={doc.atmosphere.fogFar} min={10} max={300} step={1} unit="m" onChange={(fogFar) => setAtmosphere({ fogFar })} />
      </div>
      <div style={section}>
        <h3 style={sectionTitle}>Jardín</h3>
        <Slider label="Se camina hasta" value={doc.walkRadius} min={5} max={120} step={1} unit="m" onChange={(walkRadius) => change((d) => ({ ...d, walkRadius }))} />
        <p style={hint}>
          {doc.zones.length} lugares · {Object.values(doc.objects).reduce((sum, items) => sum + (items?.length ?? 0), 0)} plantas y objetos · {doc.media.length} archivos
        </p>
      </div>
    </>
  );
}

