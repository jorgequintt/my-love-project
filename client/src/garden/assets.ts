import {
  BoxGeometry,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DodecahedronGeometry,
  Float32BufferAttribute,
  IcosahedronGeometry,
  Matrix4,
  OctahedronGeometry,
  Quaternion,
  Vector3,
  type ColorRepresentation,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import type { FlowerColor } from '@shared/garden.ts';
import type { Random } from '@shared/random.ts';
import { PALETTE } from '../ui/theme';

/**
 * Assets del jardín, generados por código: low-poly facetado, con el color en los vértices y la base en y = 0.
 * Mismo lenguaje que los personajes. No hay nada que descargar y cada variante sale de una semilla.
 */

// Verdes apagados y llevados hacia el violeta: bajo la luz rosa del crepúsculo se ven cálidos, no chillones.
export const GARDEN_COLORS = {
  foliageDark: '#2c3a39',
  // Verdes con más vida (Jorge, 27 nov: «el bosque un poco gris, especialmente de día»).
  foliage: '#385244',
  foliageLight: '#4f6b52',
  pine: '#263d34',
  pineLight: '#33503f',
  trunk: '#3b2d36',
  blossom: PALETTE.rose,
  blossomLight: '#f0cde0',
  blossomDeep: '#b88aac',
  grass: '#344d3b',
  grassTip: '#5d7752',
  meadow: '#35493a',
  meadowLight: '#405a42',
  meadowViolet: '#3a3446',
  dirt: '#4a3d4d',
  mud: '#2b2431',
  rock: '#5b5265',
  wood: '#5b4450',
  woodDark: '#3b2e37',
  iron: '#261f2e',
  reed: '#4a5943',
  cattail: '#5a3e3a',
  lily: '#3e5849',
  water: '#3b3053',
  stone: '#6b6274',
  stoneDark: '#4c4556',
  vine: '#3f5341',
  paper: '#f6e3ea',
  cloth: '#8e4258',
  clothLight: '#c98aa2',
};

export const FLOWER_HEX: Record<FlowerColor, string> = {
  rose: PALETTE.rose,
  candle: PALETTE.candle,
  pink: PALETTE.pink,
  lavender: '#a08abb',
  wine: PALETTE.wine,
};

const UP = new Vector3(0, 1, 0);

type PieceOptions = {
  // Desplazamiento aleatorio de cada vértice, en metros. Los vértices compartidos se mueven juntos.
  jitter?: number;
  // Variación de brillo entre caras, para que las facetas se lean.
  vary?: number;
};

// Deja la geometría sin índices y con color por cara: cada triángulo, su propio tono.
export function piece(geometry: BufferGeometry, color: ColorRepresentation, random: Random, { jitter = 0, vary = 0.06 }: PieceOptions = {}) {
  const flat = geometry.index ? geometry.toNonIndexed() : geometry;
  flat.deleteAttribute('uv');
  flat.deleteAttribute('normal');
  const position = flat.getAttribute('position');

  if (jitter > 0) {
    const offsets = new Map<string, [number, number, number]>();
    for (let i = 0; i < position.count; i++) {
      const key = `${position.getX(i).toFixed(3)},${position.getY(i).toFixed(3)},${position.getZ(i).toFixed(3)}`;
      let offset = offsets.get(key);
      if (!offset) {
        offset = [(random() * 2 - 1) * jitter, (random() * 2 - 1) * jitter, (random() * 2 - 1) * jitter];
        offsets.set(key, offset);
      }
      position.setXYZ(i, position.getX(i) + offset[0], position.getY(i) + offset[1], position.getZ(i) + offset[2]);
    }
  }

  const base = new Color(color);
  const tone = new Color();
  const colors = new Float32Array(position.count * 3);
  for (let face = 0; face < position.count / 3; face++) {
    tone.copy(base).multiplyScalar(1 - vary + 2 * vary * random());
    for (let v = 0; v < 3; v++) tone.toArray(colors, (face * 3 + v) * 3);
  }
  flat.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return flat;
}

export const place = (geometry: BufferGeometry, x: number, y: number, z: number, rotation = new Quaternion(), scale = new Vector3(1, 1, 1)) =>
  geometry.applyMatrix4(new Matrix4().compose(new Vector3(x, y, z), rotation, scale));

// Une las piezas y calcula normales planas (una por cara, porque no hay vértices compartidos).
export function bake(pieces: BufferGeometry[]) {
  const merged = mergeGeometries(pieces);
  merged.computeVertexNormals();
  merged.computeBoundingSphere();
  return merged;
}

// Hoja de pasto o junco: un triángulo del color de la base a una punta más clara, un poco inclinado hacia afuera.
export function blade(random: Random, height: number, width: number, angle: number, lean: number, base: string, tip: string) {
  const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  const side = new Vector3(-out.z, 0, out.x).multiplyScalar(width / 2);
  const top = out.clone().multiplyScalar(lean * height).setY(height);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute([-side.x, 0, -side.z, side.x, 0, side.z, top.x, top.y, top.z], 3));
  const b = new Color(base).multiplyScalar(0.9 + 0.2 * random());
  const t = new Color(tip).multiplyScalar(0.9 + 0.2 * random());
  geometry.setAttribute('color', new Float32BufferAttribute([...b.toArray(), ...b.toArray(), ...t.toArray()], 3));
  return geometry;
}

