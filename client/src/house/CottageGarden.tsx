import { useEffect, useMemo, useRef, useState, useSyncExternalStore, type CSSProperties } from 'react';
import { useFrame } from '@react-three/fiber';
import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, SphereGeometry, Vector3, type BufferGeometry } from 'three';
import { SIDE_GARDEN } from '@shared/world/cottage.ts';
import { COTTAGE_GARDEN_KIND, GARDEN_SEEDS, canReachGarden, gardenKey, gardenPlot, gardenState, plantGarden, waterGarden, type GardenSeed } from '@shared/world/cottageGarden.ts';
import type { Item } from '@shared/world/types.ts';
import type { Seat } from '@shared/protocol.ts';
import { createRandom } from '@shared/random.ts';
import { bake, piece, place } from '../garden/assets';
import { coupleView } from '../couple/Couple';
import type { KeepStore } from '../keep/store';
import type { Connection } from '../net/Connection';
import { useContextAction } from '../ui/ContextActions';
import { COLORS, PALETTE, SANS, alpha } from '../ui/theme';
import { fading } from '../world/WorldScene';

export type CottageGardenStore = Pick<KeepStore, 'get' | 'set' | 'subscribe' | 'getVersion'>;
export type GardenSelection = number | null;
const nothing = () => () => {}, zero = () => 0;
const plantMaterial = fading(new MeshLambertMaterial({ vertexColors: true }));
const waterMaterial = new MeshBasicMaterial({ color: '#abd9e3', transparent: true, opacity: .8 });
const dropGeometry = new SphereGeometry(.025, 4, 2);
const here = (seat: Seat) => ({ x: coupleView.x[seat], z: coupleView.z[seat] });
const occupied = (net?: Connection | null) => !!net?.together || !!net?.dance || !!net?.proposal;

function plantMeshes(seed: GardenSeed) {
  const random = createRandom(`jardincito:${seed}`), leaves: BufferGeometry[] = [], blooms: BufferGeometry[] = [];
  const color = GARDEN_SEEDS.find(s => s.id === seed)!.color;
  for (const [x, z] of [[-.28, -.32], [.28, -.32], [0, 0], [-.28, .32], [.28, .32]]) {
    const height = seed === 'lavanda' ? .43 : .32;
    leaves.push(place(piece(new CylinderGeometry(.014, .018, height, 4, 1, true), '#537b58', random), x, height / 2, z));
    for (const side of [-1, 1]) leaves.push(place(piece(new ConeGeometry(.11, .18, 4, 1, true), '#76996e', random), x + side * .055, .12, z, undefined, new Vector3(1, .6, .6)));
    if (seed === 'lavanda') blooms.push(place(piece(new CylinderGeometry(.05, .045, .18, 5), color, random), x, height, z));
    else if (seed === 'rosas') blooms.push(place(piece(new SphereGeometry(.105, 6, 4), color, random), x, height, z));
    else {
      blooms.push(place(piece(new SphereGeometry(.045, 5, 3), '#e7ba65', random), x, height, z));
      for (let i = 0; i < 6; i++) { const a = i * Math.PI / 3; blooms.push(place(piece(new SphereGeometry(.06, 4, 2), color, random), x + Math.cos(a) * .072, height, z + Math.sin(a) * .072, undefined, new Vector3(1, .45, 1))); }
    }
  }
  return { leaves: bake(leaves), blooms: bake(blooms) };
}

