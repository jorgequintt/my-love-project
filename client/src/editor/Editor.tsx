import { useCallback, useEffect, useMemo, useRef, useState, type CSSProperties } from 'react';
import { FABLE } from '@shared/dance.ts';
import type { AssetType } from '@shared/world/types.ts';
import { EventDirector } from '../events/director';
import { EventOverlay } from '../events/EventOverlay';
import type { SongPlayer } from '../couple/SongPlayer';
import type { Preloader } from '../session/preload';
import { referencedMedia } from '../world/media';
import { saveWorld } from '../world/api';
import { LiveAtmosphere } from '../world/atmosphere';
import { gladeLights } from '../world/gladeLights';
import { COLORS } from '../ui/theme';
import { EditorCanvas, type BrushSettings, type CameraMemory, type EraseFilter, type PlaceOptions } from './EditorCanvas';
import { estimateDownload, removeItems, sameWorld, updateItems, useEditorDoc, withItems, type Selection, type Tool } from './model';
import { Inspector } from './panels/Inspector';
import { button, EDITOR, inspector, shell, title, toolbar, toolButton, topBar } from './ui';

const AUTOSAVE_MS = 1500;

const TOOLS: [Tool, string, string][] = [
  ['select', '⇱', 'Elegir y mover (1)'],
  ['place', '✚', 'Plantar uno (2)'],
  ['paint', '❉', 'Sembrar con pincel (3)'],
  ['erase', '⌫', 'Borrar con pincel (4)'],
  ['path', '⤳', 'Senderos (5)'],
  ['pond', '≈', 'Estanques (6)'],
  ['zone', '◎', 'Lugares con evento (7)'],
  ['spawn', '⚑', 'Dónde empiezan (8)'],
];

type SaveState = { status: 'saved' | 'saving' | 'dirty' | 'error'; message?: string };

/**
 * El editor del jardín: se trabaja con el mouse sobre la escena, con un panel para cada cosa elegida.
 * Guarda solo, con historial en el servidor, y deja probarlo caminando sin salir.
 */
