import { BoxGeometry, BufferGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, OctahedronGeometry, SphereGeometry, Vector3 } from 'three';
import type { Random } from '@shared/random.ts';
import { PALETTE } from '../ui/theme';
import { around, bake, blade, FLOWER_HEX, GARDEN_COLORS as C, piece, place, tilt } from './assets';

/**
 * Repertorio de parque: plantas de jardín cuidado y las cosas que hay en un parque —fuente, kiosco, pérgola,
 * mesa de picnic, columpio, muelle, bote, faroles de papel, guirnaldas—, en el mismo estilo facetado.
 * Todas con la base en y = 0 y pensadas para combinarse a mano en el editor.
 */

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

// ——— Plantas ———

// Sauce llorón: copa ancha y ramas que caen como cortinas.
export function willow(random: Random) {
  const pieces = [
    place(piece(new CylinderGeometry(0.16, 0.3, 2.2, 6, 2), C.trunk, random, { jitter: 0.05 }), 0, 1.1, 0),
    place(piece(new IcosahedronGeometry(1.5, 0), C.foliage, random, { jitter: 0.2, vary: 0.08 }), 0, 3, 0, tilt(Y, around(random)), new Vector3(1.2, 0.7, 1.2)),
  ];
  const strands = 10;
  for (let i = 0; i < strands; i++) {
    const angle = (i / strands) * Math.PI * 2 + random() * 0.4;
    const radius = 1.1 + random() * 0.6;
    const length = 1.4 + random() * 1.1;
    pieces.push(
      place(
        piece(new CylinderGeometry(0.03, 0.12, length, 4), i % 2 === 0 ? C.foliageLight : C.foliage, random, { jitter: 0.05 }),
        Math.cos(angle) * radius,
        2.9 - length / 2,
        Math.sin(angle) * radius,
        tilt(new Vector3(Math.sin(angle), 0, -Math.cos(angle)), 0.12),
      ),
    );
  }
  return bake(pieces);
}

// Ciprés: columna estrecha y alta, de parque formal.
export function cypress(random: Random) {
  const pieces = [place(piece(new CylinderGeometry(0.08, 0.14, 0.8, 5), C.trunk, random), 0, 0.4, 0)];
  for (let i = 0; i < 3; i++) {
    pieces.push(
      place(
        piece(new ConeGeometry(0.75 - i * 0.18, 2.2 - i * 0.2, 7), i === 1 ? C.pineLight : C.pine, random, { jitter: 0.07, vary: 0.07 }),
        0,
        0.7 + i * 1.5 + (2.2 - i * 0.2) / 2,
        0,
        tilt(Y, around(random)),
      ),
    );
  }
  return bake(pieces);
}

// Arbusto recortado: la esfera, el cono y la doble bola de los jardines cuidados.
export function topiary(random: Random, variant: number) {
  const pieces = [place(piece(new CylinderGeometry(0.07, 0.09, 0.45, 6), C.trunk, random), 0, 0.22, 0)];
  if (variant === 1) {
    pieces.push(place(piece(new ConeGeometry(0.55, 1.5, 8), C.foliage, random, { jitter: 0.04, vary: 0.07 }), 0, 1.15, 0, tilt(Y, around(random))));
  } else if (variant === 2) {
    pieces.push(place(piece(new IcosahedronGeometry(0.45, 1), C.foliage, random, { jitter: 0.03, vary: 0.07 }), 0, 0.8, 0));
    pieces.push(place(piece(new IcosahedronGeometry(0.32, 1), C.foliageLight, random, { jitter: 0.03, vary: 0.07 }), 0, 1.45, 0));
  } else {
    pieces.push(place(piece(new IcosahedronGeometry(0.62, 1), C.foliage, random, { jitter: 0.04, vary: 0.07 }), 0, 1, 0));
  }
  return bake(pieces);
}

// Mata de lavanda: espigas violetas sobre hojas grises.
export function lavender(random: Random) {
  const pieces: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) pieces.push(blade(random, 0.2 + random() * 0.12, 0.05, around(random), 0.4, C.grass, C.foliageLight));
  for (let i = 0; i < 9; i++) {
    const angle = around(random);
    const lean = 0.1 + random() * 0.18;
    const height = 0.35 + random() * 0.25;
    const top = new Vector3(Math.cos(angle) * lean * height, height, Math.sin(angle) * lean * height);
    pieces.push(place(piece(new CylinderGeometry(0.008, 0.012, height, 3), C.grass, random), top.x / 2, height / 2, top.z / 2));
    pieces.push(place(piece(new CylinderGeometry(0.02, 0.045, 0.22, 5), '#8f79b8', random, { jitter: 0.015, vary: 0.12 }), top.x, height + 0.06, top.z));
  }
  return bake(pieces);
}

