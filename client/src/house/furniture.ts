import { BoxGeometry, ConeGeometry, CylinderGeometry, SphereGeometry, TorusGeometry, Vector3, type BufferGeometry } from 'three';
import { createRandom, type Random } from '@shared/random.ts';
import { bake, piece, place, tilt } from '../garden/assets';

/**
 * Los muebles y adornos de la casita (SC-21): la primera tanda, de la lista coquette del spec. Cada uno con pocas
 * caras, en el estilo del jardín. `footprint`: el radio que ocupa en el piso (para correr los que se encimen, SC-42).
 */

const PINK = '#f2b8cc';
const ROSE = '#e58fb0';
const CREAM = '#fbf2ec';
const WOOD = '#c79f86';
const WHITE = '#ffffff';
const GOLD = '#e8c27a';
const LILAC = '#cdb4e2';
const LEAF = '#6f8f68';
const Y = new Vector3(0, 1, 0);
const X = new Vector3(1, 0, 0);

const box = (w: number, h: number, d: number, color: string, r: Random, x: number, y: number, z: number) => place(piece(new BoxGeometry(w, h, d), color, r), x, y, z);
const ball = (radius: number, color: string, r: Random, x: number, y: number, z: number, squash = new Vector3(1, 1, 1)) => place(piece(new SphereGeometry(radius, 8, 5), color, r), x, y, z, undefined, squash);
const post = (radius: number, height: number, color: string, r: Random, x: number, y: number, z: number) => place(piece(new CylinderGeometry(radius, radius * 1.1, height, 7), color, r), x, y + height / 2, z);
const legs = (w: number, d: number, h: number, color: string, r: Random) =>
  [
    [-1, -1],
    [1, -1],
    [-1, 1],
    [1, 1],
  ].map(([sx, sz]) => post(0.03, h, color, r, (sx * w) / 2, 0, (sz * d) / 2));

type Furniture = { id: string; label: string; footprint: number; build: (r: Random) => BufferGeometry };

