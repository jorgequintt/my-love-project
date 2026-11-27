import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, Group, Mesh, MeshLambertMaterial, MeshPhongMaterial, Vector3 } from 'three';
import { createRandom } from '@shared/random.ts';
import { cottageRoom, insideRoom, roomLocal } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import { cabinGlass, cabinWalls, type CabinWall } from '../garden/cottage';

/**
 * Las paredes y los vidrios de la cabaña (JU-31, CV-42, CV-43). Cuando una pared queda entre la cámara y alguno de los
 * dos (adentro), baja hasta un zócalo para que se los vea, y vuelve a subir cuando ya no tapa. El techo queda siempre
 * (SC-29: entrar no quita el techo). Lo pintado de cada pared baja con ella (ver `wallCut`).
 */
type WallId = CabinWall['id'];
// Cuánto está cortada cada pared de cada cabaña (0 entera, 1 cortada), para lo pintado encima (HouseDecor).
export const wallCut = new Map<string, number>();
export const cutKey = (house: Item, wall: WallId) => `${house.x.toFixed(2)},${house.z.toFixed(2)}:${wall}`;
// Lo que queda de la pared cortada (fracción de la altura).
export const CUT_STUB = 0.16;
const CUT_RATE = 7;
// Más allá de esto (m) las paredes no se miran (lejos, no hay nadie adentro).
const NEAR = 40;

const wallMaterial = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
const glassMaterial = new MeshPhongMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.18, shininess: 90, specular: '#ffffff', depthWrite: false });

export function Cabin({ house }: { house: Item }) {
  const built = useMemo(() => {
    const group = new Group();
    group.position.set(house.x, 0, house.z);
    group.rotation.y = house.r;
    group.scale.setScalar(house.s);
    const random = createRandom(`cabaña:${house.x}:${house.z}`);
    const walls = cabinWalls(random).map((wall) => {
      const mesh = new Mesh(wall.geometry, wallMaterial);
      group.add(mesh);
      return { wall, mesh, cut: 0 };
    });
    const glass = cabinGlass().map(({ wall, geometry }) => {
      const mesh = new Mesh(geometry, glassMaterial);
      mesh.renderOrder = 2;
      group.add(mesh);
      return { wall, mesh };
    });
    return { group, walls, glass, room: cottageRoom(house) };
  }, [house]);

  useEffect(
    () => () => {
      for (const { mesh } of built.walls) mesh.geometry.dispose();
      for (const { mesh } of built.glass) mesh.geometry.dispose();
    },
    [built],
  );

  useFrame(({ camera }, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    const near = camera.position.distanceTo(scratch.set(house.x, 0, house.z)) < NEAR;
    const cam = roomLocal(built.room, camera.position.x, camera.position.z);
    // Los que están adentro (o en la puerta).
    const people = [0, 1]
      .filter((i) => insideRoom(built.room, coupleView.x[i], coupleView.z[i], -0.3))
      .map((i) => roomLocal(built.room, coupleView.x[i], coupleView.z[i]));
    for (const entry of built.walls) {
      const goal = near && people.some((p) => blocks(entry.wall, unscaled(cam, house.s), unscaled(p, house.s))) ? 1 : 0;
      entry.cut += (goal - entry.cut) * (1 - Math.exp(-CUT_RATE * dt));
      entry.mesh.scale.y = 1 - (1 - CUT_STUB) * entry.cut;
      wallCut.set(cutKey(house, entry.wall.id), entry.cut);
    }
    for (const { wall, mesh } of built.glass) mesh.visible = (wallCut.get(cutKey(house, wall)) ?? 0) < 0.25;
  });

  return <primitive object={built.group} />;
}

const scratch = new Vector3();
// roomLocal da metros del mundo; las paredes están en el espacio de la casa (sin escala).
const unscaled = (p: { lx: number; lz: number }, s: number) => ({ lx: p.lx / s, lz: p.lz / s });

// Si la línea de la cámara a la persona cruza esta pared (o la cámara está pegada a ella del otro lado).
function blocks(wall: CabinWall, cam: { lx: number; lz: number }, person: { lx: number; lz: number }) {
  // La coordenada que atraviesa la pared y la que corre a lo largo.
  const [camAcross, camAlong, personAcross, personAlong] = wall.axis === 'z' ? [cam.lz, cam.lx, person.lz, person.lx] : [cam.lx, cam.lz, person.lx, person.lz];
  const a = camAcross - wall.at;
  const b = personAcross - wall.at;
  if (a * b >= 0) return false;
  const t = b / (b - a);
  const along = personAlong + (camAlong - personAlong) * t;
  return along > wall.from - 0.6 && along < wall.to + 0.6;
}
