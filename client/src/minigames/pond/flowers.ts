import { ConeGeometry, CylinderGeometry, Group, Mesh, MeshLambertMaterial, SphereGeometry, type BufferGeometry } from 'three';
import type { Flower } from '@shared/minigames/pond.ts';

// Las siete flores del estanque. Cada una con su color y, sobre todo, su forma: se reconocen de un vistazo
// aunque se confundan dos colores. Todas miran hacia arriba (+y), de unos 0,55 m de ancho.
export const FLOWER_INFO: Record<Flower, { name: string; color: string }> = {
  mariposa: { name: 'Mariposa', color: '#ffffff' },
  girasol: { name: 'Girasol', color: '#ffc62e' },
  rosa: { name: 'Rosa', color: '#e8344e' },
  loto: { name: 'Loto', color: '#ff8cc6' },
  violeta: { name: 'Violeta', color: '#8d57d9' },
  nomeolvides: { name: 'Nomeolvides', color: '#4fa3ff' },
  calendula: { name: 'Caléndula', color: '#ff7f1a' },
};

const materials = new Map<string, MeshLambertMaterial>();
const mat = (color: string) => {
  let material = materials.get(color);
  if (!material) {
    material = new MeshLambertMaterial({ color, flatShading: true });
    materials.set(color, material);
  }
  return material;
};

const PETAL = new SphereGeometry(1, 8, 5);
const BALL = new SphereGeometry(1, 10, 7);

// Un pétalo: un óvalo aplastado que sale del centro en el ángulo `angle`, a `r` del centro, inclinado `lift` hacia arriba.
function petal(color: string, angle: number, r: number, width: number, length: number, lift = 0.2, geometry: BufferGeometry = PETAL) {
  const pivot = new Group();
  pivot.rotation.y = angle;
  const mesh = new Mesh(geometry, mat(color));
  mesh.scale.set(width, 0.018, length);
  mesh.position.z = r;
  mesh.rotation.x = -lift;
  pivot.add(mesh);
  return pivot;
}

function ball(color: string, radius: number, y: number, flatten = 0.5) {
  const mesh = new Mesh(BALL, mat(color));
  mesh.scale.set(radius, radius * flatten, radius);
  mesh.position.y = y;
  return mesh;
}

const ring = (count: number, offset = 0) => Array.from({ length: count }, (_, i) => offset + (i / count) * Math.PI * 2);

