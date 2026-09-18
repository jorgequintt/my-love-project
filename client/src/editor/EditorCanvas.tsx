import { useEffect, useMemo, useRef, type MutableRefObject } from 'react';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { Html, OrbitControls } from '@react-three/drei';
import {
  CircleGeometry,
  ConeGeometry,
  DoubleSide,
  Group,
  MOUSE,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  Plane,
  Raycaster,
  RingGeometry,
  Vector2,
  Vector3,
} from 'three';
import type { OrbitControls as OrbitControlsImpl } from 'three-stdlib';
import { CATALOG } from '@shared/world/catalog.ts';
import { newId, type AssetType, type WorldDoc } from '@shared/world/types.ts';
import type { EventDirector } from '../events/director';
import { EffectsLayer } from '../events/EventOverlay';
import { PALETTE } from '../ui/theme';
import type { LiveAtmosphere } from '../world/atmosphere';
import { assetGeometry } from '../world/builders';
import { WorldScene, type LayerData } from '../world/WorldScene';
import { createItem, placed, removeItems, updateItems, updateZone, withItems, type DocChange, type ItemRef, type Selection, type Tool } from './model';
import { CANVAS_COLOR } from '../experience/BaseScene';

export type BrushSettings = { types: AssetType[]; radius: number; density: number };
export type EraseFilter = 'small' | 'all' | 'brush';
export type PlaceOptions = { randomRotation: boolean; sizeFactor: number };
export type CameraMemory = { position: Vector3; target: Vector3 };

type Props = {
  doc: WorldDoc;
  change: DocChange;
  endGesture: () => void;
  tool: Tool;
  selection: Selection;
  setSelection: (selection: Selection) => void;
  placeType: AssetType;
  placeOptions: PlaceOptions;
  brush: BrushSettings;
  eraseFilter: EraseFilter;
  atmosphere: LiveAtmosphere;
  director: EventDirector;
  cameraMemory: MutableRefObject<CameraMemory | null>;
};

export function EditorCanvas(props: Props) {
  return (
    <Canvas {...CANVAS_COLOR} dpr={[1, 2]} camera={{ fov: 45, near: 0.1, far: 800, position: [0, 30, 38] }} onContextMenu={(e) => e.preventDefault()}>
      <EditorScene {...props} />
    </Canvas>
  );
}

type GizmoData = { gizmo: 'zone' | 'pond' | 'spawn'; id?: string } | { gizmo: 'path'; id: string; index: number };

type Drag =
  | { kind: 'items'; start: Vector3; originals: Map<string, { x: number; z: number }>; refs: ItemRef[] }
  | { kind: 'zone' | 'pond'; id: string; offset: Vector3 }
  | { kind: 'path'; id: string; index: number }
  | { kind: 'spawn' }
  | { kind: 'paint' | 'erase'; last: Vector3; at: number };

const UP = new Vector3(0, 1, 0);
const PAINT_INTERVAL_MS = 90;