export function Editor({ token, song, preloader, onExit }: { token: string; song: SongPlayer; preloader: Preloader; onExit: () => void }) {
  const initial = preloader.world!;
  const { doc, change, endGesture, undo, redo, canUndo, canRedo, setRevision } = useEditorDoc(initial);
  const [tool, setTool] = useState<Tool>('select');
  const [selection, setSelection] = useState<Selection>(null);
  const [placeType, setPlaceType] = useState<AssetType>('tree-blossom');
  const [placeOptions, setPlaceOptions] = useState<PlaceOptions>({ randomRotation: true, sizeFactor: 1 });
  const [brush, setBrush] = useState<BrushSettings>({ types: ['grass'], radius: 2.5, density: 0.5 });
  const [eraseFilter, setEraseFilter] = useState<EraseFilter>('small');
  const [save, setSave] = useState<SaveState>({ status: 'saved' });
  const [testing, setTesting] = useState(false);
  const cameraMemory = useRef<CameraMemory | null>(null);

  const atmosphere = useMemo(() => new LiveAtmosphere(initial.atmosphere), [initial]);
  const director = useMemo(() => new EventDirector(atmosphere, preloader.media, () => song.audioContext), [atmosphere, preloader, song]);
  // La prueba de un lugar, desde el segundo `from`. La del claro suena con la canción, sincronizada como en el juego
  // (el segundo 0 de la línea de tiempo es el de la canción). `playStart`: cuándo fue (o sería) el segundo 0.
  const playStart = useRef<number | null>(null);
  const playEnd = useRef(Infinity);
  const playZone = useCallback(
    (id: string, from: number) => {
      song.unlock();
      director.stopAll();
      song.stop();
      const zone = doc.zones.find((z) => z.id === id);
      if (!zone) return;
      const delay = 0.15 - from;
      // Mientras se prueba el claro, sus luces se apagan hasta su momento (y «Detener» las vuelve a encender).
      gladeLights.armed = zone.trigger === 'dance';
      gladeLights.resetOnStop = true;
      gladeLights.start = null;
      if (zone.trigger === 'dance') song.start(delay, FABLE);
      playStart.current = performance.now() + delay * 1000;
      playEnd.current = zone.trigger === 'dance' ? FABLE.durationSeconds : Infinity;
      director.play(zone, playStart.current);
    },
    [director, doc, song],
  );
  const stopEvents = useCallback(() => {
    director.stopAll();
    song.stop(0.4);
    playStart.current = null;
    gladeLights.armed = false;
    gladeLights.start = null;
    atmosphere.restore(0.5);
  }, [atmosphere, director, song]);
  const playTime = useCallback(() => {
    if (playStart.current === null) return null;
    const time = (performance.now() - playStart.current) / 1000;
    if (time > playEnd.current) playStart.current = null;
    return time;
  }, []);

  // Se guarda solo poco después de cada cambio. La versión que conoce el servidor vive en una referencia:
  // si un cambio llega mientras se está guardando, el siguiente guardado usa la versión ya confirmada.
  const serverRevision = useRef(initial.revision);
  const saving = useRef(false);
  const saved = useRef(initial);
  useEffect(() => {
    // Tras guardar, el servidor devuelve otra versión: eso no vuelve a ensuciar el documento.
    if (sameWorld(doc, saved.current)) return;
    setSave({ status: 'dirty' });
    let timer = 0;
    const attempt = async () => {
      // Nunca dos guardados a la vez: se espera al que está en curso.
      if (saving.current) {
        timer = window.setTimeout(attempt, 300);
        return;
      }
      saving.current = true;
      setSave({ status: 'saving' });
      try {
        const result = await saveWorld(token, doc, serverRevision.current);
        saved.current = doc;
        serverRevision.current = result.revision;
        setRevision(result.revision, result.updatedAt);
        setSave({ status: 'saved' });
      } catch (error) {
        setSave({ status: 'error', message: error instanceof Error ? error.message : String(error) });
      } finally {
        saving.current = false;
      }
    };
    timer = window.setTimeout(attempt, AUTOSAVE_MS);
    return () => window.clearTimeout(timer);
  }, [doc, setRevision, token]);

  // Si algo quedó sin guardar, el navegador pregunta antes de cerrar.
  useEffect(() => {
    const warn = (event: BeforeUnloadEvent) => {
      if (save.status === 'saved') return;
      event.preventDefault();
    };
    window.addEventListener('beforeunload', warn);
    return () => window.removeEventListener('beforeunload', warn);
  }, [save.status]);

  useEffect(
    () => () => {
      director.stopAll();
      song.stop();
    },
    [director, song],
  );

  // Atajos de teclado. No actúan mientras se escribe en un campo.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === 'INPUT' || target.tagName === 'TEXTAREA' || target.tagName === 'SELECT' || target.isContentEditable)) return;
      const control = event.ctrlKey || event.metaKey;
      if (control && event.code === 'KeyZ') {
        event.preventDefault();
        if (event.shiftKey) redo();
        else undo();
        return;
      }
      if (control && event.code === 'KeyS') {
        event.preventDefault();
        return;
      }
      if (control && event.code === 'KeyD' && selection?.kind === 'items') {
        event.preventDefault();
        change((d) => {
          let next = d;
          for (const ref of selection.refs) {
            const item = d.objects[ref.type]?.find((i) => i.id === ref.id);
            if (item) next = withItems(next, ref.type, (items) => [...items, { ...item, id: `${item.id}-${Math.random().toString(36).slice(2, 6)}`, x: item.x + 0.6, z: item.z + 0.6 }]);
          }
          return next;
        });
        return;
      }
      if (control) return;

      const index = Number(event.key) - 1;
      if (index >= 0 && index < TOOLS.length) {
        setTool(TOOLS[index][0]);
        return;
      }
      if (event.code === 'Escape') {
        if (testing) setTesting(false);
        else setSelection(null);
        return;
      }
      if (selection?.kind === 'items') {
        const step = event.shiftKey ? Math.PI / 36 : Math.PI / 12;
        if (event.code === 'KeyQ') change((d) => updateItems(d, selection.refs, (item) => ({ ...item, r: item.r - step })), { gesture: true });
        if (event.code === 'KeyE') change((d) => updateItems(d, selection.refs, (item) => ({ ...item, r: item.r + step })), { gesture: true });
        if (event.key === '+' || event.key === '=') change((d) => updateItems(d, selection.refs, (item) => ({ ...item, s: Math.min(4, item.s * 1.1) })), { gesture: true });
        if (event.key === '-') change((d) => updateItems(d, selection.refs, (item) => ({ ...item, s: Math.max(0.1, item.s / 1.1) })), { gesture: true });
        if (event.code === 'Delete' || event.code === 'Backspace') {
          change((d) => removeItems(d, selection.refs));
          setSelection(null);
        }
      }
      if (selection?.kind === 'spawn' && (event.code === 'KeyQ' || event.code === 'KeyE')) {
        const step = (event.code === 'KeyQ' ? -1 : 1) * (event.shiftKey ? Math.PI / 36 : Math.PI / 12);
        change((d) => ({ ...d, spawn: { ...d.spawn, yaw: d.spawn.yaw + step } }), { gesture: true });
      }
    };
    const onKeyUp = () => endGesture();
    window.addEventListener('keydown', onKey);
    window.addEventListener('keyup', onKeyUp);
    return () => {
      window.removeEventListener('keydown', onKey);
      window.removeEventListener('keyup', onKeyUp);
    };
  }, [change, endGesture, redo, selection, testing, undo]);

  const download = estimateDownload(doc, referencedMedia(doc));
  const Experience = preloader.module!.Experience;

  if (testing) {
    return (
      <>
        <Experience net={null} song={song} models={preloader.models!} world={doc} media={preloader.media} stats={{ fps: null }} devTools />
        <button style={{ ...button('primary'), position: 'fixed', top: 12, left: '50%', transform: 'translateX(-50%)', zIndex: 5 }} onClick={() => setTesting(false)}>
          ✕ Volver al editor (Esc)
        </button>
      </>
    );
  }

  return (
    <div style={shell}>
      <div style={topBar}>
        <span style={title}>El jardín</span>
        <button style={button()} disabled={!canUndo} onClick={undo} title="Deshacer (Ctrl+Z)">
          ↶
        </button>
        <button style={button()} disabled={!canRedo} onClick={redo} title="Rehacer (Ctrl+Shift+Z)">
          ↷
        </button>
        <span style={saveStyle(save.status)}>{SAVE_TEXT[save.status]}</span>
        {save.message && (
          <>
            <span style={{ color: COLORS.bad }}>{save.message}</span>
            <button style={button()} onClick={() => location.reload()}>
              Recargar
            </button>
          </>
        )}
        <span style={{ flex: 1 }} />
        <span style={{ color: EDITOR.muted }}>Descarga para ella: {(download / 1024 / 1024).toFixed(2)} MB</span>
        <button
          style={button('primary')}
          onClick={() => {
            song.unlock();
            stopEvents();
            setTesting(true);
          }}
        >
          ▶ Probar caminando
        </button>
        <button style={button()} onClick={onExit}>
          Salir
        </button>
      </div>

      <div style={toolbar}>
        {TOOLS.map(([id, icon, label]) => (
          <button key={id} style={toolButton(tool === id)} title={label} onClick={() => setTool(id)}>
            {icon}
          </button>
        ))}
      </div>

      <div style={{ position: 'relative', overflow: 'hidden' }}>
        <EditorCanvas
          doc={doc}
          change={change}
          endGesture={endGesture}
          tool={tool}
          selection={selection}
          setSelection={setSelection}
          placeType={placeType}
          placeOptions={placeOptions}
          brush={brush}
          eraseFilter={eraseFilter}
          atmosphere={atmosphere}
          director={director}
          cameraMemory={cameraMemory}
        />
        <EventOverlay overlay={director.overlay} />
        <p style={cameraHint}>Botón derecho: girar · rueda: acercar · WASD: moverse</p>
      </div>

      <div style={inspector}>
        <Inspector
          doc={doc}
          change={change}
          tool={tool}
          selection={selection}
          setSelection={setSelection}
          placeType={placeType}
          setPlaceType={setPlaceType}
          placeOptions={placeOptions}
          setPlaceOptions={setPlaceOptions}
          brush={brush}
          setBrush={setBrush}
          eraseFilter={eraseFilter}
          setEraseFilter={setEraseFilter}
          token={token}
          media={preloader.media}
          onPlayZone={playZone}
          onStopEvents={stopEvents}
          playTime={playTime}
        />
      </div>
    </div>
  );
}

const SAVE_TEXT: Record<SaveState['status'], string> = {
  saved: 'Guardado',
  saving: 'Guardando…',
  dirty: 'Sin guardar',
  error: 'No se pudo guardar',
};

const saveStyle = (status: SaveState['status']): CSSProperties => ({
  color: status === 'saved' ? COLORS.ok : status === 'error' ? COLORS.bad : EDITOR.muted,
  fontSize: 12,
});

const cameraHint: CSSProperties = {
  position: 'absolute',
  left: 12,
  bottom: 10,
  margin: 0,
  font: '12px system-ui, sans-serif',
  color: EDITOR.muted,
  pointerEvents: 'none',
};
