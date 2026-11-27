import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { DoubleSide, Group, Mesh, MeshLambertMaterial, MeshPhongMaterial, Vector3 } from 'three';
import { createRandom } from '@shared/random.ts';
import { BED_AT, COTTAGE, HEARTH, cottageRoom, insideRoom, roomLocal } from '@shared/world/cottage.ts';
import type { Item } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import { cabinGlass, cabinRoof, cabinWalls, type CabinWall } from '../garden/cottage';
import { Fires } from './Fires';

/**
 * Las paredes, el techo, los vidrios y los fuegos de la cabaña (JU-31, CV-42, CV-43). La cámara no entra a la casa: se
 * queda a su distancia de siempre, y lo que tapa a alguno de los dos se vuelve transparente (Jorge, 27 nov): las paredes
 * que quedan entre la cámara y alguien adentro, y el techo mientras alguno está adentro o en el porche. Lo pintado de
 * cada pared se esconde con ella (ver `wallCut`).
 */
type WallId = CabinWall['id'];
// Cuánto está cortada cada pared de cada cabaña (0 entera, 1 cortada), para lo pintado encima (HouseDecor).
export const wallCut = new Map<string, number>();
export const cutKey = (house: Item, wall: WallId) => `${house.x.toFixed(2)},${house.z.toFixed(2)}:${wall}`;
// Cuánto se ve una pared (o el techo) que tapa.
const SEE_THROUGH = 0;
const CUT_RATE = 6;
// Más allá de esto (m) las paredes no se miran (lejos, no hay nadie adentro).
const NEAR = 40;

const solid = () => new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
const glassMaterial = new MeshPhongMaterial({ color: '#cfe6f2', transparent: true, opacity: 0.18, shininess: 90, specular: '#ffffff', depthWrite: false });

export function Cabin({ house }: { house: Item }) {
  const built = useMemo(() => {
    const group = new Group();
    group.position.set(house.x, 0, house.z);
    group.rotation.y = house.r;
    group.scale.setScalar(house.s);
    const random = createRandom(`cabaña:${house.x}:${house.z}`);
    const walls = cabinWalls(random).map((wall) => {
      const mesh = new Mesh(wall.geometry, solid());
      group.add(mesh);
      return { wall, mesh, cut: 0 };
    });
    const roof = { mesh: new Mesh(cabinRoof(random), solid()), cut: 0 };
    group.add(roof.mesh);
    const glass = cabinGlass().map(({ wall, geometry }) => {
      const mesh = new Mesh(geometry, glassMaterial);
      mesh.renderOrder = 2;
      group.add(mesh);
      return { wall, mesh };
    });
    return { group, walls, roof, glass, room: cottageRoom(house) };
  }, [house]);

  useEffect(
    () => () => {
      for (const { mesh } of [...built.walls, built.roof]) {
        mesh.geometry.dispose();
        (mesh.material as MeshLambertMaterial).dispose();
      }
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
      seeThrough(entry.mesh, entry.cut);
      wallCut.set(cutKey(house, entry.wall.id), entry.cut);
    }
    // El techo: transparente mientras alguno está adentro o en el porche.
    const underRoof = [0, 1].some((i) => {
      const p = roomLocal(built.room, coupleView.x[i], coupleView.z[i]);
      return Math.abs(p.lx) < built.room.halfWidth + 0.5 && p.lz > -built.room.halfDepth - 0.5 && p.lz < built.room.halfDepth + 3 * house.s;
    });
    built.roof.cut += ((near && underRoof ? 1 : 0) - built.roof.cut) * (1 - Math.exp(-CUT_RATE * dt));
    seeThrough(built.roof.mesh, built.roof.cut);
    for (const { wall, mesh } of built.glass) mesh.visible = (wallCut.get(cutKey(house, wall)) ?? 0) < 0.25;
  });

  return (
    <primitive object={built.group}>
      <Fires />
      <pointLight position={[BED_AT.x, 1.7, BED_AT.z - 0.5]} color="#ffd2a1" intensity={2.2} distance={6} decay={2} />
      <pointLight position={[-COTTAGE.width / 2 + 1, 1.1, HEARTH.z]} color="#ffb477" intensity={2} distance={5} decay={2} />
    </primitive>
  );
}

// Entera (0) o casi transparente (1). Transparente, no escribe profundidad: así se ve lo de adentro.
function seeThrough(mesh: Mesh, amount: number) {
  const material = mesh.material as MeshLambertMaterial;
  const opacity = 1 - (1 - SEE_THROUGH) * amount;
  const transparent = opacity < 0.995;
  if (material.transparent !== transparent) {
    material.transparent = transparent;
    material.depthWrite = !transparent;
    material.needsUpdate = true;
  }
  material.opacity = opacity;
  mesh.visible = amount < 0.995;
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