export const FURNITURE: Furniture[] = [
  {
    id: 'sillon',
    label: 'Sillón capitoné',
    footprint: 0.6,
    build: (r) => {
      const p = [box(1.1, 0.4, 0.75, PINK, r, 0, 0.3, 0), box(1.1, 0.65, 0.2, PINK, r, 0, 0.75, -0.3), box(0.18, 0.5, 0.75, PINK, r, -0.55, 0.55, 0), box(0.18, 0.5, 0.75, PINK, r, 0.55, 0.55, 0)];
      for (let i = 0; i < 3; i++) p.push(ball(0.03, ROSE, r, -0.3 + i * 0.3, 0.8, -0.19));
      p.push(...legs(1, 0.6, 0.12, GOLD, r));
      return bake(p);
    },
  },
  {
    id: 'puf',
    label: 'Puf redondo',
    footprint: 0.35,
    build: (r) => bake([place(piece(new CylinderGeometry(0.32, 0.3, 0.38, 12), LILAC, r), 0, 0.19, 0), place(piece(new TorusGeometry(0.29, 0.04, 5, 14), CREAM, r), 0, 0.38, 0, tilt(X, Math.PI / 2))]),
  },
  {
    id: 'silla-mimbre',
    label: 'Silla de mimbre',
    footprint: 0.4,
    build: (r) =>
      bake([
        place(piece(new SphereGeometry(0.42, 10, 6, 0, Math.PI * 2, 0, Math.PI / 2), '#d9b98c', r), 0, 0.45, 0, tilt(X, -1.1)),
        place(piece(new CylinderGeometry(0.3, 0.3, 0.08, 10), PINK, r), 0, 0.42, 0.05),
        post(0.04, 0.42, '#b8956a', r, 0, 0, 0),
        place(piece(new CylinderGeometry(0.22, 0.25, 0.04, 10), '#b8956a', r), 0, 0.02, 0),
      ]),
  },
  {
    id: 'tocador',
    label: 'Tocador con espejo',
    footprint: 0.5,
    build: (r) => {
      const p = [box(1, 0.08, 0.45, CREAM, r, 0, 0.75, 0), box(0.3, 0.7, 0.42, CREAM, r, -0.33, 0.37, 0), box(0.3, 0.7, 0.42, CREAM, r, 0.33, 0.37, 0)];
      p.push(place(piece(new TorusGeometry(0.3, 0.035, 5, 16), GOLD, r), 0, 1.25, -0.18, undefined, new Vector3(0.85, 1.15, 1)));
      p.push(place(piece(new CylinderGeometry(0.28, 0.28, 0.02, 16), '#dfe8f2', r), 0, 1.25, -0.19, tilt(X, Math.PI / 2), new Vector3(0.85, 1, 1.15)));
      p.push(ball(0.05, ROSE, r, -0.3, 0.84, 0.05), ball(0.04, LILAC, r, -0.18, 0.83, 0.08), box(0.16, 0.08, 0.12, ROSE, r, 0.3, 0.83, 0.05));
      return bake(p);
    },
  },
  {
    id: 'mesita-noche',
    label: 'Mesita con lámpara de flecos',
    footprint: 0.3,
    build: (r) => {
      const p = [box(0.45, 0.5, 0.4, CREAM, r, 0, 0.25, 0), box(0.4, 0.03, 0.02, GOLD, r, 0, 0.32, 0.2)];
      p.push(post(0.02, 0.32, GOLD, r, 0, 0.5, 0));
      p.push(place(piece(new ConeGeometry(0.2, 0.22, 10, 1, true), PINK, r), 0, 0.92, 0));
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        p.push(post(0.008, 0.07, ROSE, r, Math.sin(a) * 0.19, 0.74, Math.cos(a) * 0.19));
      }
      return bake(p);
    },
  },
  {
    id: 'mesa-te',
    label: 'Mesita con juego de té',
    footprint: 0.45,
    build: (r) => {
      const p = [place(piece(new CylinderGeometry(0.42, 0.42, 0.05, 14), WHITE, r), 0, 0.68, 0), place(piece(new CylinderGeometry(0.46, 0.5, 0.18, 14, 1, true), CREAM, r), 0, 0.6, 0), post(0.05, 0.66, WOOD, r, 0, 0, 0)];
      p.push(ball(0.08, ROSE, r, 0, 0.78, 0, new Vector3(1, 0.8, 1)), place(piece(new ConeGeometry(0.03, 0.09, 5), ROSE, r), 0.1, 0.8, 0, tilt(new Vector3(0, 0, 1), -1)));
      for (const a of [0.6, 2.4, 4.2]) p.push(place(piece(new CylinderGeometry(0.035, 0.03, 0.05, 8), WHITE, r), Math.cos(a) * 0.25, 0.73, Math.sin(a) * 0.25));
      return bake(p);
    },
  },
  {
    id: 'comoda',
    label: 'Cómoda con flores',
    footprint: 0.55,
    build: (r) => {
      const p = [box(1.1, 0.8, 0.45, CREAM, r, 0, 0.42, 0)];
      for (let i = 0; i < 3; i++) {
        p.push(box(1, 0.02, 0.02, GOLD, r, 0, 0.18 + i * 0.25, 0.23));
        p.push(ball(0.025, GOLD, r, 0, 0.27 + i * 0.25, 0.235));
      }
      for (const x of [-0.35, 0.35]) p.push(ball(0.06, ROSE, r, x, 0.55, 0.23, new Vector3(1, 1, 0.3)), ball(0.05, LEAF, r, x + 0.07, 0.5, 0.23, new Vector3(1, 0.6, 0.3)));
      p.push(...legs(1, 0.4, 0.05, GOLD, r));
      return bake(p);
    },
  },
  {
    id: 'estante',
    label: 'Estante de libros',
    footprint: 0.45,
    build: (r) => {
      const p = [box(0.9, 1.5, 0.05, WOOD, r, 0, 0.75, -0.15), box(0.05, 1.5, 0.32, WOOD, r, -0.43, 0.75, 0), box(0.05, 1.5, 0.32, WOOD, r, 0.43, 0.75, 0)];
      const colors = [ROSE, LILAC, '#bcd8ef', PINK, '#bfe3d0', GOLD];
      for (let s = 0; s < 4; s++) {
        p.push(box(0.86, 0.04, 0.3, WOOD, r, 0, 0.05 + s * 0.42, 0));
        for (let b = 0; b < 6; b++) if ((b + s) % 4 !== 0) p.push(box(0.08, 0.26, 0.22, colors[(b + s) % colors.length], r, -0.32 + b * 0.12, 0.2 + s * 0.42, 0));
      }
      return bake(p);
    },
  },
  {
    id: 'alfombra-redonda',
    label: 'Alfombra de flores',
    footprint: 0.2,
    build: (r) => {
      const p = [place(piece(new CylinderGeometry(0.9, 0.9, 0.02, 20), PINK, r), 0, 0.01, 0), place(piece(new CylinderGeometry(0.75, 0.75, 0.022, 20), CREAM, r), 0, 0.012, 0)];
      for (let i = 0; i < 8; i++) {
        const a = (i / 8) * Math.PI * 2;
        p.push(place(piece(new CylinderGeometry(0.08, 0.08, 0.025, 8), ROSE, r), Math.cos(a) * 0.5, 0.014, Math.sin(a) * 0.5));
      }
      return bake(p);
    },
  },
  {
    id: 'alfombra-corazon',
    label: 'Alfombra corazón',
    footprint: 0.2,
    build: (r) =>
      bake([
        place(piece(new CylinderGeometry(0.42, 0.42, 0.02, 16), ROSE, r), -0.3, 0.01, -0.2),
        place(piece(new CylinderGeometry(0.42, 0.42, 0.02, 16), ROSE, r), 0.3, 0.01, -0.2),
        place(piece(new CylinderGeometry(0.6, 0.6, 0.02, 3), ROSE, r), 0, 0.01, 0.18, tilt(Y, Math.PI)),
      ]),
  },
  {
    id: 'florero',
    label: 'Florero de rosas',
    footprint: 0.25,
    build: (r) => {
      const p = [place(piece(new CylinderGeometry(0.14, 0.2, 0.55, 10), '#dfe8f2', r), 0, 0.28, 0)];
      for (let i = 0; i < 9; i++) {
        const a = (i / 9) * Math.PI * 2;
        p.push(post(0.01, 0.35, LEAF, r, Math.cos(a) * 0.05, 0.5, Math.sin(a) * 0.05));
        p.push(ball(0.07, i % 3 ? ROSE : PINK, r, Math.cos(a) * 0.14, 0.9 + (i % 2) * 0.06, Math.sin(a) * 0.14));
      }
      return bake(p);
    },
  },
  {
    id: 'osito',
    label: 'Osito con moño',
    footprint: 0.3,
    build: (r) => {
      const bear = '#c9a07e';
      return bake([
        ball(0.28, bear, r, 0, 0.3, 0),
        ball(0.2, bear, r, 0, 0.72, 0.02),
        ball(0.07, bear, r, -0.15, 0.88, 0),
        ball(0.07, bear, r, 0.15, 0.88, 0),
        ball(0.08, '#e7cdb4', r, 0, 0.68, 0.18),
        ball(0.1, bear, r, -0.2, 0.08, 0.15),
        ball(0.1, bear, r, 0.2, 0.08, 0.15),
        ball(0.06, ROSE, r, -0.07, 0.55, 0.17, new Vector3(1.3, 0.8, 0.5)),
        ball(0.06, ROSE, r, 0.07, 0.55, 0.17, new Vector3(1.3, 0.8, 0.5)),
      ]);
    },
  },
  {
    id: 'gramofono',
    label: 'Gramófono',
    footprint: 0.35,
    build: (r) =>
      bake([
        box(0.5, 0.25, 0.5, WOOD, r, 0, 0.6, 0),
        ...legs(0.4, 0.4, 0.48, WOOD, r),
        place(piece(new CylinderGeometry(0.2, 0.2, 0.02, 14), '#3a2e38', r), 0, 0.74, 0),
        place(piece(new ConeGeometry(0.28, 0.6, 12, 1, true), GOLD, r), 0.1, 1.05, -0.1, tilt(new Vector3(1, 0, 1).normalize(), 0.9)),
      ]),
  },
  {
    id: 'lampara-pie',
    label: 'Lámpara de pie con flecos',
    footprint: 0.25,
    build: (r) => {
      const p = [place(piece(new CylinderGeometry(0.18, 0.2, 0.04, 10), GOLD, r), 0, 0.02, 0), post(0.025, 1.45, GOLD, r, 0, 0, 0), place(piece(new ConeGeometry(0.3, 0.32, 12, 1, true), PINK, r), 0, 1.62, 0)];
      for (let i = 0; i < 14; i++) {
        const a = (i / 14) * Math.PI * 2;
        p.push(post(0.008, 0.09, ROSE, r, Math.sin(a) * 0.29, 1.37, Math.cos(a) * 0.29));
      }
      return bake(p);
    },
  },
  {
    id: 'planta',
    label: 'Maceta de peonías',
    footprint: 0.3,
    build: (r) => {
      const p = [place(piece(new CylinderGeometry(0.22, 0.17, 0.35, 10), ROSE, r), 0, 0.18, 0)];
      for (let i = 0; i < 7; i++) {
        const a = (i / 7) * Math.PI * 2 + r() * 0.4;
        p.push(ball(0.12, LEAF, r, Math.cos(a) * 0.16, 0.45, Math.sin(a) * 0.16, new Vector3(1, 0.6, 1)));
        if (i % 2 === 0) p.push(ball(0.09, i % 4 ? PINK : '#fbe3ec', r, Math.cos(a) * 0.12, 0.6, Math.sin(a) * 0.12));
      }
      return bake(p);
    },
  },
  // Lo que se arma en la mesita de manualidades (SC-85).
  {
    id: 'cuadro-petalos',
    label: 'Cuadrito de pétalos',
    footprint: 0.3,
    build: (r) => {
      const p = [post(0.02, 1.2, WOOD, r, -0.2, 0, 0.1), post(0.02, 1.2, WOOD, r, 0.2, 0, 0.1), post(0.02, 1.2, WOOD, r, 0, 0, -0.25)];
      p.push(box(0.56, 0.5, 0.04, GOLD, r, 0, 1.05, 0.08), box(0.48, 0.42, 0.045, CREAM, r, 0, 1.05, 0.09));
      for (let i = 0; i < 9; i++) p.push(ball(0.04, i % 2 ? ROSE : PINK, r, -0.15 + (i % 3) * 0.15, 0.92 + Math.floor(i / 3) * 0.13, 0.12, new Vector3(1, 1, 0.3)));
      return bake(p);
    },
  },
  {
    id: 'corona-flores',
    label: 'Corona de flores',
    footprint: 0.3,
    build: (r) => {
      const p = [post(0.025, 1.1, WOOD, r, 0, 0, 0), place(piece(new TorusGeometry(0.28, 0.06, 6, 16), LEAF, r), 0, 1.25, 0.03)];
      for (let i = 0; i < 10; i++) {
        const a = (i / 10) * Math.PI * 2;
        p.push(ball(0.06, i % 3 === 0 ? '#f6d36b' : i % 2 ? ROSE : PINK, r, Math.cos(a) * 0.28, 1.25 + Math.sin(a) * 0.28, 0.08));
      }
      p.push(ball(0.06, ROSE, r, -0.06, 0.95, 0.08, new Vector3(1.3, 0.8, 0.5)), ball(0.06, ROSE, r, 0.06, 0.95, 0.08, new Vector3(1.3, 0.8, 0.5)));
      return bake(p);
    },
  },
  {
    id: 'movil-plumas',
    label: 'Móvil de plumas',
    footprint: 0.3,
    build: (r) => {
      const p = [post(0.025, 1.7, WOOD, r, 0, 0, 0), box(0.6, 0.03, 0.03, WOOD, r, 0.25, 1.68, 0)];
      for (let i = 0; i < 5; i++) {
        const x = 0.05 + i * 0.11;
        const y = 1.35 - (i % 2) * 0.15;
        p.push(post(0.004, 1.68 - y, WHITE, r, x, y, 0));
        p.push(place(piece(new ConeGeometry(0.04, 0.22, 4), i % 2 ? '#bcd8ef' : WHITE, r), x, y - 0.1, 0, tilt(new Vector3(0, 0, 1), Math.PI)));
      }
      return bake(p);
    },
  },
  {
    id: 'frasco-piedritas',
    label: 'Frasco de piedritas',
    footprint: 0.2,
    build: (r) => {
      const p = [place(piece(new CylinderGeometry(0.16, 0.16, 0.36, 12, 1, true), '#dfe8f2', r), 0, 0.2, 0), place(piece(new CylinderGeometry(0.13, 0.13, 0.05, 12), WOOD, r), 0, 0.4, 0)];
      const stones = ['#bfe3d0', '#e8b7c3', '#d3b8e0', '#bcd8ef', '#f6c3a4'];
      for (let i = 0; i < 14; i++) p.push(ball(0.045, stones[i % stones.length], r, Math.cos(i * 2.4) * 0.09, 0.05 + (i % 5) * 0.05, Math.sin(i * 2.4) * 0.09, new Vector3(1, 0.7, 1)));
      return bake(p);
    },
  },
  {
    id: 'guirnalda-flores',
    label: 'Guirnalda de flores',
    footprint: 0.5,
    build: (r) => {
      const p = [post(0.03, 1.6, WOOD, r, -0.7, 0, 0), post(0.03, 1.6, WOOD, r, 0.7, 0, 0)];
      for (let i = 0; i <= 12; i++) {
        const t = i / 12;
        const x = -0.7 + t * 1.4;
        const y = 1.55 - Math.sin(Math.PI * t) * 0.3;
        p.push(ball(0.06, i % 3 === 0 ? '#f6d36b' : i % 2 ? ROSE : LILAC, r, x, y, 0));
        if (i % 2 === 0) p.push(ball(0.045, LEAF, r, x + 0.05, y - 0.04, 0.02, new Vector3(1, 0.6, 1)));
      }
      return bake(p);
    },
  },
];

/** El regalito del bosque (SC-65): una cajita rosa con cinta y moño. */
export function giftGeometry() {
  const r = createRandom('regalito');
  return bake([
    box(0.32, 0.26, 0.32, ROSE, r, 0, 0.13, 0),
    box(0.35, 0.06, 0.35, PINK, r, 0, 0.27, 0),
    box(0.06, 0.3, 0.34, CREAM, r, 0, 0.15, 0),
    box(0.34, 0.3, 0.06, CREAM, r, 0, 0.15, 0),
    ball(0.07, CREAM, r, -0.06, 0.33, 0, new Vector3(1.4, 0.8, 0.6)),
    ball(0.07, CREAM, r, 0.06, 0.33, 0, new Vector3(1.4, 0.8, 0.6)),
  ]);
}

const geometries = new Map<string, BufferGeometry>();
export function furnitureGeometry(id: string) {
  let geometry = geometries.get(id);
  if (!geometry) {
    const entry = FURNITURE.find((f) => f.id === id);
    if (!entry) return null;
    geometry = entry.build(createRandom(`mueble:${id}`));
    geometries.set(id, geometry);
  }
  return geometry;
}

export const furnitureEntry = (id: string) => FURNITURE.find((f) => f.id === id) ?? null;
