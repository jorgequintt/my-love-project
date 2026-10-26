import { BoxGeometry, BufferGeometry, CircleGeometry, ConeGeometry, CylinderGeometry, DodecahedronGeometry, Float32BufferAttribute, IcosahedronGeometry, OctahedronGeometry, Quaternion, SphereGeometry, Vector3 } from 'three';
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

/**
 * La fuente grande, la del banco del final: tres pisos de piedra sobre una pileta octogonal con su borde moldurado,
 * ocho pilares en las esquinas (cuatro con su farolito) y una aguja arriba de la que sale el chorro. El agua no va
 * acá: la dibuja FountainWater, que la anima (los espejos de agua, las cortinas que caen de piso en piso y el chorro),
 * con las medidas de GRAND_FOUNTAIN.
 */
const SIDES = 8;
const BASIN = 2.62;
const STONE_LIGHT = '#857b8f';
export const GRAND_FOUNTAIN = {
  // Espejos de agua: altura, radio (a las esquinas) y lados.
  pools: [
    { y: 0.52, radius: 2.29, sides: SIDES },
    { y: 2.02, radius: 1.12, sides: 12 },
    { y: 2.82, radius: 0.54, sides: 10 },
  ],
  // Cortinas que rebalsan de un piso al de abajo: desde (radio, altura) hasta (radio, altura).
  falls: [
    { from: [0.63, 2.85], to: [0.74, 2.03] },
    { from: [1.26, 2.07], to: [1.42, 0.53] },
  ],
  // De dónde sale el chorro.
  jet: 3.22,
  // Los farolitos de las esquinas (los mismos que brillan): [x, y, z].
  lights: Array.from({ length: 4 }, (_, i) => {
    const angle = ((i * 2 + 1) / SIDES) * Math.PI * 2;
    return [Math.sin(angle) * BASIN, 1.1, Math.cos(angle) * BASIN] as [number, number, number];
  }),
};

export function grandFountain(random: Random) {
  const stone = (geometry: BufferGeometry, color: string = C.stone) => piece(geometry, color, random, { vary: 0.06 });
  const pieces = [
    // El escalón de piedra alrededor y la pileta (maciza hasta el fondo del agua).
    place(stone(new CylinderGeometry(3.05, 3.15, 0.12, SIDES), C.stoneDark), 0, 0.06, 0),
    place(stone(new CylinderGeometry(BASIN, BASIN + 0.06, 0.4, SIDES)), 0, 0.2, 0),
    // El pie del centro, la columna con su anillo y el plato del medio (abierto hacia arriba).
    place(stone(new CylinderGeometry(0.55, 0.78, 0.36, SIDES)), 0, 0.58, 0),
    place(stone(new CylinderGeometry(0.28, 0.36, 1.0, SIDES)), 0, 1.2, 0),
    place(stone(new CylinderGeometry(0.42, 0.42, 0.1, SIDES), STONE_LIGHT), 0, 1.72, 0),
    // Los platos van abiertos arriba (solo la pared y el fondo): el agua se ve adentro.
    place(stone(new CylinderGeometry(1.26, 0.45, 0.32, 12, 1, true)), 0, 1.92, 0),
    place(stone(new CircleGeometry(0.45, 12)), 0, 1.77, 0, tilt(X, -Math.PI / 2)),
    place(stone(new CylinderGeometry(1.3, 1.3, 0.06, 12, 1, true), STONE_LIGHT), 0, 2.08, 0),
    // Arriba: otra columna más fina, el plato chico y la aguja.
    place(stone(new CylinderGeometry(0.15, 0.22, 0.62, SIDES)), 0, 2.36, 0),
    place(stone(new CylinderGeometry(0.26, 0.26, 0.08, SIDES), STONE_LIGHT), 0, 2.64, 0),
    place(stone(new CylinderGeometry(0.63, 0.22, 0.22, 10, 1, true)), 0, 2.75, 0),
    place(stone(new CircleGeometry(0.22, 10)), 0, 2.65, 0, tilt(X, -Math.PI / 2)),
    place(stone(new CylinderGeometry(0.05, 0.09, 0.26, 6), STONE_LIGHT), 0, 3.0, 0),
    place(stone(new OctahedronGeometry(0.1, 0), STONE_LIGHT), 0, 3.17, 0),
  ];
  // El borde de la pileta: un tramo moldurado por lado (abajo el muro, encima una tapa más clara que sobresale).
  const edge = 2 * BASIN * Math.sin(Math.PI / SIDES);
  const apothem = BASIN * Math.cos(Math.PI / SIDES);
  for (let i = 0; i < SIDES; i++) {
    const angle = ((i + 0.5) / SIDES) * Math.PI * 2;
    const rotation = tilt(Y, angle);
    const at = (r: number) => [Math.sin(angle) * r, Math.cos(angle) * r] as const;
    const [wx, wz] = at(apothem - 0.15);
    pieces.push(place(stone(new BoxGeometry(edge, 0.24, 0.3)), wx, 0.52, wz, rotation));
    const [cx, cz] = at(apothem - 0.13);
    pieces.push(place(stone(new BoxGeometry(edge + 0.04, 0.06, 0.4), STONE_LIGHT), cx, 0.66, cz, rotation));
  }
  // Los pilares de las esquinas: cuatro llevan farolito (los de los lados impares).
  for (let i = 0; i < SIDES; i++) {
    const angle = (i / SIDES) * Math.PI * 2;
    const x = Math.sin(angle) * (BASIN - 0.05);
    const z = Math.cos(angle) * (BASIN - 0.05);
    const lit = i % 2 === 1;
    pieces.push(place(stone(new BoxGeometry(0.24, lit ? 0.38 : 0.26, 0.24), STONE_LIGHT), x, 0.69 + (lit ? 0.19 : 0.13), z, tilt(Y, angle)));
    if (lit) pieces.push(place(piece(new CylinderGeometry(0.1, 0.07, 0.1, 6), C.iron, random), x, 1.12, z));
    else pieces.push(place(stone(new OctahedronGeometry(0.09, 0)), x, 0.92, z));
  }
  return bake(pieces);
}