export const tilt = (axis: Vector3, angle: number) => new Quaternion().setFromAxisAngle(axis, angle);
export const around = (random: Random) => random() * Math.PI * 2;

// Tronco del bosque: cónico, con una curva suave a media altura y la base ensanchada en raíces.
function trunk(random: Random, height: number, base: number, top: number) {
  const bend = new Vector3(random() - 0.5, 0, random() - 0.5).multiplyScalar(0.12);
  const lower = height * 0.55;
  const middle = base + (top - base) * 0.55;
  const pieces = [
    place(piece(new CylinderGeometry(middle, base, lower, 6, 2), GARDEN_COLORS.trunk, random, { jitter: 0.03 }), 0, lower / 2, 0),
    place(
      piece(new CylinderGeometry(top, middle, height - lower + 0.05, 6, 2), GARDEN_COLORS.trunk, random, { jitter: 0.02 }),
      bend.x,
      lower + (height - lower) / 2 - 0.02,
      bend.z,
      tilt(new Vector3(bend.z, 0, -bend.x).normalize(), 0.08),
    ),
  ];
  // Raíces: unas cuñas bajitas alrededor del pie.
  for (let i = 0; i < 4; i++) {
    const angle = (i / 4) * Math.PI * 2 + random();
    pieces.push(
      place(
        piece(new ConeGeometry(base * 0.7, base * 2.2, 4), GARDEN_COLORS.trunk, random),
        Math.cos(angle) * base * 0.9,
        base * 0.6,
        Math.sin(angle) * base * 0.9,
        tilt(new Vector3(-Math.sin(angle), 0, Math.cos(angle)), 1.15),
      ),
    );
  }
  return { pieces, bend };
}

// Rama que sale del tronco en (x, y, z) hacia `angle` (en el plano), inclinada `lean` radianes desde la vertical.
// La base queda pegada al tronco y la punta hacia afuera y arriba.
function branch(random: Random, x: number, y: number, z: number, angle: number, length: number, lean: number) {
  const out = new Vector3(Math.cos(angle), 0, Math.sin(angle));
  // Girar el eje Y alrededor de (sin, 0, −cos) lo lleva hacia `out`.
  const rotation = tilt(new Vector3(Math.sin(angle), 0, -Math.cos(angle)), lean);
  const half = length / 2;
  return place(
    piece(new CylinderGeometry(0.035, 0.08, length, 5), GARDEN_COLORS.trunk, random),
    x + out.x * Math.sin(lean) * half,
    y + Math.cos(lean) * half,
    z + out.z * Math.sin(lean) * half,
    rotation,
  );
}

// Árbol de bosque, ~6,5 m: tronco alto y una copa de varios racimos, oscuros abajo y más claros arriba.
export function roundTree(random: Random) {
  const height = 4.1 + random() * 0.6;
  const { pieces, bend } = trunk(random, height, 0.28, 0.11);
  const first = around(random);
  for (const [k, rise] of [
    [0, 0.75],
    [1, 0.88],
  ]) {
    // Dos ramas hacia lados opuestos, que terminan dentro de la copa.
    pieces.push(branch(random, bend.x, height * rise, bend.z, first + k * Math.PI + (random() - 0.5) * 0.6, 1.2, 0.8));
  }
  const blobs = 5 + Math.floor(random() * 2);
  for (let i = 0; i < blobs; i++) {
    const crown = i === 0;
    const angle = (i / blobs) * Math.PI * 2 + random();
    const radius = crown ? 1.4 + random() * 0.3 : 1.05 + random() * 0.5;
    const spread = crown ? 0 : 0.9 + random() * 0.4;
    const y = crown ? height + 1.7 : height + 0.2 + random() * 1.1;
    // Los racimos de abajo, en sombra; los de arriba reciben la luz del cielo.
    const color = crown || y > height + 0.9 ? GARDEN_COLORS.foliageLight : random() < 0.5 ? GARDEN_COLORS.foliage : GARDEN_COLORS.foliageDark;
    pieces.push(
      place(
        piece(new IcosahedronGeometry(radius, 0), color, random, { jitter: 0.18, vary: 0.08 }),
        bend.x * 2 + Math.cos(angle) * spread,
        y,
        bend.z * 2 + Math.sin(angle) * spread,
        tilt(UP, around(random)),
        new Vector3(1, 0.8, 1),
      ),
    );
  }
  return bake(pieces);
}

