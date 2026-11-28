import { useEffect, useMemo, useState, type CSSProperties } from 'react';
import { BoxGeometry, BufferAttribute, CanvasTexture, SRGBColorSpace, Color, CylinderGeometry, ExtrudeGeometry, Shape, TorusGeometry, type BufferGeometry } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { jukeboxSpot } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import { FABLE_SECONDS } from '@shared/dance.ts';
import { changeJukebox, finishJukebox, jukeboxTime, JUKEBOX_IDLE, nearJukebox } from '@shared/jukebox.ts';
import type { SongPlayer } from '../couple/SongPlayer';
import type { Connection } from '../net/Connection';
import { coupleView } from '../couple/Couple';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';

function jukeboxGeometry() {
  const parts: BufferGeometry[] = [];
  const add = (geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0) => {
    const g = geometry.index ? geometry.toNonIndexed() : geometry;
    if (g !== geometry) geometry.dispose();
    g.translate(x, y, z); const rgb = new Color(color), colors = new Float32Array(g.attributes.position.count * 3);
    for (let i = 0; i < colors.length; i += 3) rgb.toArray(colors, i);
    g.setAttribute('color', new BufferAttribute(colors, 3)); g.deleteAttribute('uv'); parts.push(g);
  };
  const outline = new Shape(); outline.moveTo(-.5, 0); outline.lineTo(.5, 0); outline.lineTo(.5, 1.02); outline.absarc(0, 1.02, .5, 0, Math.PI, false); outline.lineTo(-.5, 0);
  add(new ExtrudeGeometry(outline, { depth: .4, bevelEnabled: true, bevelSize: .025, bevelThickness: .02, bevelSegments: 1, steps: 1, curveSegments: 16 }), '#704a42', 0, .05, -.2);
  add(new BoxGeometry(.86, 1.02, .05), '#efd3a6', 0, .58, .23);
  add(new BoxGeometry(.66, .62, .06), '#2e3036', 0, .49, .27);
  for (let x = -.26; x <= .27; x += .065) add(new BoxGeometry(.015, .52, .02), '#b88d68', x, .49, .31);
  add(new BoxGeometry(.58, .18, .06), '#4b7571', 0, .94, .28);
  for (let i = 0; i < 5; i++) add(new BoxGeometry(.055, .055, .035), '#f8deae', -.2 + i * .1, .93, .33);
  const arch = new TorusGeometry(.41, .035, 6, 28, Math.PI); add(arch, '#e6b571', 0, 1.07, .27);
  add(new BoxGeometry(.07, .9, .065), '#e6b571', -.41, .62, .27); add(new BoxGeometry(.07, .9, .065), '#e6b571', .41, .62, .27);
  const disc = new CylinderGeometry(.22, .22, .035, 24); disc.rotateX(Math.PI / 2); add(disc, '#252b32', 0, 1.19, .25);
  const label = new CylinderGeometry(.08, .08, .04, 20); label.rotateX(Math.PI / 2); add(label, '#cc8295', 0, 1.19, .28);
  add(new BoxGeometry(.98, .12, .5), '#493c39', 0, .06, 0);
  const merged = mergeGeometries(parts)!; parts.forEach(part => part.dispose()); return merged;
}