// Las llamitas de los cuatro farolitos de las esquinas.
export const grandFountainGlow = () => {
  const pieces = GRAND_FOUNTAIN.lights.map(([x, y, z]) => new OctahedronGeometry(0.075, 0).translate(x, y + 0.08, z));
  return bake(pieces.map((geometry) => geometry.toNonIndexed()));
};

/**
 * Farol de gancho: un poste de hierro fino de 2,5 m que se curva arriba, y de la punta cuelga un farolito de vidrio
 * con su vela. Más alto que los faroles de papel: alumbra desde arriba.
 */
const HOOK = { height: 2.5, reach: 0.4, hang: 2.08 };
export function hookLantern(random: Random) {
  const iron = (geometry: BufferGeometry) => piece(geometry, C.iron, random, { vary: 0.08 });
  const pieces = [
    place(iron(new CylinderGeometry(0.03, 0.05, HOOK.height, 6)), 0, HOOK.height / 2, 0),
    place(iron(new CylinderGeometry(0.1, 0.13, 0.08, 6)), 0, 0.04, 0),
  ];
  // La curva de arriba: tramos cortos que van girando hacia afuera y luego bajan un poco.
  const steps = 6;
  let x = 0;
  let y = HOOK.height;
  for (let i = 0; i < steps; i++) {
    const angle = (Math.PI * 0.95 * (i + 0.5)) / steps;
    const length = (HOOK.reach * Math.PI * 0.5) / steps;
    const dx = Math.sin(angle) * length;
    const dy = Math.cos(angle) * length;
    pieces.push(place(iron(new BoxGeometry(0.035, length * 1.15, 0.035)), x + dx / 2, y + dy / 2, 0, tilt(Z, -angle)));
    x += dx;
    y += dy;
  }
  // La cadenita y el farolito: base, cuatro varillas, techito.
  const top = HOOK.hang + 0.16;
  pieces.push(place(iron(new BoxGeometry(0.015, y - top, 0.015)), x, (y + top) / 2, 0));
  pieces.push(place(iron(new BoxGeometry(0.15, 0.025, 0.15)), x, HOOK.hang - 0.13, 0));
  for (const [sx, sz] of [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ]) {
    pieces.push(place(iron(new BoxGeometry(0.015, 0.26, 0.015)), x + sx * 0.065, HOOK.hang, sz * 0.065));
  }
  pieces.push(place(iron(new ConeGeometry(0.12, 0.1, 4)), x, HOOK.hang + 0.17, 0, tilt(Y, Math.PI / 4)));
  return bake(pieces);
}
// Dónde está la vela del farolito (la misma cuenta que la curva).
const hookTip = () => {
  let x = 0;
  for (let i = 0; i < 6; i++) x += Math.sin((Math.PI * 0.95 * (i + 0.5)) / 6) * ((HOOK.reach * Math.PI * 0.5) / 6);
  return x;
};
export const hookLanternGlow = () => new OctahedronGeometry(0.055, 0).translate(hookTip(), HOOK.hang - 0.02, 0);
export const hookLanternHalo = (): [number, number, number][] => [[hookTip(), HOOK.hang, 0]];