// Rosal: hojas oscuras y rosas abiertas.
export function rosebush(random: Random) {
  const pieces: BufferGeometry[] = [];
  const blobs = [
    { at: new Vector3(0, 0.38, 0), r: 0.42 },
    { at: new Vector3(0.28, 0.6, -0.12), r: 0.3 },
    { at: new Vector3(-0.22, 0.55, 0.18), r: 0.28 },
  ];
  for (const blob of blobs) {
    pieces.push(place(piece(new IcosahedronGeometry(blob.r, 0), C.foliageDark, random, { jitter: 0.06, vary: 0.08 }), blob.at.x, blob.at.y, blob.at.z, tilt(Y, around(random))));
  }
  for (let i = 0; i < 9; i++) {
    const blob = blobs[i % blobs.length];
    const direction = new Vector3(random() * 2 - 1, 0.4 + random() * 0.6, random() * 2 - 1).normalize();
    const at = blob.at.clone().addScaledVector(direction, blob.r * 0.9);
    const color = i % 3 === 0 ? FLOWER_HEX.pink : i % 3 === 1 ? FLOWER_HEX.wine : FLOWER_HEX.rose;
    pieces.push(place(piece(new CircleGeometry(0.075, 5), color, random, { jitter: 0.01, vary: 0.1 }), at.x, at.y, at.z, tilt(X, -Math.PI / 2 + (random() - 0.5) * 0.8)));
    pieces.push(place(piece(new OctahedronGeometry(0.025, 0), PALETTE.candle, random), at.x, at.y + 0.015, at.z));
  }
  return bake(pieces);
}

// Helecho: frondas arqueadas, más claras que el pasto.
export function fern(random: Random) {
  const pieces: BufferGeometry[] = [];
  const fronds = 7;
  for (let i = 0; i < fronds; i++) {
    const angle = (i / fronds) * Math.PI * 2 + random() * 0.5;
    pieces.push(blade(random, 0.5 + random() * 0.25, 0.16, angle, 0.7 + random() * 0.3, C.foliageDark, C.foliageLight));
  }
  return bake(pieces);
}

// Seto recto de 2 m, para armar paredes verdes y laberintos.
export function hedge(random: Random) {
  return bake([place(piece(new BoxGeometry(2, 1.1, 0.8), C.foliage, random, { jitter: 0.07, vary: 0.09 }), 0, 0.55, 0)]);
}

// Arco de seto: dos columnas y el arco por encima, para pasar por debajo.
export function hedgeArch(random: Random) {
  const pieces = [
    place(piece(new BoxGeometry(0.75, 2, 0.85), C.foliage, random, { jitter: 0.06, vary: 0.08 }), -1.05, 1, 0),
    place(piece(new BoxGeometry(0.75, 2, 0.85), C.foliage, random, { jitter: 0.06, vary: 0.08 }), 1.05, 1, 0),
  ];
  const steps = 5;
  for (let i = 0; i < steps; i++) {
    const t = (i + 0.5) / steps;
    const angle = Math.PI * t;
    pieces.push(
      place(
        piece(new BoxGeometry(0.62, 0.55, 0.85), i % 2 === 0 ? C.foliage : C.foliageDark, random, { jitter: 0.05, vary: 0.08 }),
        -Math.cos(angle) * 1.05,
        2 + Math.sin(angle) * 0.62,
        0,
        tilt(Z, -angle + Math.PI / 2),
      ),
    );
  }
  return bake(pieces);
}

// ——— Estructuras del parque ———