function Plot({ keep, house, index, selected, onSelect, enabled, seat, net }: {
  keep: CottageGardenStore; house: Item; index: number; selected: GardenSelection; onSelect: (index: number) => void; enabled: boolean; seat: Seat; net?: Connection | null;
}) {
  useSyncExternalStore(keep.subscribe, keep.getVersion);
  const state = gardenState(keep.get(COTTAGE_GARDEN_KIND, gardenKey(house, index)), Date.now());
  const built = useMemo(() => state.seed ? plantMeshes(state.seed) : null, [state.seed]);
  useEffect(() => () => { built?.leaves.dispose(); built?.blooms.dispose(); }, [built]);
  const foliage = useRef<Mesh>(null), flowers = useRef<Mesh>(null);
  const splash = useMemo(() => {
    const group = new Group();
    for (let i = 0; i < 10; i++) group.add(new Mesh(dropGeometry, waterMaterial));
    return group;
  }, []);
  useFrame(() => {
    const current = gardenState(keep.get(COTTAGE_GARDEN_KIND, gardenKey(house, index)), Date.now());
    if (foliage.current) foliage.current.scale.set(.7 + current.growth * .3, .35 + current.growth * .65, .7 + current.growth * .3);
    if (flowers.current) { flowers.current.visible = current.growth > .35; flowers.current.scale.setScalar(Math.max(.001, (current.growth - .35) / .65)); }
    const elapsed = (Date.now() - current.wateredAt) / 1000;
    splash.visible = current.wateredAt > 0 && elapsed >= 0 && elapsed < 1.6;
    if (splash.visible) splash.children.forEach((drop, i) => {
      const u = (elapsed * 1.4 + i / 10) % 1, a = i * 2.4;
      drop.position.set(.45 * (1 - u) + Math.cos(a) * u * .3, .85 * (1 - u) + .04, Math.sin(a) * u * .36);
    });
  });
  return <group position={[SIDE_GARDEN.x, SIDE_GARDEN.height + .025, SIDE_GARDEN.zs[index]]}>
    {built && <><mesh ref={foliage} geometry={built.leaves} material={plantMaterial} /><mesh ref={flowers} geometry={built.blooms} material={plantMaterial} /></>}
    <primitive object={splash} />
    <mesh onClick={event => {
      if (!enabled || occupied(net) || !canReachGarden(house, index, here(seat)) || coupleView.seat[seat] !== null) return;
      event.stopPropagation(); onSelect(index);
    }}>
      <boxGeometry args={[SIDE_GARDEN.width, .08, SIDE_GARDEN.length]} />
      <meshBasicMaterial color={COLORS.candle} transparent opacity={.22} visible={selected === index} depthWrite={false} />
    </mesh>
  </group>;
}

export function CottageGardenPlants(props: { keep: CottageGardenStore; house: Item; selected: GardenSelection; onSelect: (index: number) => void; enabled: boolean; seat: Seat; net?: Connection | null }) {
  const { house } = props;
  return <group position={[house.x, 0, house.z]} rotation-y={house.r} scale={house.s}>{SIDE_GARDEN.zs.map((_, index) => <Plot key={index} {...props} index={index} />)}</group>;
}