/**
 * La glorieta del claro, para bailar debajo: ocho columnas finas color crema (como de hierro pintado), sin baranda
 * (se entra por cualquier lado), y en vez de techo una cúpula abierta de costillas curvas, por donde se ven las
 * estrellas y las luciérnagas. Enredaderas con flores suben por las columnas y cuelgan en guirnaldas entre ellas;
 * guirnaldas de luces siguen las costillas hasta la punta; cuatro farolitos cuelgan entre columna y columna; y el piso,
 * apenas sobre el pasto, tiene pétalos de rosa. Lo único sólido son las columnas (ver CATALOG.glorieta.ring).
 */
export const GLORIETA = { columns: 8, radius: 3, height: 2.75, dome: 1.5, floor: 3.4 };
const CREAM = '#ead9d0';
// Hojas de la enredadera, más claras que las del bosque: se leen contra el crema y la noche.
const LEAF = '#6f8f68';
const glorietaPoint = (angle: number, r: number, y: number) => new Vector3(Math.sin(angle) * r, y, Math.cos(angle) * r);
// La costilla de la cúpula: de lo alto de la columna a la punta, en un cuarto de elipse.
const rib = (t: number) => {
  const phi = (t * Math.PI) / 2;
  return [GLORIETA.radius * Math.cos(phi), GLORIETA.height + GLORIETA.dome * Math.sin(phi)] as const;
};
// La guirnalda entre dos columnas: cuelga, con su punto más bajo a mitad de camino.
const garland = (from: number, to: number, t: number) => {
  const angle = from + (to - from) * t;
  const sag = 0.42 * Math.sin(t * Math.PI);
  return glorietaPoint(angle, GLORIETA.radius * (1 - 0.06 * Math.sin(t * Math.PI)), GLORIETA.height - 0.12 - sag);
};
const columnAngle = (i: number) => (i / GLORIETA.columns) * Math.PI * 2;

// Una vara recta de `a` a `b` (para costillas, vigas y guirnaldas).
export function rod(a: Vector3, b: Vector3, width: number, color: string, random: Random) {
  const length = a.distanceTo(b);
  const geometry = piece(new BoxGeometry(width, length, width), color, random, { vary: 0.05 });
  const direction = b.clone().sub(a).normalize();
  const rotation = new Quaternion().setFromUnitVectors(new Vector3(0, 1, 0), direction);
  return place(geometry, (a.x + b.x) / 2, (a.y + b.y) / 2, (a.z + b.z) / 2, rotation);
}

// La rosa de piedra del piso: colores y radios (de afuera hacia adentro).
const ROSETTE = {
  grout: '#6f5f6d',
  pale: '#ddd0d4',
  rose: '#c49fb1',
  field: '#e9ddd8',
  starLight: '#d8b2c3',
  starDark: '#9a6681',
  starBack: '#c7a6b6',
  center: '#e9c47e',
  // Anillos de baldosas: [radio de adentro, radio de afuera, cuántas].
  rings: [
    [2.28, 3.0, 24],
    [1.5, 2.16, 16],
  ] as const,
  fieldRadius: 1.38,
};

