import { useEffect, useMemo } from 'react';
import {
  BoxGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  OctahedronGeometry,
  Quaternion,
  SphereGeometry,
  Vector3,
  type BufferGeometry,
  type Material,
  type Object3D,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { GARDEN_COLORS, getGardenLayout, type GardenLayout } from '@shared/gardenLayout.ts';

const FOG_DENSITY = 0.006;
const UP = new Vector3(0, 1, 0);

// Geometrías con el origen en la base, para colocar cada pieza por su altura desde el suelo.
const baseAligned = <T extends BufferGeometry>(geometry: T) => geometry.translate(0, 0.5, 0);

function instanced(geometry: BufferGeometry, material: Material, count: number, place: (i: number, matrix: Matrix4, color: Color) => void) {
  const mesh = new InstancedMesh(geometry, material, count);
  const matrix = new Matrix4();
  const color = new Color();
  for (let i = 0; i < count; i++) {
    place(i, matrix, color);
    mesh.setMatrixAt(i, matrix);
    mesh.setColorAt(i, color);
  }
  mesh.instanceMatrix.needsUpdate = true;
  if (mesh.instanceColor) mesh.instanceColor.needsUpdate = true;
  return mesh;
}

function buildGarden(layout: GardenLayout): Object3D[] {
  const shade = createRandom('jardin-colores');
  const vary = (color: Color, amount: number) => color.multiplyScalar(1 - amount + 2 * amount * shade());
  const lambert = () => new MeshLambertMaterial({ flatShading: true });
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();

  const ground = new Mesh(new CircleGeometry(900, 48).rotateX(-Math.PI / 2), new MeshLambertMaterial({ color: GARDEN_COLORS.grass }));

  const boxes = instanced(baseAligned(new BoxGeometry(1, 1, 1)), lambert(), layout.boxes.length, (i, matrix, color) => {
    const b = layout.boxes[i];
    matrix.compose(position.set(b.x, b.y, b.z), rotation.setFromAxisAngle(UP, b.angle), scale.set(b.width, b.height, b.depth));
    vary(color.set(b.color), 0.05);
  });

  const cylinders = layout.cylinders.map((c) => {
    const mesh = new Mesh(baseAligned(new CylinderGeometry(c.radius, c.radius, c.height, 20)), new MeshLambertMaterial({ color: c.color, flatShading: true }));
    mesh.position.set(c.x, c.y, c.z);
    return mesh;
  });

  const trunks = instanced(baseAligned(new CylinderGeometry(0.16, 0.24, 1, 6)), lambert(), layout.trees.length, (i, matrix, color) => {
    const t = layout.trees[i];
    const girth = t.canopyRadius / 2.2;
    matrix.compose(position.set(t.x, 0, t.z), rotation.identity(), scale.set(girth, t.trunkHeight, girth));
    color.set(GARDEN_COLORS.trunk);
  });

  const canopies = instanced(new IcosahedronGeometry(1, 0), lambert(), layout.trees.length, (i, matrix, color) => {
    const t = layout.trees[i];
    matrix.compose(
      position.set(t.x, t.trunkHeight + t.canopyRadius * 0.7, t.z),
      rotation.setFromAxisAngle(UP, t.spin),
      scale.set(t.canopyRadius, t.canopyRadius * 0.85, t.canopyRadius),
    );
    vary(color.set(t.kind === 'blossom' ? GARDEN_COLORS.blossom : GARDEN_COLORS.canopy), 0.08);
  });

  const distant = instanced(baseAligned(new ConeGeometry(1, 1, 7)), lambert(), layout.distantTrees.length, (i, matrix, color) => {
    const t = layout.distantTrees[i];
    matrix.compose(position.set(t.x, 0, t.z), rotation.identity(), scale.set(t.radius, t.height, t.radius));
    vary(color.set(GARDEN_COLORS.distant), 0.1);
  });

  const flowers = instanced(new OctahedronGeometry(1, 0), lambert(), layout.flowers.length, (i, matrix, color) => {
    const f = layout.flowers[i];
    matrix.compose(position.set(f.x, f.y, f.z), rotation.setFromAxisAngle(UP, i), scale.setScalar(f.size));
    color.set(f.color);
  });

  // Los faroles brillan sin luces reales: una esfera sin iluminar es casi gratis en el iPhone.
  const lamps = instanced(new SphereGeometry(0.2, 8, 6), new MeshBasicMaterial(), layout.lamps.length, (i, matrix, color) => {
    const l = layout.lamps[i];
    matrix.compose(position.set(l.x, l.y, l.z), rotation.identity(), scale.setScalar(1));
    color.set(GARDEN_COLORS.lamp);
  });

  const moon = new Mesh(new SphereGeometry(28, 16, 12), new MeshBasicMaterial({ color: GARDEN_COLORS.moon, fog: false }));
  moon.position.set(160, 380, -900);

  return [ground, boxes, ...cylinders, trunks, canopies, distant, flowers, lamps, moon];
}

export function GardenScene() {
  const objects = useMemo(() => buildGarden(getGardenLayout()), []);

  useEffect(
    () => () => {
      for (const object of objects) {
        const mesh = object as Mesh;
        mesh.geometry.dispose();
        (mesh.material as Material).dispose();
      }
    },
    [objects],
  );

  return (
    <>
      <color attach="background" args={[GARDEN_COLORS.sky]} />
      <fogExp2 attach="fog" args={[GARDEN_COLORS.sky, FOG_DENSITY]} />
      <hemisphereLight args={['#b9d3ee', '#142b27', 1.1]} />
      <directionalLight position={[-3, 6, 4]} intensity={1.1} color="#dbe8ff" />
      {objects.map((object) => (
        <primitive key={object.uuid} object={object} />
      ))}
    </>
  );
}
