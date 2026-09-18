import { useRef, useState, type CSSProperties } from 'react';
import type { MediaRef, WorldDoc } from '@shared/world/types.ts';
import type { MediaCache } from '../../session/preload';
import { mediaUrl, prepareImage, uploadMedia } from '../../world/api';
import { button, EDITOR, hint } from '../ui';

type Props = {
  kind: 'image' | 'audio';
  value: string;
  onChange: (id: string) => void;
  doc: WorldDoc;
  token: string;
  media: MediaCache;
  onUploaded: (media: MediaRef) => void;
};

const kb = (bytes: number) => (bytes > 1024 * 1024 ? `${(bytes / 1024 / 1024).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

// Elegir una foto o un audio de la biblioteca del mundo, o subir uno nuevo.
export function MediaPicker({ kind, value, onChange, doc, token, media, onUploaded }: Props) {
  const [open, setOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const fileInput = useRef<HTMLInputElement>(null);
  const library = doc.media.filter((m) => m.kind === kind);
  const current = doc.media.find((m) => m.id === value);

  const upload = async (file: File) => {
    setBusy(true);
    setError(null);
    try {
      const blob = kind === 'image' ? await prepareImage(file) : file;
      const ref = await uploadMedia(token, blob, file.name);
      // Queda disponible al instante para probar, sin volver a descargarlo.
      if (ref.kind === 'image') media.images[ref.id] = URL.createObjectURL(blob);
      else media.audio[ref.id] = await blob.arrayBuffer();
      onUploaded(ref);
      onChange(ref.id);
      setOpen(false);
    } catch (failure) {
      setError(failure instanceof Error ? failure.message : String(failure));
    } finally {
      setBusy(false);
    }
  };

  const choose = async (ref: MediaRef) => {
    // Si aún no está en memoria (se subió en otra sesión y no se usaba), se trae para poder probarlo.
    if (ref.kind === 'image' && !media.images[ref.id]) media.images[ref.id] = mediaUrl(token, ref.id);
    if (ref.kind === 'audio' && !media.audio[ref.id]) {
      const response = await fetch(mediaUrl(token, ref.id));
      media.audio[ref.id] = await response.arrayBuffer();
    }
    onChange(ref.id);
    setOpen(false);
  };

  return (
    <div>
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        {current ? <Preview media={current} token={token} /> : <span style={{ color: EDITOR.muted }}>{kind === 'image' ? 'Sin foto' : 'Sin audio'}</span>}
        <span style={{ flex: 1 }} />
        <button style={button()} onClick={() => setOpen(!open)}>
          {open ? 'Cerrar' : 'Elegir…'}
        </button>
      </div>
      {open && (
        <div style={library.length ? grid(kind) : undefined}>
          {library.map((ref) => (
            <button key={ref.id} style={tile(ref.id === value)} onClick={() => void choose(ref)} title={`${ref.name} · ${kb(ref.bytes)}`}>
              <Preview media={ref} token={token} />
            </button>
          ))}
        </div>
      )}
      {open && (
        <>
          <button style={{ ...button('primary'), marginTop: 8, width: '100%' }} disabled={busy} onClick={() => fileInput.current?.click()}>
            {busy ? 'Subiendo…' : kind === 'image' ? 'Subir una foto' : 'Subir un audio'}
          </button>
          <p style={hint}>{kind === 'image' ? 'Se achica a 1600 px antes de subir.' : 'MP3, M4A o AAC. Pesa en la descarga de ella: mejor cortos y en mono.'}</p>
        </>
      )}
      {error && <p style={{ ...hint, color: '#f19a9a' }}>{error}</p>}
      <input
        ref={fileInput}
        type="file"
        accept={kind === 'image' ? 'image/*' : 'audio/*'}
        style={{ display: 'none' }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) void upload(file);
          e.target.value = '';
        }}
      />
    </div>
  );
}

function Preview({ media, token }: { media: MediaRef; token: string }) {
  if (media.kind === 'image') return <img src={mediaUrl(token, media.id)} alt={media.name} style={thumb} />;
  return (
    <span style={{ display: 'flex', flexDirection: 'column', gap: 4, minWidth: 0 }}>
      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap', maxWidth: 200 }}>♪ {media.name}</span>
      <audio src={mediaUrl(token, media.id)} controls preload="none" style={{ width: 200, height: 28 }} />
    </span>
  );
}

const thumb: CSSProperties = { width: 56, height: 56, objectFit: 'cover', borderRadius: 4, display: 'block' };
const grid = (kind: 'image' | 'audio'): CSSProperties => ({
  display: 'grid',
  gridTemplateColumns: kind === 'image' ? 'repeat(4, 1fr)' : '1fr',
  gap: 6,
  marginTop: 8,
  maxHeight: 240,
  overflowY: 'auto',
});
const tile = (active: boolean): CSSProperties => ({
  padding: 3,
  borderRadius: 6,
  border: `2px solid ${active ? EDITOR.accent : 'transparent'}`,
  background: 'transparent',
  color: EDITOR.text,
  cursor: 'pointer',
  textAlign: 'left',
});