function EditorScene(props: Props) {
  const { doc, tool, selection, atmosphere, director } = props;
  const camera = useThree((state) => state.camera);
  const canvas = useThree((state) => state.gl.domElement);
  const controls = useRef<OrbitControlsImpl>(null);
  const world = useRef<Group>(null);
  const gizmos = useRef<Group>(null);
  const brushRing = useRef<Mesh>(null);
  const ghost = useRef<Mesh>(null);
  const live = useRef(props);
  live.current = props;

  // La cámara vuelve a donde estaba al regresar de probar.
  useEffect(() => {
    const memory = props.cameraMemory.current;
    if (memory && controls.current) {
      camera.position.copy(memory.position);
      controls.current.target.copy(memory.target);
      controls.current.update();
    } else if (controls.current) {
      controls.current.target.set(doc.spawn.x, 0, doc.spawn.z - 8);
      camera.position.set(doc.spawn.x, 26, doc.spawn.z + 22);
      controls.current.update();
    }
    const memoryRef = props.cameraMemory;
    return () => {
      if (controls.current) memoryRef.current = { position: camera.position.clone(), target: controls.current.target.clone() };
    };
    // Solo al montar y desmontar.
  }, []);

  useEffect(() => atmosphere.setBase(doc.atmosphere), [atmosphere, doc.atmosphere]);

  // Interacción con el mouse: el botón izquierdo es de la herramienta; el derecho gira y la rueda acerca.
  useEffect(() => {
    const raycaster = new Raycaster();
    const pointer = new Vector2();
    const ground = new Plane(UP, 0);
    const hit = new Vector3();
    let drag: Drag | null = null;

    const aim = (event: PointerEvent) => {
      const rect = canvas.getBoundingClientRect();
      pointer.set(((event.clientX - rect.left) / rect.width) * 2 - 1, -((event.clientY - rect.top) / rect.height) * 2 + 1);
      raycaster.setFromCamera(pointer, camera);
      return raycaster.ray.intersectPlane(ground, hit) ? hit.clone() : null;
    };
    const pickGizmo = (): GizmoData | null => {
      if (!gizmos.current) return null;
      for (const intersection of raycaster.intersectObject(gizmos.current, true)) {
        const data = intersection.object.userData as Partial<GizmoData>;
        if (data.gizmo) return data as GizmoData;
      }
      return null;
    };
    const pickItem = (): ItemRef | null => {
      if (!world.current) return null;
      for (const intersection of raycaster.intersectObject(world.current, true)) {
        const data = intersection.object.userData as Partial<LayerData>;
        if (data.ids && intersection.instanceId !== undefined) return { type: data.type!, id: data.ids[intersection.instanceId] };
      }
      return null;
    };
    const startDrag = (next: Drag) => {
      drag = next;
      if (controls.current) controls.current.enabled = false;
    };

    const selectGizmo = (gizmo: GizmoData, point: Vector3 | null) => {
      const { doc, setSelection } = live.current;
      if (gizmo.gizmo === 'zone') {
        const zone = doc.zones.find((z) => z.id === gizmo.id)!;
        setSelection({ kind: 'zone', id: zone.id });
        if (point) startDrag({ kind: 'zone', id: zone.id, offset: new Vector3(zone.x - point.x, 0, zone.z - point.z) });
      } else if (gizmo.gizmo === 'pond') {
        const pond = doc.ponds.find((p) => p.id === gizmo.id)!;
        setSelection({ kind: 'pond', id: pond.id });
        if (point) startDrag({ kind: 'pond', id: pond.id, offset: new Vector3(pond.x - point.x, 0, pond.z - point.z) });
      } else if (gizmo.gizmo === 'path') {
        setSelection({ kind: 'path', id: gizmo.id, point: gizmo.index });
        startDrag({ kind: 'path', id: gizmo.id, index: gizmo.index });
      } else {
        setSelection({ kind: 'spawn' });
        startDrag({ kind: 'spawn' });
      }
    };

    const paint = (point: Vector3) => {
      const { brush, change } = live.current;
      if (brush.types.length === 0) return;
      change(
        (doc) => {
          let next = doc;
          const attempts = Math.max(1, Math.round(brush.radius * brush.radius * brush.density * 3));
          for (let i = 0; i < attempts; i++) {
            const type = brush.types[Math.floor(Math.random() * brush.types.length)];
            const angle = Math.random() * Math.PI * 2;
            const r = Math.sqrt(Math.random()) * brush.radius;
            const x = point.x + Math.cos(angle) * r;
            const z = point.z + Math.sin(angle) * r;
            const spacing = CATALOG[type].spacing;
            const crowded = (next.objects[type] ?? []).some((item) => Math.abs(item.x - x) < spacing && Math.abs(item.z - z) < spacing && Math.hypot(item.x - x, item.z - z) < spacing);
            if (crowded) continue;
            next = withItems(next, type, (items) => [...items, createItem(type, x, z, { randomRotation: true, sizeFactor: 1 })]);
          }
          return next;
        },
        { gesture: true },
      );
    };

    const erase = (point: Vector3) => {
      const { brush, eraseFilter, change } = live.current;
      change(
        (doc) => {
          const refs: ItemRef[] = [];
          for (const [type, items] of Object.entries(doc.objects) as [AssetType, NonNullable<WorldDoc['objects'][AssetType]>][]) {
            const allowed = eraseFilter === 'all' || (eraseFilter === 'small' ? CATALOG[type].collide === null : brush.types.includes(type));
            if (!allowed) continue;
            for (const item of items) if (Math.hypot(item.x - point.x, item.z - point.z) <= brush.radius) refs.push({ type, id: item.id });
          }
          return refs.length ? removeItems(doc, refs) : doc;
        },
        { gesture: true },
      );
    };

    const onDown = (event: PointerEvent) => {
      if (event.button !== 0) return;
      const point = aim(event);
      const { tool, doc, selection, setSelection, change, placeType, placeOptions } = live.current;
      canvas.setPointerCapture(event.pointerId);

      if (tool === 'paint' || tool === 'erase') {
        if (!point) return;
        startDrag({ kind: tool, last: point, at: performance.now() });
        if (tool === 'paint') paint(point);
        else erase(point);
        return;
      }
      if (tool === 'place') {
        if (!point) return;
        const item = createItem(placeType, point.x, point.z, placeOptions);
        change((d) => withItems(d, placeType, (items) => [...items, item]));
        return;
      }

      const gizmo = pickGizmo();
      if (gizmo) {
        selectGizmo(gizmo, point);
        return;
      }

      if (tool === 'select') {
        const item = pickItem();
        if (!item) {
          setSelection(null);
          return;
        }
        const current = selection?.kind === 'items' ? selection.refs : [];
        const already = current.some((r) => r.id === item.id);
        if (event.shiftKey) {
          setSelection({ kind: 'items', refs: already ? current.filter((r) => r.id !== item.id) : [...current, item] });
          return;
        }
        const refs = already ? current : [item];
        setSelection({ kind: 'items', refs });
        if (!point) return;
        const originals = new Map<string, { x: number; z: number }>();
        for (const ref of refs) {
          const found = doc.objects[ref.type]?.find((i) => i.id === ref.id);
          if (found) originals.set(ref.id, { x: found.x, z: found.z });
        }
        startDrag({ kind: 'items', start: point, originals, refs });
        return;
      }

      if (!point) return;
      if (tool === 'path') {
        const path = selection?.kind === 'path' ? doc.paths.find((p) => p.id === selection.id) : null;
        if (path) {
          const index = path.points.length;
          change((d) => ({ ...d, paths: d.paths.map((p) => (p.id === path.id ? { ...p, points: [...p.points, placed(point.x, point.z)] } : p)) }));
          setSelection({ kind: 'path', id: path.id, point: index });
        } else {
          const id = newId('s');
          change((d) => ({ ...d, paths: [...d.paths, { id, points: [placed(point.x, point.z)], width: 1.4 }] }));
          setSelection({ kind: 'path', id, point: 0 });
        }
      } else if (tool === 'pond') {
        const id = newId('e');
        change((d) => ({ ...d, ponds: [...d.ponds, { id, ...placed(point.x, point.z), radius: 3 }] }));
        setSelection({ kind: 'pond', id });
      } else if (tool === 'zone') {
        const id = newId('z');
        change((d) => ({
          ...d,
          zones: [...d.zones, { id, name: `Lugar ${d.zones.length + 1}`, ...placed(point.x, point.z), radius: 3, trigger: 'hand-in-hand', repeat: false, actions: [] }],
        }));
        setSelection({ kind: 'zone', id });
      } else if (tool === 'spawn') {
        change((d) => ({ ...d, spawn: { ...d.spawn, ...placed(point.x, point.z) } }), { gesture: true });
        setSelection({ kind: 'spawn' });
        startDrag({ kind: 'spawn' });
      }
    };

    const onMove = (event: PointerEvent) => {
      const point = aim(event);
      const { tool, placeType, brush, change } = live.current;
      if (brushRing.current) {
        brushRing.current.visible = !!point && (tool === 'paint' || tool === 'erase');
        if (point) brushRing.current.position.set(point.x, 0.06, point.z);
        brushRing.current.scale.setScalar(brush.radius);
        (brushRing.current.material as MeshBasicMaterial).color.set(tool === 'erase' ? '#f19a9a' : PALETTE.candle);
      }
      if (ghost.current) {
        ghost.current.visible = !!point && tool === 'place';
        if (point) ghost.current.position.set(point.x, 0, point.z);
        if (ghost.current.userData.type !== placeType) {
          ghost.current.geometry = assetGeometry(placeType, 0);
          ghost.current.userData.type = placeType;
        }
      }
      if (!drag || !point) return;

      switch (drag.kind) {
        case 'items': {
          const { start, originals, refs } = drag;
          change((d) => updateItems(d, refs, (item) => ({ ...item, ...placed(originals.get(item.id)!.x + point.x - start.x, originals.get(item.id)!.z + point.z - start.z) })), { gesture: true });
          break;
        }
        case 'zone': {
          const { id, offset } = drag;
          change((d) => updateZone(d, id, (zone) => ({ ...zone, ...placed(point.x + offset.x, point.z + offset.z) })), { gesture: true });
          break;
        }
        case 'pond': {
          const { id, offset } = drag;
          change((d) => ({ ...d, ponds: d.ponds.map((p) => (p.id === id ? { ...p, ...placed(point.x + offset.x, point.z + offset.z) } : p)) }), { gesture: true });
          break;
        }
        case 'path': {
          const { id, index } = drag;
          change(
            (d) => ({ ...d, paths: d.paths.map((p) => (p.id === id ? { ...p, points: p.points.map((q, i) => (i === index ? placed(point.x, point.z) : q)) } : p)) }),
            { gesture: true },
          );
          break;
        }
        case 'spawn':
          change((d) => ({ ...d, spawn: { ...d.spawn, ...placed(point.x, point.z) } }), { gesture: true });
          break;
        case 'paint':
        case 'erase': {
          const moved = point.distanceTo(drag.last);
          if (moved < brush.radius * 0.35 && performance.now() - drag.at < PAINT_INTERVAL_MS) break;
          drag.last = point;
          drag.at = performance.now();
          if (drag.kind === 'paint') paint(point);
          else erase(point);
          break;
        }
      }
    };

    const onUp = () => {
      if (!drag) return;
      drag = null;
      if (controls.current) controls.current.enabled = true;
      live.current.endGesture();
    };

    canvas.addEventListener('pointerdown', onDown);
    canvas.addEventListener('pointermove', onMove);
    window.addEventListener('pointerup', onUp);
    return () => {
      canvas.removeEventListener('pointerdown', onDown);
      canvas.removeEventListener('pointermove', onMove);
      window.removeEventListener('pointerup', onUp);
    };
  }, [camera, canvas]);

  // WASD o flechas mueven la cámara sobre el jardín, en la dirección en que mira.
  const keys = useMemo(() => new Set<string>(), []);
  useEffect(() => {
    const typing = (e: KeyboardEvent) => e.target instanceof HTMLInputElement || e.target instanceof HTMLTextAreaElement || e.target instanceof HTMLSelectElement;
    const down = (e: KeyboardEvent) => {
      if (!typing(e) && !e.ctrlKey && !e.metaKey) keys.add(e.code);
    };
    const up = (e: KeyboardEvent) => keys.delete(e.code);
    const clear = () => keys.clear();
    window.addEventListener('keydown', down);
    window.addEventListener('keyup', up);
    window.addEventListener('blur', clear);
    return () => {
      window.removeEventListener('keydown', down);
      window.removeEventListener('keyup', up);
      window.removeEventListener('blur', clear);
    };
  }, [keys]);

  useFrame((_, dt) => {
    const orbit = controls.current;
    if (!orbit) return;
    const forward = new Vector3().subVectors(orbit.target, camera.position).setY(0);
    if (forward.lengthSq() < 1e-6) return;
    forward.normalize();
    const right = new Vector3().crossVectors(forward, UP);
    const move = new Vector3();
    if (keys.has('KeyW') || keys.has('ArrowUp')) move.add(forward);
    if (keys.has('KeyS') || keys.has('ArrowDown')) move.sub(forward);
    if (keys.has('KeyD') || keys.has('ArrowRight')) move.add(right);
    if (keys.has('KeyA') || keys.has('ArrowLeft')) move.sub(right);
    if (move.lengthSq() === 0) return;
    const speed = Math.max(4, camera.position.distanceTo(orbit.target)) * 0.9 * dt;
    move.normalize().multiplyScalar(speed);
    camera.position.add(move);
    orbit.target.add(move);
    orbit.update();
  });

  const ghostMaterial = useMemo(() => new MeshLambertMaterial({ vertexColors: true, transparent: true, opacity: 0.55, depthWrite: false }), []);
  const ringGeometry = useMemo(() => new RingGeometry(0.96, 1, 64).rotateX(-Math.PI / 2), []);
  const ringMaterial = useMemo(() => new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, opacity: 0.9, depthTest: false }), []);

  return (
    <>
      <group ref={world}>
        <WorldScene doc={doc} atmosphere={atmosphere} />
      </group>
      <EffectsLayer effects={director.effects} />
      <group ref={gizmos}>
        <Gizmos doc={doc} selection={selection} tool={tool} />
      </group>
      <mesh ref={brushRing} geometry={ringGeometry} material={ringMaterial} visible={false} renderOrder={10} />
      <mesh ref={ghost} material={ghostMaterial} visible={false} userData={{}} />
      <OrbitControls
        ref={controls}
        makeDefault
        mouseButtons={{ LEFT: undefined as unknown as MOUSE, MIDDLE: MOUSE.PAN, RIGHT: MOUSE.ROTATE }}
        maxPolarAngle={Math.PI / 2 - 0.08}
        minDistance={2}
        maxDistance={140}
      />
    </>
  );
}

