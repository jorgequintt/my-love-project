import { CylinderGeometry, DodecahedronGeometry, IcosahedronGeometry, SphereGeometry, Vector3 } from 'three';
import type { Random } from '@shared/random.ts';
import { around, bake, GARDEN_COLORS as C, piece, place, tilt } from './assets';

/**
 * Lo nuevo del bosque grande (docs/bosque.md): hongos gigantes, el árbol viejo y el tronco caído. Mismo estilo que el
 * resto del jardín: pocas caras, colores del atardecer, un poco de azar por variante.
 */

const Y = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);
// Sombreros de hongo: rosa viejo, lila y crema; las motitas, crema.
const CAPS = ['#b8707f', '#8f74a8', '#d9a07a'];
const SPOT = '#f3e2d6';
const STEM = '#e6d6c8';
const MOSS = '#55704f';
const BARK = '#4a3640';

// Hongo gigante (BQ-23): un tallo grueso y un sombrero ancho con motitas. De 1,6 a 2,6 m de alto.
export function mushroomGiant(random: Random, variant: number) {
  const height = 1.6 + variant * 0.5 + random() * 0.2;
  const cap = 1.1 + variant * 0.3;
  const pieces = [
    place(piece(new CylinderGeometry(0.22, 0.34, height, 8, 2), STEM, random, { jitter: 0.03 }), 0, height / 2, 0),
    // El sombrero: media esfera aplastada.
    place(piece(new SphereGeometry(cap, 10, 5, 0, Math.PI * 2, 0, Math.PI / 2), CAPS[variant % CAPS.length], random, { jitter: 0.04, vary: 0.05 }), 0, height - 0.05, 0, tilt(Y, around(random)), new Vector3(1, 0.55, 1)),
    // Por debajo, las laminillas (un disco claro).
    place(piece(new CylinderGeometry(cap * 0.96, cap * 0.5, 0.08, 10), STEM, random), 0, height - 0.08, 0),
  ];
  const spots = 6 + variant * 2;
  for (let i = 0; i < spots; i++) {
    const a = (i / spots) * Math.PI * 2 + random() * 0.5;
    const r = cap * (0.35 + random() * 0.45);
    const y = height - 0.05 + Math.sqrt(Math.max(0, cap * cap - r * r)) * 0.55;
    pieces.push(place(piece(new SphereGeometry(0.08 + random() * 0.06, 5, 3), SPOT, random), Math.cos(a) * r, y, Math.sin(a) * r, undefined, new Vector3(1, 0.4, 1)));
  }
  // Dos hongos chiquitos al pie.
  for (let i = 0; i < 2; i++) {
    const a = random() * Math.PI * 2;
    const d = 0.55 + random() * 0.3;
    const h = 0.25 + random() * 0.15;
    pieces.push(place(piece(new CylinderGeometry(0.04, 0.05, h, 5), STEM, random), Math.cos(a) * d, h / 2, Math.sin(a) * d));
    pieces.push(
      place(piece(new SphereGeometry(0.14, 6, 3, 0, Math.PI * 2, 0, Math.PI / 2), CAPS[(variant + i + 1) % CAPS.length], random), Math.cos(a) * d, h - 0.02, Math.sin(a) * d, undefined, new Vector3(1, 0.6, 1)),
    );
  }
  return bake(pieces);
}

// El árbol viejo (BQ-26): el más grande del bosque. Un tronco ancho con raíces y un hueco oscuro al frente, y una
// copa enorme de varias nubes.
export function treeOld(random: Random) {
  const pieces = [place(piece(new CylinderGeometry(0.95, 1.5, 4.2, 9, 3), BARK, random, { jitter: 0.12 }), 0, 2.1, 0)];
  // Raíces: cuñas que salen del pie.
  for (let i = 0; i < 6; i++) {
    const a = (i / 6) * Math.PI * 2 + random() * 0.3;
    pieces.push(place(piece(new CylinderGeometry(0.12, 0.38, 2, 5), BARK, random, { jitter: 0.06 }), Math.cos(a) * 1.5, 0.25, Math.sin(a) * 1.5, tilt(new Vector3(Math.sin(a), 0, -Math.cos(a)), 1.25)));
  }
  // El hueco: una esfera oscura medio hundida en el tronco, al frente (hacia +z).
  pieces.push(place(piece(new SphereGeometry(0.55, 7, 5), '#1c1420', random), 0, 1.3, 1.05, undefined, new Vector3(0.9, 1.25, 0.45)));
  // Musgo en el pie.
  pieces.push(place(piece(new CylinderGeometry(1.6, 1.75, 0.25, 10), MOSS, random, { jitter: 0.05 }), 0, 0.12, 0));
  // Ramas gruesas y la copa.
  for (let i = 0; i < 4; i++) {
    const a = (i / 4) * Math.PI * 2 + random() * 0.6;
    pieces.push(place(piece(new CylinderGeometry(0.2, 0.42, 3, 6), BARK, random), Math.cos(a) * 1.2, 5, Math.sin(a) * 1.2, tilt(new Vector3(Math.sin(a), 0, -Math.cos(a)), 0.7)));
  }
  const clouds = 7;
  for (let i = 0; i < clouds; i++) {
    const a = (i / clouds) * Math.PI * 2 + random() * 0.4;
    const r = i === 0 ? 0 : 2.6 + random() * 1.4;
    const color = i % 3 === 0 ? C.foliageLight : i % 3 === 1 ? C.foliage : C.foliageDark;
    pieces.push(place(piece(new IcosahedronGeometry(2.4 + random() * 0.8, 0), color, random, { jitter: 0.3, vary: 0.06 }), Math.cos(a) * r, 7 + random() * 1.2 - (i === 0 ? -0.8 : 0), Math.sin(a) * r, tilt(Y, around(random))));
  }
  return bake(pieces);
}

// El tronco caído (BQ-28): uno largo, acostado, con musgo y un tocón de rama. Mide unos 7 m (a lo largo del eje x).
export function fallenLog(random: Random) {
  const pieces = [
    place(piece(new CylinderGeometry(0.5, 0.62, 7, 9, 4), BARK, random, { jitter: 0.06 }), 0, 0.5, 0, tilt(new Vector3(0, 0, 1), Math.PI / 2)),
    // Las puntas, claras (madera cortada).
    place(piece(new CylinderGeometry(0.5, 0.5, 0.04, 9), '#a07e70', random), 3.5, 0.5, 0, tilt(new Vector3(0, 0, 1), Math.PI / 2)),
    place(piece(new CylinderGeometry(0.62, 0.62, 0.04, 9), '#a07e70', random), -3.5, 0.5, 0, tilt(new Vector3(0, 0, 1), Math.PI / 2)),
    place(piece(new CylinderGeometry(0.08, 0.14, 0.9, 5), BARK, random), 1.2, 1.15, 0.1, tilt(X, 0.3)),
  ];
  // Musgo por arriba, en manchas.
  for (let i = 0; i < 6; i++) {
    pieces.push(place(piece(new DodecahedronGeometry(0.32 + random() * 0.2, 0), MOSS, random, { jitter: 0.08 }), -3 + i * 1.15 + random() * 0.4, 0.95, (random() - 0.5) * 0.3, undefined, new Vector3(1, 0.4, 1)));
  }
  return bake(pieces);
}
