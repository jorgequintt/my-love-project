import { BoxGeometry, BufferGeometry, CircleGeometry, CylinderGeometry, Float32BufferAttribute, IcosahedronGeometry, OctahedronGeometry, Quaternion, SphereGeometry, Vector3 } from 'three';
import type { Random } from '@shared/random.ts';
import { PALETTE } from '../ui/theme';
import { bake, GARDEN_COLORS as C, piece, place, tilt } from './assets';
import { at, flat, rod, sector } from './park';

/**
 * La feria de la plaza de los juegos: banderines de colores con focos, casetas con premios, un arco de entrada
 * iluminado, un piso como de tablero, racimos de globos y dados gigantes. Colores de feria pero apagados hacia el
 * violeta, como todo el jardín al atardecer. Base en y = 0, mismo estilo facetado.
 */

const X = new Vector3(1, 0, 0);
const Y = new Vector3(0, 1, 0);
const Z = new Vector3(0, 0, 1);

// Los colores de la feria.
export const FAIR = {
  coral: '#c97b78',
  gold: '#e2bd7e',
  mint: '#86b3a1',
  lilac: '#a28cc0',
  rose: PALETTE.rose,
  red: '#b9506a',
  cream: '#efe2d6',
  plum: '#6a3f5e',
  grout: '#4b3a52',
};
const FLAGS = [FAIR.coral, FAIR.gold, FAIR.mint, FAIR.lilac, FAIR.rose];

// Un triángulo que se ve de los dos lados (banderín, festón). Puntos en (x, y, z).
function pennant(a: Vector3, b: Vector3, c: Vector3, color: string, random: Random) {
  const positions = [a, b, c, a, c, b].flatMap((p) => [p.x, p.y, p.z]);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return piece(geometry, color, random, { vary: 0.04 });
}

// Un poste a rayas rojas y crema, con una bola dorada arriba.
function stripedPole(x: number, z: number, height: number, radius: number, random: Random) {
  const pieces: BufferGeometry[] = [];
  const bands = Math.round(height / 0.3);
  for (let i = 0; i < bands; i++) {
    const band = height / bands;
    pieces.push(place(piece(new CylinderGeometry(radius, radius, band, 8), i % 2 === 0 ? FAIR.red : FAIR.cream, random, { vary: 0.04 }), x, band * (i + 0.5), z));
  }
  pieces.push(place(piece(new CylinderGeometry(radius * 1.8, radius * 2.2, 0.08, 8), C.woodDark, random), x, 0.04, z));
  pieces.push(place(piece(new SphereGeometry(radius * 1.5, 8, 6), FAIR.gold, random, { vary: 0.05 }), x, height + radius, z));
  return pieces;
}

// ——— Banderines ———

/**
 * Banderines de feria: un poste a rayas en x = 0 y la cuerda que va hasta x = BUNTING.span, a la altura donde se ata
 * en el poste del siguiente. Así se arman en ronda (cada uno con su poste, sin postes repetidos). Entre banderín y
 * banderín, un foquito.
 */
export const BUNTING = { span: 4.6, height: 3, tie: 2.85, sag: 0.45, flags: 11 };
const buntingRope = (t: number) => new Vector3(t * BUNTING.span, BUNTING.tie - Math.sin(Math.PI * t) * BUNTING.sag, 0);

export function bunting(random: Random) {
  const pieces = stripedPole(0, 0, BUNTING.height, 0.05, random);
  // La banderita de arriba del poste.
  const top = BUNTING.height + 0.12;
  pieces.push(rod(new Vector3(0, BUNTING.height, 0), new Vector3(0, top + 0.28, 0), 0.02, C.iron, random));
  pieces.push(pennant(new Vector3(0, top + 0.28, 0), new Vector3(0, top + 0.08, 0), new Vector3(0.3, top + 0.18, 0), FAIR.red, random));
  // La cuerda.
  const segments = 14;
  for (let i = 0; i < segments; i++) pieces.push(rod(buntingRope(i / segments), buntingRope((i + 1) / segments), 0.018, C.iron, random));
  // Los banderines, colgando de la cuerda.
  for (let i = 0; i < BUNTING.flags; i++) {
    const t0 = (i + 0.15) / BUNTING.flags;
    const t1 = (i + 0.85) / BUNTING.flags;
    const a = buntingRope(t0);
    const b = buntingRope(t1);
    const tip = a.clone().add(b).multiplyScalar(0.5).add(new Vector3(0, -0.34, 0));
    pieces.push(pennant(a, b, tip, FLAGS[(i + Math.floor(random() * 2)) % FLAGS.length], random));
  }
  return bake(pieces);
}