// Pino alto, ~9 m: tronco desnudo abajo y seis pisos de ramas que se afinan hasta una punta delgada.
export function pineTree(random: Random) {
  const height = 2.0 + random() * 0.5;
  const { pieces } = trunk(random, height + 1.2, 0.2, 0.08);
  const tiers = 6;
  for (let i = 0; i < tiers; i++) {
    const t = i / (tiers - 1);
    const radius = 1.6 - t * 1.15;
    const tier = 1.8 - t * 0.75;
    pieces.push(
      place(
        piece(new ConeGeometry(radius, tier, 7), i % 2 === 0 ? GARDEN_COLORS.pine : GARDEN_COLORS.pineLight, random, { jitter: 0.12, vary: 0.07 }),
        0,
        height + i * 1.0 + tier / 2,
        0,
        tilt(UP, around(random)),
      ),
    );
  }
  return bake(pieces);
}

// Árbol en flor, ~4,5 m: más bajo que el bosque, un acento rosado con la copa llena.
export function blossomTree(random: Random) {
  const height = 2.6 + random() * 0.4;
  const { pieces, bend } = trunk(random, height, 0.2, 0.08);
  const first = around(random);
  for (const k of [0, 1]) pieces.push(branch(random, bend.x, height * 0.82, bend.z, first + k * Math.PI, 1.1, 0.75));
  const colors = [GARDEN_COLORS.blossomLight, GARDEN_COLORS.blossom, GARDEN_COLORS.blossomDeep];
  for (let i = 0; i < 8; i++) {
    const angle = around(random);
    const spread = i === 0 ? 0 : 0.7 + random() * 0.7;
    const y = height + 0.4 + random() * 0.9 + (i === 0 ? 0.7 : 0);
    pieces.push(
      place(
        piece(new IcosahedronGeometry(0.6 + random() * 0.4, 0), colors[y > height + 1 ? 0 : 1 + (i % 2)], random, { jitter: 0.1, vary: 0.07 }),
        bend.x * 2 + Math.cos(angle) * spread,
        y,
        bend.z * 2 + Math.sin(angle) * spread,
        tilt(UP, around(random)),
        new Vector3(1, 0.8, 1),
      ),
    );
  }
  return bake(pieces);
}

export function bush(random: Random, flowering: boolean) {
  const pieces: BufferGeometry[] = [];
  const blobs: { center: Vector3; radius: number }[] = [];
  for (let i = 0; i < 3; i++) {
    const angle = (i / 3) * Math.PI * 2 + random();
    const radius = 0.36 + random() * 0.2;
    const center = new Vector3(Math.cos(angle) * 0.3, radius * 0.75, Math.sin(angle) * 0.3);
    blobs.push({ center, radius });
    const color = [GARDEN_COLORS.foliageDark, GARDEN_COLORS.foliage, GARDEN_COLORS.foliageLight][i];
    pieces.push(place(piece(new IcosahedronGeometry(radius, 0), color, random, { jitter: 0.06, vary: 0.08 }), center.x, center.y, center.z, tilt(UP, around(random)), new Vector3(1, 0.8, 1)));
  }
  if (flowering) {
    const colors = [FLOWER_HEX.rose, FLOWER_HEX.pink, FLOWER_HEX.candle];
    const color = colors[Math.floor(random() * colors.length)];
    for (let i = 0; i < 10; i++) {
      const blob = blobs[i % blobs.length];
      const direction = new Vector3(random() * 2 - 1, 0.3 + random() * 0.7, random() * 2 - 1).normalize();
      const at = blob.center.clone().addScaledVector(direction, blob.radius * 0.85);
      pieces.push(place(piece(new OctahedronGeometry(0.06, 0), color, random), at.x, at.y, at.z));
    }
  }
  return bake(pieces);
}

export function grassTuft(random: Random) {
  const pieces: BufferGeometry[] = [];
  const blades = 5 + Math.floor(random() * 3);
  for (let i = 0; i < blades; i++) {
    pieces.push(blade(random, 0.28 + random() * 0.26, 0.05, (i / blades) * Math.PI * 2 + random() * 0.6, 0.35 + random() * 0.3, GARDEN_COLORS.grass, GARDEN_COLORS.grassTip));
  }
  return bake(pieces);
}

export function reeds(random: Random) {
  const pieces: BufferGeometry[] = [];
  for (let i = 0; i < 5; i++) {
    pieces.push(blade(random, 0.8 + random() * 0.5, 0.05, around(random), 0.08 + random() * 0.12, GARDEN_COLORS.reed, GARDEN_COLORS.grassTip));
  }
  const height = 1.15 + random() * 0.2;
  pieces.push(place(piece(new CylinderGeometry(0.008, 0.012, height, 3), GARDEN_COLORS.reed, random), 0.02, height / 2, 0));
  pieces.push(place(piece(new CylinderGeometry(0.035, 0.035, 0.2, 5), GARDEN_COLORS.cattail, random), 0.02, height - 0.02, 0));
  return bake(pieces);
}