export function CottageGardenControls({ keep, house, seat, selected, onSelect, enabled, net }: {
  keep: CottageGardenStore; house: Item; seat: Seat; selected: GardenSelection; onSelect: (selection: GardenSelection) => void; enabled: boolean; net?: Connection | null;
}) {
  useSyncExternalStore(keep.subscribe, keep.getVersion);
  useSyncExternalStore(net?.subscribe ?? nothing, net?.getVersion ?? zero);
  const [near, setNear] = useState<GardenSelection>(null), [now, setNow] = useState(Date.now), [choosing, setChoosing] = useState(false);
  const canUse = (index: number) => enabled && !occupied(net) && coupleView.seat[seat] === null && canReachGarden(house, index, here(seat));
  useEffect(() => {
    const check = () => {
      let closest: GardenSelection = null, distance = Infinity;
      SIDE_GARDEN.zs.forEach((_, index) => { const at = gardenPlot(house, index), d = Math.hypot(at.x - here(seat).x, at.z - here(seat).z); if (canUse(index) && d < distance) { closest = index; distance = d; } });
      setNear(closest);
      if (selected !== null && !canUse(selected)) onSelect(null);
      if (selected !== null) setNow(Date.now());
    };
    check(); const timer = window.setInterval(check, 250); return () => clearInterval(timer);
  }, [house, seat, enabled, net, selected, onSelect]);
  useEffect(() => { setChoosing(false); }, [selected]);
  useContextAction(near !== null && selected === null && canUse(near) ? {
    id: 'jardincito', icon: '🌱', label: 'Nuestro jardín', priority: 5,
    distance: () => { const at = gardenPlot(house, near); return Math.hypot(at.x - here(seat).x, at.z - here(seat).z); },
    run: () => { if (canUse(near)) onSelect(near); },
  } : null);
  if (selected === null || !canUse(selected)) return null;
  const key = gardenKey(house, selected), thing = keep.get(COTTAGE_GARDEN_KIND, key), state = gardenState(thing, now);
  const name = GARDEN_SEEDS.find(s => s.id === state.seed)?.label;
  const plant = (seed: GardenSeed) => {
    if (!canUse(selected)) return;
    const fields = plantGarden(seed, Date.now()); if (fields) keep.set(COTTAGE_GARDEN_KIND, key, fields);
    setChoosing(false); setNow(Date.now());
  };
  const water = () => {
    if (!canUse(selected)) return;
    const fields = waterGarden(keep.get(COTTAGE_GARDEN_KIND, key), Date.now());
    if (fields) keep.set(COTTAGE_GARDEN_KIND, key, fields);
    setNow(Date.now());
  };
  return <section style={panel} role="dialog" aria-label="Nuestro jardincito" onPointerDown={event => event.stopPropagation()}>
    <header style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: 8 }}><h2 style={{ font: `600 16px ${SANS}`, margin: 0 }}>Nuestro jardincito</h2><button style={close} aria-label="Cerrar jardín" onClick={() => onSelect(null)}>✕</button></header>
    <div style={{ display: 'flex', gap: 6, marginBottom: 10 }}>{SIDE_GARDEN.zs.map((_, index) => <button key={index} style={{ ...tab, background: index === selected ? alpha(PALETTE.candle, .18) : 'transparent' }} aria-pressed={index === selected} disabled={!canUse(index)} onClick={() => onSelect(index)}>Parcela {index + 1}</button>)}</div>
    {state.stage === 'empty' || choosing ? <>
      <p style={hint}>Elijan qué quieren ver florecer aquí.</p>
      <div style={{ display: 'flex', gap: 6 }}>{GARDEN_SEEDS.map(seed => <button key={seed.id} style={{ ...tab, minHeight: 52 }} onClick={() => plant(seed.id)}><span style={{ color: seed.color, display: 'block', fontSize: 18 }} aria-hidden="true">✿</span>{seed.label}</button>)}</div>
    </> : <>
      <p style={hint}><strong style={{ color: COLORS.text }}>{name}</strong> · {state.stage === 'seeded' ? 'Un poquito de agua y empezarán a crecer.' : state.stage === 'growing' ? 'Ya tienen agua. Están creciendo…' : 'Florecieron. Este rincón lo cuidaron ustedes ♡'}</p>
      {state.stage === 'seeded' && <button style={primary} onClick={water}>💧 Regar</button>}
      {state.stage === 'growing' && <div role="progressbar" aria-label="Crecimiento de las flores" aria-valuenow={Math.round(state.growth * 100)} aria-valuemin={0} aria-valuemax={100} style={{ height: 5, background: COLORS.surface, borderRadius: 4, margin: '14px 0' }}><div style={{ width: `${state.growth * 100}%`, height: '100%', borderRadius: 4, background: '#9ebc93' }} /></div>}
      <button style={{ ...tab, width: '100%', marginTop: 8 }} onClick={() => setChoosing(true)}>Cambiar flores</button>
    </>}
  </section>;
}
const panel: CSSProperties = { position: 'fixed', left: '50%', transform: 'translateX(-50%)', bottom: 'calc(max(24px, env(safe-area-inset-bottom)) + 140px)', width: 'calc(100% - 24px)', maxWidth: 350, boxSizing: 'border-box', padding: '10px 14px 14px', borderRadius: 20, background: COLORS.panel, border: `1px solid ${COLORS.line}`, color: COLORS.text, font: `14px ${SANS}`, zIndex: 4, boxShadow: '0 12px 35px #100b1b55' };
const tab: CSSProperties = { flex: 1, minHeight: 44, borderRadius: 12, border: `1px solid ${COLORS.line}`, color: COLORS.text, background: COLORS.surface, font: `500 12px ${SANS}`, padding: '5px 7px', touchAction: 'manipulation', cursor: 'pointer' };
const close: CSSProperties = { ...tab, flex: 'none', width: 40, background: 'transparent', border: 'none', fontSize: 18 };
const primary: CSSProperties = { ...tab, width: '100%', background: COLORS.candle, color: COLORS.onCandle, fontWeight: 600, fontSize: 14 };
const hint: CSSProperties = { color: COLORS.muted, fontSize: 13, lineHeight: 1.5, margin: '4px 0 10px' };