export function buntingGlow() {
  const bulbs: BufferGeometry[] = [];
  for (let i = 1; i < BUNTING.flags; i++) {
    const p = buntingRope(i / BUNTING.flags);
    bulbs.push(new OctahedronGeometry(0.05, 0).translate(p.x, p.y - 0.05, 0));
  }
  return bake(bulbs);
}

export const buntingHalos = (): [number, number, number][] => [0.25, 0.5, 0.75].map((t) => buntingRope(t).toArray() as [number, number, number]);

// ——— Caseta ———

/**
 * Caseta de feria (el frente mira a +z): mostrador coral, toldo a rayas con festones, el fondo de tablas de
 * colores con dos estantes de premios (ositos y estrellas), latas en pirámide y pelotas sobre el mostrador para
 * tumbarlas, y arriba un cartel dorado con focos alrededor.
 */
const BOOTH = { width: 2.4, depth: 1.1, sign: { y: 2.95, width: 1.5, height: 0.46 } };

export function fairBooth(random: Random) {
  const { width: W, depth: D } = BOOTH;
  const wood = (geometry: BufferGeometry, color: string = C.wood) => piece(geometry, color, random, { vary: 0.05 });
  const pieces = [place(wood(new BoxGeometry(W, 0.1, D), C.woodDark), 0, 0.05, 0)];
  // El fondo: tablas verticales de colores.
  const boards = 6;
  for (let i = 0; i < boards; i++) {
    const x = -W / 2 + (W / boards) * (i + 0.5);
    pieces.push(place(wood(new BoxGeometry(W / boards - 0.01, 2.2, 0.06), i % 2 === 0 ? FAIR.cream : FAIR.mint), x, 1.2, -D / 2 + 0.03));
  }
  // Los costados (hasta media altura) y el mostrador.
  for (const side of [-1, 1]) pieces.push(place(wood(new BoxGeometry(0.06, 1, D)), side * (W / 2 - 0.03), 0.6, 0));
  pieces.push(place(wood(new BoxGeometry(W, 0.9, 0.1), FAIR.coral), 0, 0.55, D / 2 - 0.05));
  pieces.push(place(wood(new BoxGeometry(W, 0.12, 0.11), FAIR.cream), 0, 0.72, D / 2 - 0.04));
  pieces.push(place(wood(new BoxGeometry(W + 0.08, 0.06, 0.3)), 0, 1.03, D / 2 - 0.08));
  // Los cuatro postes.
  for (const sx of [-1, 1]) {
    for (const sz of [-1, 1]) pieces.push(place(wood(new CylinderGeometry(0.045, 0.05, 2.5, 6), FAIR.cream), sx * (W / 2 - 0.04), 1.25, sz * (D / 2 - 0.04)));
  }
  // El toldo a rayas, inclinado hacia adelante, y sus festones.
  const back = new Vector3(0, 2.6, -D / 2);
  const front = new Vector3(0, 2.2, D / 2 + 0.35);
  const length = back.distanceTo(front);
  const slope = Math.atan2(back.y - front.y, front.z - back.z);
  const stripes = 8;
  for (let i = 0; i < stripes; i++) {
    const x = -W / 2 - 0.1 + ((W + 0.2) / stripes) * (i + 0.5);
    const color = i % 2 === 0 ? FAIR.red : FAIR.cream;
    pieces.push(place(piece(new BoxGeometry((W + 0.2) / stripes, 0.04, length), color, random, { vary: 0.04 }), x, (back.y + front.y) / 2, (back.z + front.z) / 2, tilt(X, slope)));
    const left = x - (W + 0.2) / stripes / 2;
    const right = x + (W + 0.2) / stripes / 2;
    pieces.push(pennant(new Vector3(left, front.y - 0.02, front.z), new Vector3(right, front.y - 0.02, front.z), new Vector3(x, front.y - 0.22, front.z), color, random));
  }
  // Estantes con premios: ositos abajo, estrellas arriba.
  const BEARS = ['#c99a77', FAIR.rose, FAIR.mint, FAIR.lilac, '#c99a77'];
  for (const y of [1.45, 1.9]) pieces.push(place(wood(new BoxGeometry(W - 0.2, 0.04, 0.24), C.woodDark), 0, y, -D / 2 + 0.17));
  BEARS.forEach((color, i) => {
    const x = -0.9 + i * 0.45;
    const fur = (geometry: BufferGeometry) => piece(geometry, color, random, { vary: 0.06 });
    pieces.push(place(fur(new SphereGeometry(0.1, 7, 5)), x, 1.57, -D / 2 + 0.17, undefined, new Vector3(1, 1.1, 0.9)));
    pieces.push(place(fur(new SphereGeometry(0.075, 7, 5)), x, 1.74, -D / 2 + 0.18));
    for (const side of [-1, 1]) pieces.push(place(fur(new SphereGeometry(0.03, 5, 4)), x + side * 0.055, 1.81, -D / 2 + 0.18));
  });
  for (let i = 0; i < 6; i++) {
    const x = -0.95 + i * 0.38;
    pieces.push(place(piece(new OctahedronGeometry(0.09, 0), FLAGS[i % FLAGS.length], random, { vary: 0.08 }), x, 2.02, -D / 2 + 0.17, tilt(Y, random()), new Vector3(1, 1, 0.45)));
  }
  // Latas en pirámide y tres pelotas.
  const TIN = '#b8b2c2';
  const counter = 1.06;
  [
    [3, 0],
    [2, 1],
    [1, 2],
  ].forEach(([count, row]) => {
    for (let i = 0; i < count; i++) {
      const x = 0.55 + (i - (count - 1) / 2) * 0.11;
      pieces.push(place(piece(new CylinderGeometry(0.05, 0.05, 0.11, 7), i % 2 === row % 2 ? TIN : FAIR.red, random, { vary: 0.06 }), x, counter + 0.055 + row * 0.11, D / 2 - 0.1));
    }
  });
  for (let i = 0; i < 3; i++) pieces.push(place(piece(new IcosahedronGeometry(0.055, 1), FLAGS[i + 1], random, { vary: 0.05 }), -0.7 + i * 0.13, counter + 0.055, D / 2 - 0.08));
  // El cartel, sobre el toldo.
  const { y, width, height } = BOOTH.sign;
  for (const side of [-1, 1]) pieces.push(place(wood(new BoxGeometry(0.05, y - 2.5, 0.05), C.woodDark), side * (width / 2 - 0.15), (y + 2.5) / 2 - height / 2, -D / 2 + 0.05));
  pieces.push(place(wood(new BoxGeometry(width + 0.12, height + 0.12, 0.06), FAIR.plum), 0, y, -D / 2 + 0.03));
  pieces.push(place(wood(new BoxGeometry(width, height, 0.07), FAIR.gold), 0, y, -D / 2 + 0.03));
  // Una estrella en el cartel.
  pieces.push(place(piece(new OctahedronGeometry(0.15, 0), FAIR.red, random, { vary: 0.05 }), 0, y, -D / 2 + 0.08, undefined, new Vector3(1, 1, 0.3)));
  return bake(pieces);
}

