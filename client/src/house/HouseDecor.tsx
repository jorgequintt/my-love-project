import { useEffect, useMemo, useSyncExternalStore } from 'react';
import { useFrame } from '@react-three/fiber';
import { cutKey, wallCut } from './Cabin';
import { BoxGeometry, Color, Group, Mesh, MeshLambertMaterial, Path, Shape, ShapeGeometry, type BufferGeometry, type Material } from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { COTTAGE } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import { DOOR_HEIGHT, ROOF_OVERHANG, ROOF_PITCH, WINDOW, WINDOWS } from '../garden/cottage';
import type { KeepStore } from '../keep/store';
import { fading } from '../world/WorldScene';
import { furnitureEntry, furnitureGeometry } from './furniture';
import { colorHex, DEFAULT_PAINT, patternTexture, WHITE_WALLS, type PaintTarget } from './paint';
import { decorLayout } from './layout';

/**
 * Lo pintado y los muebles de la casita (SC-21, SC-22), desde lo que queda: se ven igual en los dos teléfonos, y
 * cambian apenas alguno pinta o mueve algo. Lo que nadie pintó se queda como la casita nueva (sin dibujos de más).
 * Todo se desvanece si tapa al personaje, como el resto del jardín (SV-15).
 */
export function HouseDecor({ house, keep }: { house: Item; keep: KeepStore }) {
  const version = useSyncExternalStore(keep.subscribe, keep.getVersion);
  const group = useMemo(() => new Group(), []);

  useEffect(() => {
    group.position.set(house.x, 0, house.z);
    group.rotation.y = house.r;
    group.scale.setScalar(house.s);
  }, [group, house]);

  useEffect(() => {
    const made: { mesh: Mesh; own: BufferGeometry | null; material: Material | null }[] = [];
    const add = (geometry: BufferGeometry, material: Material, own: boolean, ownMaterial: boolean) => {
      const mesh = new Mesh(geometry, material);
      group.add(mesh);
      made.push({ mesh, own: own ? geometry : null, material: ownMaterial ? material : null });
      return mesh;
    };
    // La pintura: cada cosa pintada, con su color y patrón.
    // Jorge, 27 nov: el techo verde de la cabaña (sin pintar), sin puerta, y las paredes de adentro todas blancas como la
    // de la entrada. Solo el piso guarda lo que eligieron.
    const paints: Record<string, { fields: Record<string, unknown> }> = { ...keep.all('pintura') };
    delete paints.techo;
    delete paints.puerta;
    for (const wall of WHITE_WALLS) paints[wall] = { fields: { color: 'blanco-perla', patron: 'liso' } };
    for (const [target, thing] of Object.entries(paints)) {
      const color = String(thing.fields.color ?? DEFAULT_PAINT[target as PaintTarget]?.color ?? 'crema');
      const pattern = String(thing.fields.patron ?? 'liso');
      const geometry = paintGeometry(target as PaintTarget);
      if (!geometry) continue;
      if (target === 'puerta' || target === 'techo') {
        add(geometry, fading(new MeshLambertMaterial({ color: new Color(colorHex(color)) })), true, true);
      } else {
        const mesh = add(geometry, fading(new MeshLambertMaterial({ map: patternTexture(pattern, color) })), true, true);
        // Lo pintado de una pared baja con ella cuando la cámara la corta.
        if (PAINT_WALL[target as PaintTarget]) mesh.userData.wall = PAINT_WALL[target as PaintTarget];
      }
    }
    // Los muebles, ya acomodados (los encimados se corren un poco, SC-42).
    for (const placed of decorLayout(keep.all('mueble'))) {
      const geometry = furnitureGeometry(placed.item);
      if (!geometry || !furnitureEntry(placed.item)) continue;
      const mesh = add(geometry, furnitureMaterial, false, false);
      mesh.position.set(placed.x, 0.06, placed.z);
      mesh.rotation.y = placed.r;
    }
    return () => {
      for (const { mesh, own, material } of made) {
        group.remove(mesh);
        own?.dispose();
        material?.dispose();
      }
    };
  }, [group, keep, version]);

  useFrame(() => {
    for (const child of group.children) {
      const wall = child.userData.wall as string | undefined;
      // La pared se vuelve transparente: lo pintado encima se esconde con ella.
      if (wall) child.visible = (wallCut.get(cutKey(house, wall as 'front')) ?? 0) < 0.4;
    }
  });

  return <primitive object={group} />;
}