const BUILDERS: Record<Flower, () => Group> = {
  // La flor nacional de Cuba: cuatro pétalos anchos y blancos, como alas, con un hilito verde amarillento.
  mariposa: () => {
    const group = new Group();
    const white = FLOWER_INFO.mariposa.color;
    group.add(petal(white, -0.7, 0.13, 0.12, 0.15, 0.25), petal(white, 0.7, 0.13, 0.12, 0.15, 0.25));
    group.add(petal(white, Math.PI - 0.55, 0.12, 0.09, 0.13, 0.3), petal(white, Math.PI + 0.55, 0.12, 0.09, 0.13, 0.3));
    group.add(petal('#f4f1e8', Math.PI, 0.1, 0.05, 0.14, 0.2));
    const stamen = new Mesh(new CylinderGeometry(0.008, 0.008, 0.16, 4), mat('#c7d86a'));
    stamen.position.set(0, 0.07, -0.03);
    stamen.rotation.x = -0.5;
    group.add(stamen, ball('#e8e07a', 0.035, 0.03));
    return group;
  },
  // Muchos pétalos finos amarillos y un disco grande marrón.
  girasol: () => {
    const group = new Group();
    for (const a of ring(14)) group.add(petal(FLOWER_INFO.girasol.color, a, 0.19, 0.045, 0.1, 0.15));
    for (const a of ring(14, Math.PI / 14)) group.add(petal('#f2a91c', a, 0.16, 0.04, 0.08, 0.3));
    const disc = new Mesh(new CylinderGeometry(0.13, 0.12, 0.05, 14), mat('#6b3b1f'));
    disc.position.y = 0.03;
    group.add(disc, ball('#4e2a14', 0.1, 0.055, 0.3));
    return group;
  },
  // Pétalos en capas que se van cerrando hasta un capullo en el medio.
  rosa: () => {
    const group = new Group();
    const red = FLOWER_INFO.rosa.color;
    for (const a of ring(6)) group.add(petal('#c9243e', a, 0.14, 0.1, 0.11, 0.35));
    for (const a of ring(5, 0.4)) group.add(petal(red, a, 0.09, 0.085, 0.09, 0.8));
    for (const a of ring(4, 1.1)) group.add(petal('#f0506a', a, 0.05, 0.06, 0.07, 1.2));
    group.add(ball('#b81d36', 0.055, 0.08, 1.1));
    const leaf = petal('#4f9a3a', 2.4, 0.2, 0.06, 0.1, 0.05);
    group.add(leaf);
    return group;
  },
  // Dos coronas de pétalos puntiagudos hacia arriba, y el centro amarillo.
  loto: () => {
    const group = new Group();
    const cone = new ConeGeometry(1, 2, 5).rotateX(Math.PI / 2).translate(0, 0, 1);
    const pointy = (color: string, angle: number, lift: number, size: number) => {
      const pivot = new Group();
      pivot.rotation.y = angle;
      const mesh = new Mesh(cone, mat(color));
      mesh.scale.set(size * 0.55, size * 0.18, size);
      mesh.rotation.x = -lift;
      mesh.position.z = 0.03;
      pivot.add(mesh);
      return pivot;
    };
    for (const a of ring(8)) group.add(pointy('#ffb3d9', a, 0.35, 0.1));
    for (const a of ring(6, 0.3)) group.add(pointy(FLOWER_INFO.loto.color, a, 0.95, 0.09));
    const pod = new Mesh(new CylinderGeometry(0.05, 0.04, 0.06, 8), mat('#f2d04a'));
    pod.position.y = 0.05;
    group.add(pod);
    return group;
  },
  // Como un pensamiento: dos pétalos arriba, tres más grandes abajo, y el ojito amarillo.
  violeta: () => {
    const group = new Group();
    const purple = FLOWER_INFO.violeta.color;
    group.add(petal('#6c3bb8', Math.PI - 0.45, 0.12, 0.1, 0.12, 0.3), petal('#6c3bb8', Math.PI + 0.45, 0.12, 0.1, 0.12, 0.3));
    group.add(petal(purple, 1.25, 0.12, 0.1, 0.11, 0.15), petal(purple, -1.25, 0.12, 0.1, 0.11, 0.15), petal('#a577ec', 0, 0.13, 0.12, 0.12, 0.1));
    group.add(ball('#ffd84a', 0.035, 0.03));
    return group;
  },
  // Un ramillete de florcitas celestes de cinco pétalos redondos, cada una con su centro amarillo.
  nomeolvides: () => {
    const group = new Group();
    const blue = FLOWER_INFO.nomeolvides.color;
    const spots = [
      [0, 0, 0.05],
      [0.14, 0.06, 0.02],
      [-0.13, 0.08, 0.03],
      [0.06, -0.14, 0.02],
      [-0.09, -0.12, 0.04],
    ];
    for (const [x, z, y] of spots) {
      const little = new Group();
      for (const a of ring(5)) little.add(petal(blue, a, 0.045, 0.04, 0.04, 0.1));
      little.add(ball('#fff1a8', 0.018, 0.012));
      little.position.set(x, y, z);
      group.add(little);
    }
    return group;
  },
  // Un pompón naranja: capas de pétalos cortos cada vez más paradas, más oscuro al centro.
  calendula: () => {
    const group = new Group();
    for (const a of ring(18)) group.add(petal('#ff9a3c', a, 0.16, 0.035, 0.075, 0.15));
    for (const a of ring(14, 0.2)) group.add(petal(FLOWER_INFO.calendula.color, a, 0.11, 0.035, 0.065, 0.55));
    for (const a of ring(10, 0.5)) group.add(petal('#f06a0a', a, 0.065, 0.03, 0.05, 1.0));
    group.add(ball('#b84a08', 0.045, 0.05, 0.7));
    return group;
  },
};

export function makeFlower(kind: Flower) {
  const group = BUILDERS[kind]();
  group.name = kind;
  return group;
}