const zoneFill = new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, opacity: 0.12, depthWrite: false, side: DoubleSide });
const zoneFillSelected = new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, opacity: 0.28, depthWrite: false, side: DoubleSide });
const handle = new MeshBasicMaterial({ color: PALETTE.candle, depthTest: false });
const handleMuted = new MeshBasicMaterial({ color: PALETTE.pink, transparent: true, opacity: 0.8, depthTest: false });
const lineMaterial = new MeshBasicMaterial({ color: PALETTE.candle, transparent: true, opacity: 0.85, depthTest: false });
const walkLimit = new MeshBasicMaterial({ color: PALETTE.pink, transparent: true, opacity: 0.35, depthWrite: false });
const disc = new CircleGeometry(1, 48).rotateX(-Math.PI / 2);
const ring = new RingGeometry(0.97, 1, 64).rotateX(-Math.PI / 2);
const arrow = new ConeGeometry(0.35, 1, 4).rotateX(Math.PI / 2);

function Gizmos({ doc, selection, tool }: { doc: WorldDoc; selection: Selection; tool: Tool }) {
  const selectedItems = selection?.kind === 'items' ? selection.refs : [];
  const showPaths = tool === 'path' || selection?.kind === 'path';
  const showPonds = tool === 'pond' || selection?.kind === 'pond' || tool === 'select';

  return (
    <>
      <mesh geometry={ring} material={walkLimit} scale={doc.walkRadius} position-y={0.05} raycast={noRaycast} />

      {doc.zones.map((zone) => {
        const selected = selection?.kind === 'zone' && selection.id === zone.id;
        return (
          <group key={zone.id} position={[zone.x, 0.07, zone.z]}>
            <mesh geometry={disc} material={selected ? zoneFillSelected : zoneFill} scale={zone.radius} userData={{ gizmo: 'zone', id: zone.id }} />
            <mesh geometry={ring} material={lineMaterial} scale={zone.radius} raycast={noRaycast} />
            <Html position={[0, 0.4, 0]} center style={{ pointerEvents: 'none' }}>
              <span style={zoneLabel(selected)}>{zone.name}</span>
            </Html>
          </group>
        );
      })}

      {showPonds &&
        doc.ponds.map((pond) => (
          <group key={pond.id} position={[pond.x, 0.1, pond.z]}>
            <mesh userData={{ gizmo: 'pond', id: pond.id }} material={selection?.kind === 'pond' && selection.id === pond.id ? handle : handleMuted} renderOrder={5}>
              <octahedronGeometry args={[0.45, 0]} />
            </mesh>
            <mesh geometry={ring} material={lineMaterial} scale={pond.radius} raycast={noRaycast} />
          </group>
        ))}

      {showPaths &&
        doc.paths.map((path) =>
          path.points.map((point, index) => {
            const selected = selection?.kind === 'path' && selection.id === path.id;
            const active = selected && selection.point === index;
            return (
              <mesh
                key={`${path.id}:${index}`}
                position={[point.x, 0.2, point.z]}
                userData={{ gizmo: 'path', id: path.id, index }}
                material={active ? handle : handleMuted}
                scale={active ? 1.4 : selected ? 1.1 : 0.8}
                renderOrder={5}
              >
                <sphereGeometry args={[0.2, 10, 8]} />
              </mesh>
            );
          }),
        )}

      <group position={[doc.spawn.x, 0.3, doc.spawn.z]} rotation-y={doc.spawn.yaw}>
        <mesh geometry={arrow} position={[0, 0, 0.6]} material={selection?.kind === 'spawn' ? handle : handleMuted} userData={{ gizmo: 'spawn' }} renderOrder={5} />
        <Html position={[0, 0.6, 0]} center style={{ pointerEvents: 'none' }}>
          <span style={zoneLabel(selection?.kind === 'spawn')}>Inicio</span>
        </Html>
      </group>

      {selectedItems.map((ref) => {
        const item = doc.objects[ref.type]?.find((i) => i.id === ref.id);
        if (!item) return null;
        const radius = Math.max(0.35, (CATALOG[ref.type].collide ?? 0.25) * item.s + 0.2);
        return <mesh key={ref.id} geometry={ring} material={lineMaterial} position={[item.x, 0.08, item.z]} scale={radius} raycast={noRaycast} renderOrder={6} />;
      })}
    </>
  );
}

const noRaycast = (_: Raycaster, __: unknown[]) => {};

const zoneLabel = (selected: boolean) => ({
  font: '600 12px system-ui, sans-serif',
  whiteSpace: 'nowrap' as const,
  padding: '2px 8px',
  borderRadius: 10,
  color: selected ? PALETTE.dusk : PALETTE.pink,
  background: selected ? PALETTE.candle : 'rgba(36, 26, 48, 0.7)',
});