// Fuente de piedra: pila baja, pedestal, copa y el chorro.
export function fountain(random: Random) {
  const stone = (geometry: BufferGeometry, color = C.stone) => piece(geometry, color, random, { vary: 0.07 });
  const pieces = [
    place(stone(new CylinderGeometry(1.7, 1.8, 0.45, 12)), 0, 0.22, 0),
    place(piece(new CircleGeometry(1.55, 12), C.water, random, { vary: 0.05 }), 0, 0.4, 0, tilt(X, -Math.PI / 2)),
    place(stone(new CylinderGeometry(0.28, 0.4, 0.9, 8)), 0, 0.85, 0),
    place(stone(new CylinderGeometry(0.75, 0.5, 0.22, 12)), 0, 1.35, 0),
    place(piece(new CircleGeometry(0.66, 12), C.water, random, { vary: 0.05 }), 0, 1.47, 0, tilt(X, -Math.PI / 2)),
    place(stone(new CylinderGeometry(0.1, 0.14, 0.5, 6)), 0, 1.7, 0),
    // El chorro: un cono de agua que cae desde arriba.
    place(piece(new ConeGeometry(0.22, 0.75, 7, 1, true), C.water, random, { vary: 0.1 }), 0, 1.75, 0),
  ];
  return bake(pieces);
}

// Kiosco de música: seis columnas, barandal y techo cónico.
export function gazebo(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.06 });
  const pieces = [
    place(piece(new CylinderGeometry(2.6, 2.75, 0.35, 6), C.stone, random, { vary: 0.06 }), 0, 0.17, 0),
    place(wood(new ConeGeometry(3.1, 1.3, 6), C.woodDark), 0, 3.3, 0, tilt(Y, Math.PI / 6)),
    place(wood(new CylinderGeometry(0.12, 0.12, 0.5, 6), C.woodDark), 0, 4.1, 0),
  ];
  for (let i = 0; i < 6; i++) {
    const angle = (i / 6) * Math.PI * 2;
    const at = new Vector3(Math.cos(angle) * 2.3, 0, Math.sin(angle) * 2.3);
    pieces.push(place(wood(new BoxGeometry(0.16, 2.35, 0.16)), at.x, 1.5, at.z, tilt(Y, -angle)));
    // Barandal entre columna y columna, salvo por donde se entra.
    if (i !== 0) {
      const next = ((i + 1) / 6) * Math.PI * 2;
      const middle = new Vector3((Math.cos(angle) + Math.cos(next)) * 1.15, 0, (Math.sin(angle) + Math.sin(next)) * 1.15);
      pieces.push(place(wood(new BoxGeometry(2.3, 0.5, 0.1)), middle.x, 0.75, middle.z, tilt(Y, -(angle + next) / 2 - Math.PI / 2)));
    }
  }
  return bake(pieces);
}

// Pérgola con enredadera: dos postes, vigas y hojas encima.
export function pergola(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.06 });
  const pieces = [
    place(wood(new BoxGeometry(0.16, 2.4, 0.16)), -1.1, 1.2, 0),
    place(wood(new BoxGeometry(0.16, 2.4, 0.16)), 1.1, 1.2, 0),
    place(wood(new BoxGeometry(2.6, 0.14, 0.14), C.woodDark), 0, 2.45, 0),
  ];
  for (let i = 0; i < 5; i++) {
    pieces.push(place(wood(new BoxGeometry(0.1, 0.1, 1.2), C.woodDark), -0.9 + i * 0.45, 2.56, 0));
  }
  for (let i = 0; i < 9; i++) {
    const at = new Vector3(-1.1 + random() * 2.2, 2.45 + random() * 0.35, (random() - 0.5) * 1.1);
    pieces.push(place(piece(new IcosahedronGeometry(0.3 + random() * 0.18, 0), i % 3 === 0 ? C.blossom : C.vine, random, { jitter: 0.07, vary: 0.08 }), at.x, at.y, at.z, tilt(Y, around(random)), new Vector3(1, 0.6, 1)));
  }
  return bake(pieces);
}

// Mesa de picnic con sus dos bancos.
export function picnicTable(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.06 });
  const pieces = [place(wood(new BoxGeometry(1.8, 0.08, 0.8)), 0, 0.74, 0)];
  for (const side of [-1, 1]) {
    pieces.push(place(wood(new BoxGeometry(1.8, 0.07, 0.3)), 0, 0.45, side * 0.72));
    pieces.push(place(wood(new BoxGeometry(0.1, 0.45, 1.5), C.woodDark), side * 0.75, 0.22, 0, tilt(X, 0)));
  }
  return bake(pieces);
}