export function JukeboxModel({ house, playing, onOpen }: { house: Item; playing: boolean; onOpen?: () => void }) {
  const geometry = useMemo(jukeboxGeometry, []), spot = jukeboxSpot(house);
  const title = useMemo(() => {
    const canvas = document.createElement('canvas'); canvas.width = 256; canvas.height = 64;
    const context = canvas.getContext('2d')!; context.fillStyle = '#344b48'; context.fillRect(0, 0, 256, 64); context.fillStyle = '#f5d5a0'; context.font = '600 34px Georgia'; context.textAlign = 'center'; context.textBaseline = 'middle'; context.fillText('F A B L E', 128, 35);
    const texture = new CanvasTexture(canvas); texture.colorSpace = SRGBColorSpace; return texture;
  }, []);
  useEffect(() => () => title.dispose(), [title]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <group position={[spot.x, .02, spot.z]} rotation-y={spot.yaw} scale={house.s}>
    <mesh geometry={geometry} onClick={event => { event.stopPropagation(); onOpen?.(); }}><meshLambertMaterial vertexColors /></mesh>
    <mesh position={[0, .79, .35]}><planeGeometry args={[.56, .12]} /><meshBasicMaterial map={title} /></mesh>
    <mesh position={[0, 1.19, .311]}><circleGeometry args={[.025, 12]} /><meshBasicMaterial color={playing ? '#fff0c7' : '#b7788e'} /></mesh>
  </group>;
}

const timeLabel = (seconds: number) => `${Math.floor(seconds / 60)}:${Math.floor(seconds % 60).toString().padStart(2, '0')}`;
const readVolume = () => { try { const value = localStorage.getItem('casita.rocola.volumen'); return value === null ? .45 : Math.max(0, Math.min(1, Number(value) || 0)); } catch { return .45; } };

export function useJukebox(song: SongPlayer, net: Connection | null, hidden: boolean, house: Item | undefined) {
  const [local, setLocal] = useState({ ...JUKEBOX_IDLE });
  const [open, setOpen] = useState(false), [volume, setVolume] = useState(readVolume), [audioError, setAudioError] = useState(false), [, setTick] = useState(0);
  // A local studio/game without a room uses the same controls with a local clock.
  const [, setVersion] = useState(0);
  useEffect(() => net?.subscribe(() => setVersion(v => v + 1)), [net]);
  const state = net?.jukebox ?? local, now = net?.serverNow() ?? performance.now(), elapsed = jukeboxTime(state, now);
  const playing = state.playing && elapsed < FABLE_SECONDS;
  const syncAudio = () => {
    if (net && !net.clockReady || hidden || !state.playing || jukeboxTime(state, net?.serverNow() ?? performance.now()) >= FABLE_SECONDS) { song.stopBackground(); return; }
    const current = net?.serverNow() ?? performance.now(); setAudioError(false);
    void song.startBackground(jukeboxTime(state, current), Math.max(0, state.updatedAt - current) / 1000, volume).then(ok => { if (!ok) setAudioError(true); });
  };
  useEffect(() => { syncAudio(); return () => song.stopBackground(); }, [song, state, hidden, net?.clockReady]);
  useEffect(() => { song.setBackgroundVolume(volume); try { localStorage.setItem('casita.rocola.volumen', String(volume)); } catch { /* Volume still works without storage. */ } }, [song, volume]);
  useEffect(() => { const timer = window.setInterval(() => { setTick(t => t + 1); if (!net) setLocal(state => finishJukebox(state, performance.now())); }, 400); return () => clearInterval(timer); }, [net]);
  useEffect(() => { const visible = () => { if (document.visibilityState === 'visible') syncAudio(); }; document.addEventListener('visibilitychange', visible); return () => document.removeEventListener('visibilitychange', visible); }, [song, state, hidden, volume]);
  const spot = house && jukeboxSpot(house), seat = net ? net.seat : 0;
  const canUse = () => !hidden && !!spot && seat !== null && nearJukebox({ x: coupleView.x[seat], z: coupleView.z[seat] }, spot);
  const near = canUse();
  useEffect(() => { if (!near) setOpen(false); }, [near]);
  const command = (command: 'play' | 'pause' | 'restart') => {
    if (!canUse()) { setOpen(false); return; }
    song.unlock(); if (net) net.send({ type: 'jukebox', command }); else setLocal(s => changeJukebox(s, command, performance.now()));
  };
  return { playing, open: () => { if (canUse()) { song.unlock(); setOpen(true); } }, controls: hidden ? null : <>
    {open && near && <section style={panel} aria-label="Rocola" onPointerDown={e => e.stopPropagation()}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}><span style={{ font: `600 11px ${SANS}`, letterSpacing: '.15em', color: PALETTE.candle }}>NUESTRA ROCOLA</span><button style={button} aria-label="Cerrar rocola" onClick={() => setOpen(false)}>✕</button></div>
      <h2 style={{ font: `500 30px Georgia`, margin: '4px 0' }}>Fable</h2><p style={{ margin: '0 0 14px', font: `12px ${SANS}`, color: COLORS.muted }}>Øneheart · reidenshi · Antent</p>
      <progress aria-label="Progreso de Fable" max={FABLE_SECONDS} value={elapsed} style={{ width: '100%', height: 5, accentColor: PALETTE.candle }} />
      <div style={{ display: 'flex', justifyContent: 'space-between', font: `11px ${SANS}`, margin: '5px 0 14px', color: COLORS.muted }}><span>{timeLabel(elapsed)}</span><span>{timeLabel(FABLE_SECONDS)}</span></div>
      <div style={{ display: 'flex', gap: 8 }}><button style={{ ...button, flex: 1, background: COLORS.candle, color: COLORS.onCandle }} disabled={!!net && net.status !== 'online'} onClick={() => command(playing ? 'pause' : 'play')}>{playing ? '❚❚ Pausar' : '▶ Reproducir'}</button><button style={button} disabled={!!net && net.status !== 'online'} onClick={() => command('restart')}>↺ Reiniciar</button></div>
      <label style={{ display: 'flex', gap: 10, alignItems: 'center', font: `12px ${SANS}`, marginTop: 16 }}>Volumen<input aria-label="Volumen de la rocola" type="range" min="0" max="1" step=".01" value={volume} onChange={e => setVolume(Number(e.target.value))} style={{ minWidth: 0, flex: 1, accentColor: PALETTE.candle, height: 32 }} /><span>{Math.round(volume * 100)}%</span></label>
      <p style={{ font: `11px/1.5 ${SANS}`, color: COLORS.muted, margin: '8px 0 0' }}>{net ? 'Suena una vez para los dos. El volumen se ajusta en tu teléfono.' : 'La canción suena una vez y se detiene.'}</p>
      {audioError && <button style={{ ...button, marginTop: 10 }} onClick={syncAudio}>Reintentar sonido</button>}
    </section>}
  </> };
}
const button: CSSProperties = { minHeight: 44, borderRadius: 12, padding: '8px 14px', border: `1px solid ${alpha(PALETTE.pink, .35)}`, background: alpha(PALETTE.pink, .1), color: COLORS.text, font: `600 13px ${SANS}`, touchAction: 'manipulation', cursor: 'pointer' };
const panel: CSSProperties = { boxSizing: 'border-box', position: 'fixed', top: 'calc(max(12px, env(safe-area-inset-top)) + 98px)', right: 12, width: 'min(340px, calc(100vw - 24px))', maxHeight: 'calc(100vh - 230px)', overflowY: 'auto', padding: 18, borderRadius: 20, background: alpha(PALETTE.dusk, .97), border: `1px solid ${alpha(PALETTE.pink, .35)}`, boxShadow: '0 18px 60px #0006', color: COLORS.text, zIndex: 4 };