// Triángulos chatos sobre el piso, a la altura `y`, mirando hacia arriba. Puntos en (x, z).
export function flat(triangles: [number, number][][], y: number, color: string, random: Random) {
  const positions: number[] = [];
  for (const [a, b, c] of triangles) {
    // Que mire hacia arriba: la normal (b − a) × (c − a) tiene que apuntar a +y, o sea este producto, negativo.
    const cross = (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
    const ordered = cross < 0 ? [a, b, c] : [a, c, b];
    for (const [x, z] of ordered) positions.push(x, y, z);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  return piece(geometry, color, random, { vary: 0.05 });
}
export const at = (angle: number, r: number): [number, number] => [Math.sin(angle) * r, Math.cos(angle) * r];

// Un tramo de anillo (una baldosa curva), con una junta angosta a cada lado.
export function sector(inner: number, outer: number, from: number, to: number, y: number, color: string, random: Random) {
  const steps = 3;
  const triangles: [number, number][][] = [];
  for (let k = 0; k < steps; k++) {
    const a = from + ((to - from) * k) / steps;
    const b = from + ((to - from) * (k + 1)) / steps;
    triangles.push([at(a, inner), at(a, outer), at(b, outer)], [at(a, inner), at(b, outer), at(b, inner)]);
  }
  return flat(triangles, y, color, random);
}

// La rosa: dos anillos de baldosas curvas que alternan piedra pálida y rosada, un círculo de piedra clara, y en el
// centro una estrella de ocho puntas (una hacia cada columna, cada punta mitad clara y mitad oscura, como una rosa
// de los vientos) sobre otra más chica girada, y un medallón dorado en el medio.
function rosette(random: Random) {
  const pieces: BufferGeometry[] = [];
  const grout = 0.012;
  for (const [inner, outer, count] of ROSETTE.rings) {
    const step = (Math.PI * 2) / count;
    for (let i = 0; i < count; i++) {
      // Las juntas en ángulo, más finas por fuera: la misma separación en metros.
      const gap = grout / outer;
      pieces.push(sector(inner, outer, i * step + gap, (i + 1) * step - gap, 0.032, i % 2 === 0 ? ROSETTE.pale : ROSETTE.rose, random));
    }
  }
  pieces.push(sector(0, ROSETTE.fieldRadius, 0, Math.PI * 2, 0.032, ROSETTE.field, random));
  const columns = GLORIETA.columns;
  const star = (offset: number, tip: number, waist: number, y: number, light: string, dark: string) => {
    for (let i = 0; i < columns; i++) {
      const angle = columnAngle(i) + offset;
      const half = Math.PI / columns;
      pieces.push(flat([[[0, 0], at(angle - half, waist), at(angle, tip)]], y, light, random));
      pieces.push(flat([[[0, 0], at(angle, tip), at(angle + half, waist)]], y, dark, random));
    }
  };
  // La de atrás, más chica y entre las puntas de la grande.
  star(Math.PI / columns, 0.86, 0.32, 0.035, ROSETTE.starBack, ROSETTE.starBack);
  star(0, 1.26, 0.42, 0.038, ROSETTE.starLight, ROSETTE.starDark);
  pieces.push(sector(0, 0.2, 0, Math.PI * 2, 0.04, ROSETTE.center, random));
  return pieces;
}

export function glorieta(random: Random) {
  const cream = (geometry: BufferGeometry) => piece(geometry, CREAM, random, { vary: 0.05 });
  const { columns, radius, height } = GLORIETA;
  // El piso: la base oscura (que es también la junta entre baldosas y el borde) y encima la rosa de piedra.
  const pieces = [place(piece(new CylinderGeometry(GLORIETA.floor, GLORIETA.floor + 0.08, 0.03, 24), ROSETTE.grout, random, { vary: 0.03 }), 0, 0.015, 0), ...rosette(random)];
  for (let i = 0; i < columns; i++) {
    const angle = columnAngle(i);
    const next = columnAngle(i + 1);
    const base = glorietaPoint(angle, radius, 0);
    // La columna, con su base y su capitel.
    pieces.push(place(cream(new CylinderGeometry(0.055, 0.07, height, 8)), base.x, height / 2, base.z));
    pieces.push(place(cream(new CylinderGeometry(0.12, 0.13, 0.12, 8)), base.x, 0.06, base.z));
    pieces.push(place(cream(new CylinderGeometry(0.11, 0.07, 0.1, 8)), base.x, height - 0.03, base.z));
    // La viga de arriba hasta la columna siguiente.
    pieces.push(rod(glorietaPoint(angle, radius, height + 0.02), glorietaPoint(next, radius, height + 0.02), 0.06, CREAM, random));
    // La costilla de la cúpula.
    for (let k = 0; k < 7; k++) {
      const [r0, y0] = rib(k / 7);
      const [r1, y1] = rib((k + 1) / 7);
      pieces.push(rod(glorietaPoint(angle, r0, y0), glorietaPoint(angle, r1, y1), 0.05, CREAM, random));
    }
    // La enredadera que sube por la columna, en espiral, con alguna flor.
    for (let k = 0; k < 11; k++) {
      const turn = k * 0.95 + i;
      const at = base.clone().add(new Vector3(Math.cos(turn) * 0.09, 0.2 + k * 0.23, Math.sin(turn) * 0.09));
      const flower = k % 2 === 1;
      pieces.push(place(piece(new OctahedronGeometry(flower ? 0.055 : 0.075, 0), flower ? C.blossom : LEAF, random, { vary: 0.12 }), at.x, at.y, at.z, tilt(Y, random() * 3), new Vector3(1, 0.6, 1)));
    }
    // La guirnalda de hojas y flores que cuelga entre esta columna y la siguiente.
    for (let k = 0; k < 6; k++) pieces.push(rod(garland(angle, next, k / 6), garland(angle, next, (k + 1) / 6), 0.03, LEAF, random));
    for (let k = 1; k < 9; k++) {
      const at = garland(angle, next, k / 9);
      const flower = k % 2 === 0;
      pieces.push(place(piece(new OctahedronGeometry(flower ? 0.06 : 0.08, 0), flower ? (k % 4 === 0 ? C.blossomLight : C.blossom) : LEAF, random, { vary: 0.12 }), at.x, at.y - 0.02, at.z, tilt(Y, random() * 3)));
    }
    // En tres de las costillas, la enredadera sube también por la cúpula.
    if (i % 3 === 0) {
      for (let k = 1; k < 8; k++) {
        const [r, y] = rib(k / 9);
        const at = glorietaPoint(angle, r, y + 0.03);
        pieces.push(place(piece(new OctahedronGeometry(k % 3 === 0 ? 0.05 : 0.07, 0), k % 3 === 0 ? C.blossom : LEAF, random, { vary: 0.12 }), at.x, at.y, at.z, tilt(Y, random() * 3)));
      }
    }
    // Un farolito colgando en el medio de un lado de por medio.
    if (i % 2 === 1) {
      const top = garland(angle, next, 0.5);
      const hang = top.clone().setY(top.y - 0.42);
      pieces.push(rod(top, hang.clone().setY(hang.y + 0.14), 0.012, C.iron, random));
      pieces.push(place(piece(new BoxGeometry(0.13, 0.02, 0.13), C.iron, random), hang.x, hang.y - 0.12, hang.z));
      pieces.push(place(piece(new ConeGeometry(0.1, 0.09, 4), C.iron, random), hang.x, hang.y + 0.15, hang.z, tilt(Y, Math.PI / 4)));
      for (const [sx, sz] of [
        [-1, -1],
        [1, -1],
        [-1, 1],
        [1, 1],
      ]) {
        pieces.push(place(piece(new BoxGeometry(0.012, 0.22, 0.012), C.iron, random), hang.x + sx * 0.055, hang.y, hang.z + sz * 0.055));
      }
    }
  }
  // La punta de la cúpula.
  pieces.push(place(cream(new CylinderGeometry(0.1, 0.16, 0.1, 8)), 0, height + GLORIETA.dome + 0.03, 0));
  pieces.push(place(cream(new OctahedronGeometry(0.11, 0)), 0, height + GLORIETA.dome + 0.2, 0));
  // Pétalos de rosa en el piso.
  for (let k = 0; k < 80; k++) {
    const angle = random() * Math.PI * 2;
    const r = Math.sqrt(random()) * (radius - 0.2);
    const color = [C.blossom, C.blossomLight, PALETTE.wine][Math.floor(random() * 3)];
    pieces.push(place(piece(new CircleGeometry(0.045, 5), color, random, { vary: 0.1 }), Math.sin(angle) * r, 0.042, Math.cos(angle) * r, tilt(X, -Math.PI / 2).premultiply(tilt(Y, random() * 6))));
  }
  return bake(pieces);
}

// Las lucecitas (por las costillas y las guirnaldas) y las velas de los farolitos colgantes.
function glorietaLights() {
  const bulbs: Vector3[] = [];
  const candles: Vector3[] = [];
  for (let i = 0; i < GLORIETA.columns; i++) {
    const angle = columnAngle(i);
    const next = columnAngle(i + 1);
    for (const t of [0.18, 0.38, 0.58, 0.78]) {
      const [r, y] = rib(t);
      bulbs.push(glorietaPoint(angle, r, y - 0.06));
    }
    for (const t of [0.25, 0.5, 0.75]) bulbs.push(garland(angle, next, t).add(new Vector3(0, -0.08, 0)));
    if (i % 2 === 1) candles.push(garland(angle, next, 0.5).add(new Vector3(0, -0.42, 0)));
  }
  return { bulbs, candles };
}
export const glorietaGlow = () => {
  const { bulbs, candles } = glorietaLights();
  return bake([
    ...bulbs.map((p) => new OctahedronGeometry(0.035, 0).translate(p.x, p.y, p.z).toNonIndexed()),
    ...candles.map((p) => new OctahedronGeometry(0.05, 0).translate(p.x, p.y, p.z).toNonIndexed()),
  ]);
};
// Halos solo en las velas y en una lucecita de cada guirnalda (no en todas: son muchas).
export const glorietaHalos = (): [number, number, number][] => {
  const { bulbs, candles } = glorietaLights();
  return [...candles, ...bulbs.filter((_, i) => i % 7 === 5)].map((p) => [p.x, p.y, p.z]);
};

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