// Columpio de madera colgado de un marco.
export function swing(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.06 });
  const pieces = [place(wood(new BoxGeometry(2.1, 0.14, 0.14), C.woodDark), 0, 2.3, 0)];
  for (const side of [-1, 1]) {
    pieces.push(place(wood(new BoxGeometry(0.14, 2.4, 0.14)), side * 1, 1.2, 0.35, tilt(X, side * 0.14)));
    pieces.push(place(wood(new BoxGeometry(0.14, 2.4, 0.14)), side * 1, 1.2, -0.35, tilt(X, -side * 0.14)));
    pieces.push(place(piece(new CylinderGeometry(0.02, 0.02, 1.4, 4), C.woodDark, random), side * 0.42, 1.6, 0));
  }
  pieces.push(place(wood(new BoxGeometry(1.1, 0.08, 0.32)), 0, 0.9, 0));
  return bake(pieces);
}

// Valla de madera de 2 m, para cercar canteros o bordear el sendero.
export function fence(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.07 });
  const pieces = [place(wood(new BoxGeometry(2, 0.09, 0.07), C.woodDark), 0, 0.75, 0), place(wood(new BoxGeometry(2, 0.09, 0.07), C.woodDark), 0, 0.42, 0)];
  for (const x of [-0.95, 0, 0.95]) pieces.push(place(wood(new BoxGeometry(0.12, 1, 0.12)), x, 0.5, 0));
  return bake(pieces);
}

// Muelle de madera, para entrar al agua.
export function pier(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.07 });
  const pieces: BufferGeometry[] = [];
  for (let i = 0; i < 7; i++) pieces.push(place(wood(new BoxGeometry(1.5, 0.08, 0.34)), 0, 0.42, -1.2 + i * 0.4));
  for (const side of [-0.6, 0.6]) {
    for (const z of [-1.1, 0.2, 1.3]) pieces.push(place(wood(new BoxGeometry(0.14, 0.9, 0.14), C.woodDark), side, 0.2, z));
  }
  return bake(pieces);
}

// Bote de remos amarrado.
export function rowboat(random: Random) {
  const wood = (geometry: BufferGeometry, color = C.wood) => piece(geometry, color, random, { vary: 0.06 });
  const pieces = [
    place(wood(new BoxGeometry(0.95, 0.38, 2.6)), 0, 0.25, 0),
    place(wood(new ConeGeometry(0.5, 0.9, 4), C.wood), 0, 0.25, 1.6, tilt(X, -Math.PI / 2)),
    place(wood(new ConeGeometry(0.5, 0.8, 4), C.wood), 0, 0.25, -1.55, tilt(X, Math.PI / 2)),
    place(piece(new BoxGeometry(0.85, 0.06, 0.8), C.woodDark, random), 0, 0.42, 0),
    place(wood(new BoxGeometry(0.8, 0.07, 0.24), C.woodDark), 0, 0.34, -0.7),
    place(wood(new CylinderGeometry(0.035, 0.05, 1.7, 5), C.woodDark), 0.35, 0.5, 0.3, tilt(Z, 1.2)),
  ];
  return bake(pieces);
}

// Piedra plana para cruzar el pasto o el agua.
export function steppingStone(random: Random) {
  return bake([place(piece(new DodecahedronGeometry(0.45, 0), C.stone, random, { jitter: 0.07, vary: 0.09 }), 0, 0.05, 0, tilt(Y, around(random)), new Vector3(1, 0.22, 0.85))]);
}

// Pedestal con una urna de piedra: el punto de fuga de una avenida de parque.
export function pedestal(random: Random) {
  const stone = (geometry: BufferGeometry, color = C.stone) => piece(geometry, color, random, { vary: 0.07 });
  return bake([
    place(stone(new BoxGeometry(0.85, 0.22, 0.85), C.stoneDark), 0, 0.11, 0),
    place(stone(new BoxGeometry(0.62, 1.1, 0.62)), 0, 0.77, 0),
    place(stone(new BoxGeometry(0.8, 0.16, 0.8), C.stoneDark), 0, 1.4, 0),
    place(stone(new SphereGeometry(0.42, 8, 6)), 0, 1.78, 0, tilt(Y, around(random)), new Vector3(1, 0.85, 1)),
    place(stone(new CylinderGeometry(0.18, 0.3, 0.3, 8)), 0, 2.15, 0),
  ]);
}

