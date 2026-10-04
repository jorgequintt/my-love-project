import { BoxGeometry, CylinderGeometry, DodecahedronGeometry, Group, Mesh, MeshLambertMaterial, SphereGeometry, TorusGeometry, type BufferGeometry } from 'three';
import type { Dish, Item } from '@shared/minigames/cook.ts';

// Lo que se lleva en la mano y se pone en los puestos, de unos 25 cm. El origen, abajo al centro.
export const ITEM_INFO: Record<Item, { name: string }> = {
  platano: { name: 'Plátano' },
  mamey: { name: 'Mamey' },
  platano_picado: { name: 'Plátano picado' },
  mamey_picado: { name: 'Mamey picado' },
  tostones: { name: 'Tostones' },
  batido: { name: 'Batido de mamey' },
  quemado: { name: 'Quemado' },
};

// Cada plato y sus pasos: el ingrediente, picarlo, dónde se cocina (y el ícono de ese paso).
export const DISH_INFO: Record<Dish, { name: string; raw: Item; chopped: Item; cook: string; cookIcon: string }> = {
  tostones: { name: 'Tostones', raw: 'platano', chopped: 'platano_picado', cook: 'Freír', cookIcon: '🍳' },
  batido: { name: 'Batido', raw: 'mamey', chopped: 'mamey_picado', cook: 'Licuar', cookIcon: '🌀' },
};

const materials = new Map<string, MeshLambertMaterial>();
const mat = (color: string, opacity = 1) => {
  const key = `${color}/${opacity}`;
  let material = materials.get(key);
  if (!material) {
    material = new MeshLambertMaterial({ color, flatShading: true, transparent: opacity < 1, opacity });
    materials.set(key, material);
  }
  return material;
};

const piece = (geometry: BufferGeometry, color: string, x = 0, y = 0, z = 0, opacity = 1) => {
  const mesh = new Mesh(geometry, mat(color, opacity));
  mesh.position.set(x, y, z);
  return mesh;
};

const plate = () => piece(new CylinderGeometry(0.15, 0.12, 0.025, 14), '#fbf6ee', 0, 0.012, 0);

// Trocitos iguales repartidos en montoncito.
function bits(geometry: BufferGeometry, color: string, count: number, spread = 0.07, y = 0.02) {
  const group = new Group();
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + i;
    const mesh = piece(geometry, color, Math.cos(angle) * spread * (0.4 + (i % 2) * 0.6), y + (i % 3) * 0.012, Math.sin(angle) * spread * 0.8);
    mesh.rotation.set(i * 0.7, i * 1.3, i * 0.5);
    group.add(mesh);
  }
  return group;
}

const BUILDERS: Record<Item, () => Group> = {
  platano: () => {
    const group = new Group();
    const body = piece(new TorusGeometry(0.11, 0.035, 6, 10, 2.1), '#b9c43d');
    body.rotation.set(Math.PI / 2, 0, 0.5);
    body.position.set(-0.02, 0.04, 0.06);
    const tip = piece(new SphereGeometry(0.02, 6, 4), '#5a4a2a', 0.11, 0.04, -0.02);
    group.add(body, tip);
    return group;
  },
  mamey: () => {
    const group = new Group();
    const fruit = piece(new SphereGeometry(1, 10, 8), '#8a5a3c', 0, 0.075, 0);
    fruit.scale.set(0.11, 0.075, 0.08);
    group.add(fruit, piece(new SphereGeometry(0.015, 5, 4), '#4a3322', 0.11, 0.075, 0));
    return group;
  },
  platano_picado: () => bits(new CylinderGeometry(0.03, 0.03, 0.015, 8), '#f3e3a0', 6),
  mamey_picado: () => bits(new BoxGeometry(0.035, 0.035, 0.035), '#ff8a4c', 6),
  tostones: () => {
    const group = new Group();
    group.add(plate());
    const discs = bits(new CylinderGeometry(0.045, 0.045, 0.014, 9), '#e2a23a', 4, 0.06, 0.04);
    group.add(discs);
    return group;
  },
  batido: () => {
    const group = new Group();
    group.add(piece(new CylinderGeometry(0.055, 0.045, 0.18, 12), '#ffffff', 0, 0.09, 0, 0.45));
    group.add(piece(new CylinderGeometry(0.05, 0.042, 0.15, 12), '#ff9a6a', 0, 0.08, 0));
    const straw = piece(new CylinderGeometry(0.007, 0.007, 0.16, 5), '#ff5f8a', 0.02, 0.2, 0);
    straw.rotation.z = -0.3;
    group.add(straw);
    return group;
  },
  quemado: () => {
    const group = new Group();
    group.add(plate());
    const lump = piece(new DodecahedronGeometry(0.07, 0), '#2a2226', 0, 0.06, 0);
    lump.scale.y = 0.6;
    group.add(lump);
    return group;
  },
};

export function makeItem(item: Item) {
  const group = BUILDERS[item]();
  group.name = item;
  return group;
}

/** Un repositorio de modelos por cosa, para mostrarlos sin crear nada mientras se juega. */
export class ItemPool {
  private readonly free = new Map<Item, Group[]>();

  take(item: Item) {
    return this.free.get(item)?.pop() ?? makeItem(item);
  }

  give(group: Group) {
    group.removeFromParent();
    const item = group.name as Item;
    let list = this.free.get(item);
    if (!list) this.free.set(item, (list = []));
    list.push(group);
  }
}