const boothBulbs = () => {
  const { y, width, height } = BOOTH.sign;
  const points: [number, number, number][] = [];
  const z = -BOOTH.depth / 2 + 0.09;
  for (let i = 0; i <= 6; i++) {
    const x = -width / 2 - 0.03 + ((width + 0.06) * i) / 6;
    points.push([x, y + height / 2 + 0.06, z], [x, y - height / 2 - 0.06, z]);
  }
  return points;
};
export const fairBoothGlow = () => bake(boothBulbs().map(([x, y, z]) => new OctahedronGeometry(0.04, 0).translate(x, y, z)));
export const fairBoothHalos = (): [number, number, number][] => [
  [0, BOOTH.sign.y, -BOOTH.depth / 2 + 0.15],
  [0, 1.9, 0],
];

// ——— Arco de entrada ———

/**
 * El arco de entrada a la feria: dos postes a rayas (en z = ±1,5; se pasa por debajo a lo largo de x), una banda
 * dorada en arco con focos de los dos lados, y una fila de banderines colgando más abajo.
 */
export const FAIR_ARCH = { half: 1.5, pole: 3, top: 3.55 };
const archPoint = (t: number) => {
  // t de 0 a 1, de un poste al otro.
  const z = -FAIR_ARCH.half + t * FAIR_ARCH.half * 2;
  return new Vector3(0, FAIR_ARCH.pole - 0.15 + Math.sin(Math.PI * t) * (FAIR_ARCH.top - FAIR_ARCH.pole), z);
};