// Pila para pájaros.
export function birdbath(random: Random) {
  const stone = (geometry: BufferGeometry, color = C.stone) => piece(geometry, color, random, { vary: 0.07 });
  return bake([
    place(stone(new CylinderGeometry(0.3, 0.42, 0.18, 10), C.stoneDark), 0, 0.09, 0),
    place(stone(new CylinderGeometry(0.13, 0.18, 0.75, 8)), 0, 0.55, 0),
    place(stone(new CylinderGeometry(0.52, 0.32, 0.18, 12)), 0, 1.02, 0),
    place(piece(new CircleGeometry(0.44, 12), C.water, random, { vary: 0.05 }), 0, 1.09, 0, tilt(X, -Math.PI / 2)),
  ]);
}

// Manta de picnic con una cesta.
export function picnicBlanket(random: Random) {
  const pieces: BufferGeometry[] = [];
  // Cuadros: una cuadrícula de parches que alternan color.
  for (let i = 0; i < 4; i++) {
    for (let j = 0; j < 4; j++) {
      pieces.push(
        place(
          piece(new BoxGeometry(0.44, 0.02, 0.44), (i + j) % 2 === 0 ? C.cloth : C.clothLight, random, { vary: 0.05 }),
          -0.66 + i * 0.44,
          0.01,
          -0.66 + j * 0.44,
        ),
      );
    }
  }
  pieces.push(place(piece(new BoxGeometry(0.42, 0.28, 0.32), '#9a7a4e', random, { vary: 0.07 }), 0.55, 0.16, 0.5, tilt(Y, 0.4)));
  pieces.push(place(piece(new BoxGeometry(0.46, 0.05, 0.36), '#7d6140', random), 0.55, 0.32, 0.5, tilt(Y, 0.4)));
  return bake(pieces);
}

// ——— Luces ———

// Farol de papel sobre un poste fino. Su luz va aparte, sin iluminación.
export function paperLantern(random: Random) {
  return bake([
    place(piece(new CylinderGeometry(0.03, 0.04, 1.5, 5), C.iron, random, { vary: 0.08 }), 0, 0.75, 0),
    place(piece(new BoxGeometry(0.22, 0.03, 0.22), C.iron, random), 0, 1.52, 0),
  ]);
}

export const paperLanternGlow = () => new SphereGeometry(0.22, 8, 6).translate(0, 1.32, 0);

// Guirnalda de luces entre dos postes: la cuerda cuelga y los focos se encienden.
export function stringLights(random: Random) {
  const pieces = [
    place(piece(new CylinderGeometry(0.04, 0.05, 2.4, 5), C.wood, random, { vary: 0.07 }), -2, 1.2, 0),
    place(piece(new CylinderGeometry(0.04, 0.05, 2.4, 5), C.wood, random, { vary: 0.07 }), 2, 1.2, 0),
  ];
  const segments = 12;
  for (let i = 0; i < segments; i++) {
    const t = i / segments;
    const next = (i + 1) / segments;
    const a = new Vector3(-2 + t * 4, sag(t), 0);
    const b = new Vector3(-2 + next * 4, sag(next), 0);
    const middle = a.clone().add(b).multiplyScalar(0.5);
    const length = a.distanceTo(b);
    const angle = Math.atan2(b.y - a.y, b.x - a.x);
    pieces.push(place(piece(new BoxGeometry(length, 0.02, 0.02), C.iron, random), middle.x, middle.y, middle.z, tilt(Z, angle)));
  }
  return bake(pieces);
}

const sag = (t: number) => 2.4 - Math.sin(Math.PI * t) * 0.55;

export function stringLightsGlow() {
  const bulbs: BufferGeometry[] = [];
  for (let i = 1; i < 12; i++) {
    const t = i / 12;
    bulbs.push(new OctahedronGeometry(0.07, 0).translate(-2 + t * 4, sag(t) - 0.09, 0));
  }
  return bake(bulbs);
}

export const stringLightHalos = (): [number, number, number][] => [
  [-1.2, 2.1, 0],
  [0, 1.9, 0],
  [1.2, 2.1, 0],
];

// Velas en el suelo, para marcar un camino o un lugar.
export function candles(random: Random) {
  const pieces: BufferGeometry[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = around(random);
    const r = i === 0 ? 0 : 0.12 + random() * 0.1;
    const height = 0.16 + random() * 0.12;
    pieces.push(place(piece(new CylinderGeometry(0.05, 0.055, height, 7), C.paper, random, { vary: 0.05 }), Math.cos(angle) * r, height / 2, Math.sin(angle) * r));
  }
  return bake(pieces);
}

export const candlesGlow = () => new OctahedronGeometry(0.045, 0).translate(0, 0.3, 0);