export function flower(random: Random, color: FlowerColor) {
  const pieces: BufferGeometry[] = [];
  const stems = 1 + Math.floor(random() * 3);
  for (let i = 0; i < stems; i++) {
    const angle = around(random);
    const height = 0.22 + random() * 0.2;
    const lean = 0.12 + random() * 0.15;
    pieces.push(blade(random, height, 0.025, angle, lean, GARDEN_COLORS.grass, GARDEN_COLORS.foliageLight));
    const top = new Vector3(Math.cos(angle) * lean * height, height, Math.sin(angle) * lean * height);
    // Corola plana de cinco pétalos mirando al cielo, apenas inclinada, con el centro color vela.
    const facing = new Quaternion()
      .setFromAxisAngle(UP, around(random))
      .multiply(tilt(new Vector3(1, 0, 0), -Math.PI / 2 + (random() - 0.5) * 0.6));
    pieces.push(place(piece(new CircleGeometry(0.075, 5), FLOWER_HEX[color], random, { jitter: 0.012, vary: 0.1 }), top.x, top.y, top.z, facing));
    pieces.push(place(piece(new OctahedronGeometry(0.02, 0), PALETTE.candle, random), top.x, top.y + 0.012, top.z));
  }
  return bake(pieces);
}

export function rock(random: Random) {
  return bake([
    place(piece(new DodecahedronGeometry(0.5, 0), GARDEN_COLORS.rock, random, { jitter: 0.12, vary: 0.1 }), 0, 0.14, 0, tilt(UP, around(random)), new Vector3(1, 0.6, 0.85)),
  ]);
}

export function lilyPad(random: Random, flowering: boolean) {
  const start = around(random);
  const pieces = [place(piece(new CircleGeometry(0.3, 8, start, Math.PI * 2 - 0.55), GARDEN_COLORS.lily, random, { vary: 0.1 }), 0, 0.03, 0, tilt(new Vector3(1, 0, 0), -Math.PI / 2))];
  if (flowering) pieces.push(place(piece(new OctahedronGeometry(0.08, 0), FLOWER_HEX.pink, random), 0.05, 0.08, 0, undefined, new Vector3(1, 0.7, 1)));
  return bake(pieces);
}

// Banco de madera sencillo. Mira hacia +Z.
export function bench(random: Random) {
  const wood = (geometry: BufferGeometry, color: string) => piece(geometry, color, random, { vary: 0.05 });
  const pieces = [
    place(wood(new BoxGeometry(1.5, 0.06, 0.2), GARDEN_COLORS.wood), 0, 0.46, 0.1),
    place(wood(new BoxGeometry(1.5, 0.06, 0.2), GARDEN_COLORS.wood), 0, 0.46, -0.12),
    place(wood(new BoxGeometry(1.5, 0.14, 0.05), GARDEN_COLORS.wood), 0, 0.72, -0.22, tilt(new Vector3(1, 0, 0), -0.15)),
    place(wood(new BoxGeometry(1.5, 0.14, 0.05), GARDEN_COLORS.wood), 0, 0.9, -0.25, tilt(new Vector3(1, 0, 0), -0.15)),
  ];
  for (const x of [-0.65, 0.65]) {
    pieces.push(place(wood(new BoxGeometry(0.07, 0.46, 0.4), GARDEN_COLORS.woodDark), x, 0.23, 0));
    pieces.push(place(wood(new BoxGeometry(0.06, 0.5, 0.06), GARDEN_COLORS.woodDark), x, 0.7, -0.24, tilt(new Vector3(1, 0, 0), -0.15)));
  }
  return bake(pieces);
}

export const LANTERN_LIGHT_HEIGHT = 1.4;

// Farolito: poste de hierro y un tejadito. La luz va aparte, con un material que no recibe iluminación.
export function lanternPost(random: Random) {
  const iron = (geometry: BufferGeometry) => piece(geometry, GARDEN_COLORS.iron, random, { vary: 0.08 });
  return bake([
    place(iron(new BoxGeometry(0.07, 1.3, 0.07)), 0, 0.65, 0),
    place(iron(new BoxGeometry(0.18, 0.04, 0.18)), 0, 1.3, 0),
    place(iron(new ConeGeometry(0.15, 0.12, 4)), 0, 1.56, 0, tilt(UP, Math.PI / 4)),
  ]);
}

export function lanternLight() {
  const geometry = new BoxGeometry(0.12, 0.18, 0.12);
  geometry.translate(0, LANTERN_LIGHT_HEIGHT, 0);
  return geometry;
}