export function fairArch(random: Random) {
  const { half, pole } = FAIR_ARCH;
  const pieces = [...stripedPole(0, -half, pole, 0.07, random), ...stripedPole(0, half, pole, 0.07, random)];
  const segments = 10;
  for (let i = 0; i < segments; i++) {
    const a = archPoint(i / segments);
    const b = archPoint((i + 1) / segments);
    const length = a.distanceTo(b) + 0.02;
    const angle = Math.atan2(b.y - a.y, b.z - a.z);
    const middle = a.clone().add(b).multiplyScalar(0.5);
    pieces.push(place(piece(new BoxGeometry(0.1, 0.42, length), FAIR.plum, random, { vary: 0.04 }), middle.x, middle.y, middle.z, tilt(X, -angle)));
    pieces.push(place(piece(new BoxGeometry(0.12, 0.3, length), FAIR.gold, random, { vary: 0.04 }), middle.x, middle.y, middle.z, tilt(X, -angle)));
  }
  // La cuerda de banderines, de poste a poste.
  const low = pole - 0.55;
  pieces.push(rod(new Vector3(0, low, -half), new Vector3(0, low, half), 0.018, C.iron, random));
  const flags = 7;
  for (let i = 0; i < flags; i++) {
    const z0 = -half + ((half * 2) / flags) * (i + 0.12);
    const z1 = -half + ((half * 2) / flags) * (i + 0.88);
    pieces.push(pennant(new Vector3(0, low, z0), new Vector3(0, low, z1), new Vector3(0, low - 0.3, (z0 + z1) / 2), FLAGS[i % FLAGS.length], random));
  }
  return bake(pieces);
}

export function fairArchGlow() {
  const bulbs: BufferGeometry[] = [];
  for (let i = 1; i < 12; i++) {
    const p = archPoint(i / 12);
    for (const side of [-1, 1]) bulbs.push(new OctahedronGeometry(0.045, 0).translate(side * 0.075, p.y, p.z));
  }
  return bake(bulbs);
}

export const fairArchHalos = (): [number, number, number][] => [0.25, 0.5, 0.75].map((t) => archPoint(t).toArray() as [number, number, number]);

// ——— Piso de tablero ———

/**
 * El piso de la plaza, como un tablero de juego: un borde de casillas a cuadros (dos filas, crema y ciruela), una
 * rueda de ocho gajos de colores (como una ruleta) y en el centro una estrella dorada sobre un círculo crema.
 * Encima va el halo del portal.
 */
export const GAME_FLOOR = { radius: 4.4, height: 0.022 };
export function gameFloor(random: Random) {
  const y = GAME_FLOOR.height;
  const R = GAME_FLOOR.radius;
  const pieces = [place(piece(new CylinderGeometry(R, R + 0.08, 0.02, 32), FAIR.grout, random, { vary: 0.03 }), 0, 0.01, 0)];
  const tiles = 32;
  const step = (Math.PI * 2) / tiles;
  [
    [3.55, 3.94],
    [3.98, 4.36],
  ].forEach(([inner, outer], row) => {
    const gap = 0.02 / outer;
    for (let i = 0; i < tiles; i++) pieces.push(sector(inner, outer, i * step + gap, (i + 1) * step - gap, y, (i + row) % 2 === 0 ? FAIR.cream : FAIR.plum, random));
  });
  const wedges = 8;
  const WHEEL = [FAIR.coral, FAIR.gold, FAIR.mint, FAIR.lilac];
  for (let i = 0; i < wedges; i++) {
    const gap = 0.025 / 3.4;
    pieces.push(sector(1.05, 3.45, (i / wedges) * Math.PI * 2 + gap, ((i + 1) / wedges) * Math.PI * 2 - gap, y, WHEEL[i % WHEEL.length], random));
  }
  pieces.push(sector(0, 0.98, 0, Math.PI * 2, y, FAIR.cream, random));
  // La estrella de cinco puntas.
  const points = 5;
  for (let i = 0; i < points; i++) {
    const angle = (i / points) * Math.PI * 2;
    const half = Math.PI / points;
    pieces.push(flat([[[0, 0], at(angle - half, 0.34), at(angle, 0.82)]], y + 0.003, FAIR.gold, random));
    pieces.push(flat([[[0, 0], at(angle, 0.82), at(angle + half, 0.34)]], y + 0.003, '#c99a5e', random));
  }
  return bake(pieces);
}