const PAINT_WALL: Partial<Record<PaintTarget, string>> = { 'pared-fondo': 'back', 'pared-puerta': 'front', 'pared-izquierda': 'left', 'pared-derecha': 'right' };

const furnitureMaterial = fading(new MeshLambertMaterial({ vertexColors: true }));

// ——— Dónde va cada pintura (en el espacio de la casa: la puerta hacia +z) ———

const { width, depth, wall, height } = COTTAGE;
const iw = width - wall * 2;
const id = depth - wall * 2;
// Un poco hacia adentro de la pared, para no pelear con ella.
const INSET = 0.012;

// Una pared vista de frente: de −ancho/2 a +ancho/2 y del piso al techo, con los huecos de ventanas (y la puerta).
function wallShape(span: number, windows: number[], door: boolean) {
  const shape = new Shape();
  const half = span / 2;
  shape.moveTo(-half, 0.06);
  if (door) {
    shape.lineTo(-COTTAGE.door / 2, 0.06);
    shape.lineTo(-COTTAGE.door / 2, DOOR_HEIGHT);
    shape.lineTo(COTTAGE.door / 2, DOOR_HEIGHT);
    shape.lineTo(COTTAGE.door / 2, 0.06);
  }
  shape.lineTo(half, 0.06);
  shape.lineTo(half, height - 0.2);
  shape.lineTo(-half, height - 0.2);
  shape.closePath();
  for (const at of windows) {
    const hole = new Path();
    const w = WINDOW.width / 2 + 0.05;
    hole.moveTo(at - w, WINDOW.sill - 0.06);
    hole.lineTo(at + w, WINDOW.sill - 0.06);
    hole.lineTo(at + w, WINDOW.sill + WINDOW.height + 0.05);
    hole.lineTo(at - w, WINDOW.sill + WINDOW.height + 0.05);
    hole.closePath();
    shape.holes.push(hole);
  }
  return new ShapeGeometry(shape);
}

const at = (wallId: (typeof WINDOWS)[number]['wall']) => WINDOWS.filter((w) => w.wall === wallId).map((w) => w.at);

function paintGeometry(target: PaintTarget): BufferGeometry | null {
  switch (target) {
    case 'pared-fondo':
      return wallShape(iw, at('back'), false).translate(0, 0, -id / 2 + INSET);
    case 'pared-puerta':
      // Mirando hacia adentro (−z): girada media vuelta; las ventanas del frente son simétricas.
      return wallShape(iw, at('front'), true).rotateY(Math.PI).translate(0, 0, id / 2 - INSET);
    case 'pared-izquierda':
      return wallShape(id, at('left').map((z) => -z), false).rotateY(Math.PI / 2).translate(-iw / 2 + INSET, 0, 0);
    case 'pared-derecha':
      return wallShape(id, at('right'), false).rotateY(-Math.PI / 2).translate(iw / 2 - INSET, 0, 0);
    case 'piso': {
      const floor = new Shape();
      floor.moveTo(-iw / 2, -id / 2);
      floor.lineTo(iw / 2, -id / 2);
      floor.lineTo(iw / 2, id / 2);
      floor.lineTo(-iw / 2, id / 2);
      floor.closePath();
      return new ShapeGeometry(floor).rotateX(-Math.PI / 2).translate(0, 0.066, 0);
    }
    case 'puerta': {
      const leaf = 1.3;
      return new BoxGeometry(0.1, DOOR_HEIGHT - 0.08, leaf + 0.02).translate(-COTTAGE.door / 2 + 0.06, (DOOR_HEIGHT - 0.1) / 2, depth / 2 - wall - leaf / 2);
    }
    case 'techo': {
      // Las dos aguas, un poquito más gruesas que las de la casita (las tapan).
      const run = depth / 2 + ROOF_OVERHANG;
      const rise = run * Math.tan(ROOF_PITCH);
      const slope = run / Math.cos(ROOF_PITCH);
      const parts: BufferGeometry[] = [];
      for (const side of [-1, 1]) {
        const slab = new BoxGeometry(width + 0.92, 0.2, slope + 0.1);
        slab.rotateX(side * ROOF_PITCH);
        slab.translate(0, height - 0.1 + rise / 2 + 0.02, side * (run / 2));
        parts.push(slab);
      }
      return mergeTwo(parts[0], parts[1]);
    }
  }
}

function mergeTwo(a: BufferGeometry, b: BufferGeometry) {
  const merged = mergeGeometries([a, b]);
  a.dispose();
  b.dispose();
  return merged;
}