// ——— Globos ———

// Un racimo de globos atados a una estaca, flotando a distintas alturas.
export function balloons(random: Random) {
  const pieces = [
    place(piece(new CylinderGeometry(0.03, 0.03, 0.55, 5), C.woodDark, random), 0, 0.27, 0),
    place(piece(new BoxGeometry(0.16, 0.08, 0.16), C.stoneDark, random), 0, 0.04, 0),
  ];
  const count = 5;
  for (let i = 0; i < count; i++) {
    const angle = (i / count) * Math.PI * 2 + random() * 0.5;
    const out = 0.2 + random() * 0.18;
    const height = 1.7 + random() * 0.6;
    const center = new Vector3(Math.cos(angle) * out, height, Math.sin(angle) * out);
    pieces.push(rod(new Vector3(0, 0.55, 0), center.clone().add(new Vector3(0, -0.2, 0)), 0.008, C.paper, random));
    const color = FLAGS[(i + Math.floor(random() * FLAGS.length)) % FLAGS.length];
    pieces.push(place(piece(new IcosahedronGeometry(0.17, 1), color, random, { vary: 0.05 }), center.x, center.y, center.z, new Quaternion(), new Vector3(1, 1.18, 1)));
    pieces.push(place(piece(new CylinderGeometry(0.01, 0.035, 0.05, 5), color, random), center.x, center.y - 0.21, center.z));
  }
  return bake(pieces);
}

// ——— Dado ———

// Un dado gigante, crema con puntos ciruela (los opuestos suman siete).
const DIE = 0.6;
const PIPS: Record<number, [number, number][]> = {
  1: [[0, 0]],
  2: [
    [-1, -1],
    [1, 1],
  ],
  3: [
    [-1, -1],
    [0, 0],
    [1, 1],
  ],
  4: [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ],
  5: [
    [-1, -1],
    [1, -1],
    [0, 0],
    [-1, 1],
    [1, 1],
  ],
  6: [
    [-1, -1],
    [1, -1],
    [-1, 0],
    [1, 0],
    [-1, 1],
    [1, 1],
  ],
};
export function dice(random: Random) {
  const half = DIE / 2;
  const pieces = [place(piece(new BoxGeometry(DIE, DIE, DIE), FAIR.cream, random, { vary: 0.03 }), 0, half, 0)];
  // Cada cara: su número, su normal y dos ejes sobre ella.
  const faces: [number, Vector3, Vector3, Vector3][] = [
    [1, Y, X, Z],
    [6, Y.clone().negate(), X, Z],
    [2, X, Z, Y],
    [5, X.clone().negate(), Z, Y],
    [3, Z, X, Y],
    [4, Z.clone().negate(), X, Y],
  ];
  for (const [number, normal, u, v] of faces) {
    const rotation = new Quaternion().setFromUnitVectors(Z, normal);
    for (const [a, b] of PIPS[number]) {
      const p = normal
        .clone()
        .multiplyScalar(half + 0.003)
        .addScaledVector(u, a * DIE * 0.27)
        .addScaledVector(v, b * DIE * 0.27);
      pieces.push(place(piece(new CircleGeometry(0.055, 8), FAIR.plum, random, { vary: 0.03 }), p.x, p.y + half, p.z, rotation));
    }
  }
  return bake(pieces);
}
