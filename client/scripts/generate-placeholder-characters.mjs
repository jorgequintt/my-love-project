import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdir, writeFile } from 'node:fs/promises';

// GLTFExporter relies on the browser FileReader to assemble .glb files.
globalThis.FileReader ??= class {
  result = null;
  onloadend = null;
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

// MODELS_OUT cambia la carpeta de salida (p. ej. para comparar con los modelos de siempre sin pisarlos).
const OUT_DIR = process.env.MODELS_OUT ? new URL(`file://${process.env.MODELS_OUT.replace(/\/?$/, '/')}`) : new URL('../public/models/', import.meta.url);

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const P = (x, y, z = 0) => new THREE.Vector3(x, y, z);

// glTF convention: Y up, meters, character faces +Z, so its left side is +X.
// Every bone has an identity rest rotation (T-pose), which makes keyframes plain rotations from rest.
const HIERARCHY = [
  ['Hips', null],
  ['Spine', 'Hips'],
  ['Chest', 'Spine'],
  ['Neck', 'Chest'],
  ['Head', 'Neck'],
  ['LeftShoulder', 'Chest'],
  ['LeftUpperArm', 'LeftShoulder'],
  ['LeftLowerArm', 'LeftUpperArm'],
  ['LeftHand', 'LeftLowerArm'],
  ['RightShoulder', 'Chest'],
  ['RightUpperArm', 'RightShoulder'],
  ['RightLowerArm', 'RightUpperArm'],
  ['RightHand', 'RightLowerArm'],
  ['LeftUpperLeg', 'Hips'],
  ['LeftLowerLeg', 'LeftUpperLeg'],
  ['LeftFoot', 'LeftLowerLeg'],
  ['RightUpperLeg', 'Hips'],
  ['RightLowerLeg', 'RightUpperLeg'],
  ['RightFoot', 'RightLowerLeg'],
  // Los dedos (los cuatro juntos, desde los nudillos): para cerrarlos al tomarse de las manos.
  // Van al final para no cambiar el número de los demás huesos.
  ['LeftFingers', 'LeftHand'],
  ['RightFingers', 'RightHand'],
  // La parte de atrás del pelo largo de ella, colgada de la nuca: para acomodarla cuando echa la cabeza atrás (el beso).
  ['Hair', 'Head'],
];

const SIDES = [
  ['Left', 1],
  ['Right', -1],
];

const CHARACTERS = [
  {
    file: 'placeholder-el.glb',
    name: 'El',
    build: 'el',
    height: 1.78,
    dancerRole: 'lead',
    // Dónde empieza la mano (en alturas de cuerpo desde el centro) y su tamaño.
    wrist: 0.445,
    handSize: 1,
    shoulderHalf: 0.115,
    hipHalf: 0.052,
    // Paleta «Crepúsculo»: piel pálida; él en violeta ciruela, como las siluetas de la ilustración; ella de vino.
    colors: {
      skin: 0xf0d6c8,
      top: 0x4f3d68,
      accent: 0x654f80,
      legs: 0x2a2036,
      feet: 0x1b1524,
      hair: 0x1f1829,
      eyes: 0x1a1424,
    },
  },
  {
    file: 'placeholder-ella.glb',
    name: 'Ella',
    build: 'ella',
    height: 1.63,
    dancerRole: 'follow',
    wrist: 0.425,
    handSize: 0.78,
    // Las articulaciones de los hombros quedan donde estaban: el alcance de la mano no cambia.
    // Los hombros se ven más angostos porque el torso y las mangas lo son.
    shoulderHalf: 0.1,
    hipHalf: 0.055,
    colors: {
      skin: 0xf0d9c4,
      top: 0xb5596a,
      legs: 0x45345c,
      feet: 0x2e2340,
      hair: 0x0d0a12,
      eyes: 0x1a1424,
    },
  },
];

function jointPositions(c) {
  const H = c.height;
  const sw = c.shoulderHalf * H;
  const hw = c.hipHalf * H;
  const armY = 0.805 * H;
  const upper = 0.175 * H;
  const lower = 0.155 * H;
  const joints = {
    Hips: P(0, 0.52 * H),
    Spine: P(0, 0.585 * H),
    Chest: P(0, 0.68 * H),
    Neck: P(0, 0.835 * H),
    Head: P(0, 0.87 * H),
    // En la nuca, de donde cae la parte de atrás de la melena.
    Hair: P(0, 0.8653 * H, -0.05 * H),
  };
  for (const [side, s] of SIDES) {
    joints[`${side}Shoulder`] = P(s * 0.035 * H, armY);
    joints[`${side}UpperArm`] = P(s * sw, armY);
    joints[`${side}LowerArm`] = P(s * (sw + upper), armY);
    joints[`${side}Hand`] = P(s * (sw + upper + lower), armY);
    joints[`${side}Fingers`] = P(s * (c.wrist + KNUCKLES * c.handSize) * H, armY);
    joints[`${side}UpperLeg`] = P(s * hw, 0.5 * H);
    joints[`${side}LowerLeg`] = P(s * hw, 0.27 * H);
    joints[`${side}Foot`] = P(s * hw, 0.045 * H);
  }
  return joints;
}

// Cada pieza es un «loft»: secciones transversales unidas en fila, rígidamente pegadas a un hueso.
// Con varias secciones la silueta tiene cintura, pecho, pantorrilla o mandíbula; con los biseles, las aristas
// quedan facetadas y definidas, a la manera de los personajes de Vagrant Story, en vez de cajas.
const BOX = [
  [-1, -1],
  [1, -1],
  [1, 1],
  [-1, 1],
];
const bevel = (k) => [
  [-1 + k, -1],
  [1 - k, -1],
  [1, -1 + k],
  [1, 1 - k],
  [1 - k, 1],
  [-1 + k, 1],
  [-1, 1 - k],
  [-1, -1 + k],
];
const LIMB = bevel(0.3);
const FACE = bevel(0.4);
const CLOTH = bevel(0.45);
// Casi redonda (una superelipse de 12 lados): para el pelo nuevo, sin las aristas de caja.
const ROUND = Array.from({ length: 12 }, (_, i) => {
  const a = (i / 12) * Math.PI * 2;
  const soft = (v) => Math.sign(v) * Math.abs(v) ** 0.8;
  return [soft(Math.cos(a)), soft(Math.sin(a))];
});
// Las capas del rapado, en coordenadas de la sección de la cabeza (la misma forma biselada de la cara, FACE):
// la de atrás abraza la nuca y las esquinas; las de los costados van por encima y detrás de las orejas. Por dentro
// quedan escondidas en la cabeza; por fuera, a unos milímetros de ella.
const FADE_BACK = [
  [-1, -0.6],
  [-0.6, -1],
  [0.6, -1],
  [1, -0.6],
  [0.9, -0.3],
  [-0.9, -0.3],
];
const FADE_SIDE = (s) =>
  [
    [1, -0.62],
    [1, 0.3],
    [0.86, 0.3],
    [0.86, -0.62],
  ].map(([u, v]) => [s * u, v]);

// La parte de arriba del pelo de él: el contorno de la cabeza con el frente metido hacia adentro.
const CROWN = [
  [-1, -0.6],
  [-0.6, -1],
  [0.6, -1],
  [1, -0.6],
  [1, 0.5],
  [0.62, 0.86],
  [-0.62, 0.86],
  [-1, 0.5],
];

// La cabeza a una altura dada (interpolando sus secciones): centro en z, ancho y fondo.
function headAt(sections, y) {
  for (let i = 1; i < sections.length; i++) {
    const [, y0, z0, w0, d0] = sections[i - 1];
    const [, y1, z1, w1, d1] = sections[i];
    if (y <= y1 || i === sections.length - 1) {
      const t = Math.max(0, Math.min(1, (y - y0) / (y1 - y0)));
      return { z: z0 + (z1 - z0) * t, w: w0 + (w1 - w0) * t, d: d0 + (d1 - d0) * t };
    }
  }
}
const mixColor = (a, b, t) => new THREE.Color(a).lerp(new THREE.Color(b), t).getHex();

// Secciones en unidades de altura: [x, y, z, ancho, fondo].
// vertical: a lo largo de Y (ancho en X, fondo en Z). arm: a lo largo de X en pose T (ancho en Z, alto en Y).
// forward: a lo largo de Z, para los pies (ancho en X, alto en Y). `s` refleja la pieza hacia el lado derecho.
function makePart(H, axes, bone, color, shape, sections, s = 1) {
  return {
    bone,
    color,
    shape,
    wAxis: axes[0],
    dAxis: axes[1],
    sections: sections.map(([x, y, z, w, d]) => ({ c: P(s * x * H, y * H, z * H), w: w * H, d: d * H })),
  };
}

const EL_HEAD = [
  [0, 0.8665, 0.0286, 0.0333, 0.0367],
  [0, 0.8881, 0.0122, 0.0749, 0.0816],
  [0, 0.9257, 0.0041, 0.0863, 0.1],
  [0, 0.968, 0, 0.0915, 0.1061],
  [0, 0.9962, -0.0031, 0.0832, 0.0969],
  [0, 1.0075, -0.0041, 0.0572, 0.0714],
];

/**
 * El pelo nuevo de él: arriba con volumen (un copete que se levanta y se va un poco hacia su derecha, y mechones
 * sueltos para que no sea un bloque) y a los costados y atrás un rapado «fade»: capas finas pegadas a la cabeza que
 * se aclaran hacia abajo, del color del pelo a casi el de la piel, dejando las orejas a la vista.
 */
// Desde dónde empieza el rapado de atrás (la nuca), en alturas de cuerpo.
const FADE_LOW = 0.9;
function elHair(H, k, vertical) {
  const T = (mm) => mm / 1000 / H;
  // El rapado: una capa pegada a la cabeza entre esas alturas, cada vez más gruesa hacia arriba (`mm` en cada una),
  // y del color casi de la piel abajo al del pelo arriba, en degradé (el color va por altura, vértice por vértice).
  const shell = (shape, heights, mm) =>
    vertical(
      'Head',
      k.hair,
      shape,
      heights.map((y, i) => {
        const h = headAt(EL_HEAD, y);
        return [0, y, h.z, h.w + 2 * T(mm[i]), h.d + 2 * T(mm[i])];
      }),
    );
  const fade = { from: (FADE_LOW + 0.004) * H, to: 0.968 * H, low: mixColor(k.hair, k.skin, 0.6), high: k.hair };
  const dark = k.hair;
  const parts = [
    // La parte de arriba: sigue la forma de la cabeza (sus mismas esquinas, así la piel no asoma entre las aristas)
    // con el frente metido hacia adentro, que hace la línea del nacimiento del pelo en la frente y las sienes.
    vertical(
      'Head',
      dark,
      CROWN,
      [
        // Abajo, apenas más fino que el rapado en esa altura: sale de él sin escalón.
        [0.962, 2.2],
        [0.985, 4.5],
        [1.0, 9],
      ].map(([y, mm]) => {
        const h = headAt(EL_HEAD, y);
        return [0, y, h.z, h.w + 2 * T(mm), h.d + 2 * T(mm)];
      }).concat([
        [0, 1.02, -0.008, 0.072, 0.086],
        [0, 1.034, -0.012, 0.044, 0.054],
      ]),
    ),
    // El copete: se levanta sobre la frente y se va un poco hacia su derecha.
    vertical('Head', dark, ROUND, [
      [-0.002, 0.98, 0.034, 0.07, 0.03],
      [-0.006, 1.004, 0.043, 0.076, 0.036],
      [-0.012, 1.03, 0.032, 0.062, 0.038],
      [-0.018, 1.044, 0.014, 0.034, 0.03],
    ]),
    // Mechones sueltos arriba.
    vertical('Head', dark, LIMB, [[-0.026, 1.012, -0.012, 0.03, 0.042], [-0.032, 1.036, -0.018, 0.016, 0.022]]),
    vertical('Head', dark, LIMB, [[0.022, 1.016, -0.026, 0.03, 0.04], [0.026, 1.037, -0.032, 0.016, 0.02]]),
    vertical('Head', dark, LIMB, [[-0.004, 1.018, -0.038, 0.034, 0.034], [-0.006, 1.034, -0.046, 0.018, 0.018]]),
    // El rapado de atrás, desde la nuca.
    { ...shell(FADE_BACK, [FADE_LOW, 0.925, 0.948, 0.976], [0.9, 1.5, 2.3, 3.2]), gradient: fade },
  ];
  for (const s of [1, -1]) {
    parts.push(
      // Los costados, por encima y detrás de las orejas.
      { ...shell(FADE_SIDE(s), [0.92, 0.94, 0.958, 0.976], [0.9, 1.5, 2.3, 3.2]), gradient: { ...fade, from: 0.924 * H } },
      // La patilla, corta y rapada.
      { ...vertical('Head', k.hair, BOX, [[s * 0.0458, 0.93, 0.016, 0.006, 0.016], [s * 0.0462, 0.955, 0.014, 0.006, 0.02]]), gradient: { ...fade, from: 0.932 * H } },
    );
  }
  return parts;
}

function elParts(c) {
  const H = c.height;
  const k = c.colors;
  const vertical = (...args) => makePart(H, [X, Z], ...args);
  const arm = (...args) => makePart(H, [Z, Y], ...args);
  const forward = (...args) => makePart(H, [X, Y], ...args);

  const parts = [
    // Pantalón y chaqueta: cintura recta, pecho ancho y hombros cuadrados.
    vertical('Hips', k.legs, LIMB, [[0, 0.46, 0, 0.13, 0.09], [0, 0.52, 0, 0.148, 0.1], [0, 0.59, 0, 0.14, 0.095]]),
    vertical('Hips', k.top, CLOTH, [[0, 0.485, 0.002, 0.182, 0.122], [0, 0.56, 0.002, 0.17, 0.115], [0, 0.6, 0, 0.155, 0.105]]),
    vertical('Spine', k.top, LIMB, [[0, 0.595, 0, 0.15, 0.1], [0, 0.68, 0.003, 0.162, 0.106]]),
    vertical('Chest', k.top, LIMB, [[0, 0.675, 0.003, 0.165, 0.108], [0, 0.745, 0.008, 0.205, 0.125], [0, 0.8, 0.004, 0.245, 0.115], [0, 0.832, -0.004, 0.2, 0.09]]),
    // Solapas en V y cuello de la chaqueta.
    vertical('Chest', k.accent, BOX, [[0, 0.735, 0.066, 0.012, 0.005], [0, 0.812, 0.062, 0.085, 0.005]]),
    vertical('Chest', k.accent, LIMB, [[0, 0.815, -0.004, 0.104, 0.092], [0, 0.852, -0.006, 0.088, 0.08]]),
    vertical('Neck', k.skin, LIMB, [[0, 0.83, 0, 0.055, 0.058], [0, 0.88, 0.002, 0.05, 0.055]]),
    // Cabeza de mandíbula marcada, mentón firme y nariz recta.
    vertical('Head', k.skin, FACE, EL_HEAD),
    vertical('Head', k.skin, BOX, [[0, 0.9229, 0.0571, 0.0135, 0.0133], [0, 0.9539, 0.0541, 0.0104, 0.0041]]),
    ...(c.newHair
      ? elHair(H, k, vertical)
      : [
          vertical('Head', k.hair, LIMB, [[0, 0.9492, -0.0082, 0.1019, 0.1142], [0, 0.9915, -0.0061, 0.1019, 0.1142], [0, 1.0244, -0.0122, 0.077, 0.0918]]),
          vertical('Head', k.hair, LIMB, [[0, 0.9793, 0.0347, 0.0957, 0.049], [0, 1.0169, 0.0245, 0.0832, 0.051]]),
          vertical('Head', k.hair, LIMB, [[0, 0.9022, -0.0449, 0.0874, 0.0306], [0, 0.9868, -0.051, 0.1019, 0.0408]]),
        ]),
  ];

  for (const [, s] of SIDES) {
    parts.push(
      vertical('Head', k.eyes, BOX, [[0.0208, 0.9436, 0.053, 0.0198, 0.0061], [0.0208, 0.9502, 0.053, 0.0198, 0.0061]], s),
      vertical('Head', k.skin, BOX, [[0.0478, 0.9229, -0.0061, 0.0104, 0.0245], [0.0478, 0.9539, -0.0061, 0.0104, 0.0306]], s),
      ...(c.newHair ? [] : [vertical('Head', k.hair, BOX, [[0.0458, 0.9257, 0.0143, 0.0125, 0.0286], [0.0478, 0.9699, 0.0102, 0.0125, 0.0408]], s)]),
      // Brazos: hombrera, bíceps, antebrazo con puño y mano con pulgar.
      arm(`${s === 1 ? 'Left' : 'Right'}UpperArm`, k.top, LIMB, [[0.1, 0.806, 0, 0.078, 0.082], [0.135, 0.81, 0, 0.082, 0.086], [0.175, 0.805, 0, 0.066, 0.07]], s),
      arm(`${s === 1 ? 'Left' : 'Right'}UpperArm`, k.top, LIMB, [[0.115, 0.805, 0, 0.066, 0.068], [0.2, 0.805, 0, 0.058, 0.058], [0.292, 0.805, 0, 0.047, 0.047]], s),
      arm(`${s === 1 ? 'Left' : 'Right'}LowerArm`, k.top, LIMB, [[0.285, 0.805, 0, 0.05, 0.05], [0.33, 0.805, 0, 0.053, 0.053], [0.43, 0.805, 0, 0.037, 0.037]], s),
      arm(`${s === 1 ? 'Left' : 'Right'}LowerArm`, k.accent, LIMB, [[0.408, 0.805, 0, 0.043, 0.043], [0.446, 0.805, 0, 0.043, 0.043]], s),
      ...handParts(arm, `${s === 1 ? 'Left' : 'Right'}Hand`, k.skin, s, c.wrist, c.handSize),
      // Piernas: muslo, pantorrilla y zapato.
      vertical(`${s === 1 ? 'Left' : 'Right'}UpperLeg`, k.legs, LIMB, [[0.052, 0.5, 0, 0.088, 0.095], [0.054, 0.42, 0.004, 0.078, 0.085], [0.052, 0.27, 0, 0.056, 0.062]], s),
      vertical(`${s === 1 ? 'Left' : 'Right'}LowerLeg`, k.legs, LIMB, [[0.052, 0.276, 0.002, 0.056, 0.06], [0.052, 0.2, -0.006, 0.058, 0.066], [0.052, 0.07, 0, 0.04, 0.045]], s),
      forward(`${s === 1 ? 'Left' : 'Right'}Foot`, k.feet, LIMB, [[0.052, 0.03, -0.035, 0.05, 0.056], [0.052, 0.025, 0.05, 0.056, 0.046], [0.052, 0.016, 0.115, 0.046, 0.026]], s),
    );
  }
  return parts;
}

/**
 * El pelo nuevo de ella, menos de bloques: un casquete redondo, el flequillo en tres mechones con el borde curvo, y
 * la melena en cuatro mechones de largos distintos que terminan en punta. Como antes, de la coronilla a la nuca va
 * con la cabeza y de la nuca para abajo cuelga del hueso «Hair» (el que mueven el baile y el beso), empezando en el
 * mismo lugar: los ajustes del pelo siguen sirviendo igual.
 */
function ellaHair(k, vertical) {
  const NAPE = 0.8653;
  const parts = [
    // El casquete, redondo, con el frente escondido detrás de la frente.
    vertical('Head', k.hair, ROUND, [
      [0, 0.936, -0.009, 0.098, 0.108],
      [0, 0.962, -0.006, 0.1, 0.112],
      [0, 0.988, -0.008, 0.093, 0.104],
      [0, 1.006, -0.011, 0.072, 0.084],
      [0, 1.015, -0.012, 0.04, 0.05],
    ]),
    // La melena de arriba, de la coronilla a la nuca, redondeada.
    vertical('Head', k.hair, ROUND, [
      [0, 0.99, -0.034, 0.094, 0.06],
      [0, 0.93, -0.048, 0.108, 0.058],
      [0, NAPE, -0.051, 0.114, 0.05],
    ]),
  ];
  // El flequillo: cuatro mechones planos que se pisan, peinados un poco hacia su izquierda, con la punta más angosta.
  for (const [x, bottom] of [
    [-0.03, 0.956],
    [-0.011, 0.951],
    [0.01, 0.952],
    [0.029, 0.957],
  ]) {
    // Arriba, los de afuera se juntan hacia el centro: el casquete es redondo y por ahí es más angosto.
    parts.push(vertical('Head', k.hair, ROUND, [[x * 0.75, 0.998, 0.03, 0.032, 0.05], [x + 0.003, 0.972, 0.041, 0.031, 0.022], [x + 0.008, bottom, 0.046, 0.016, 0.012]]));
  }
  // La melena de abajo: cuatro mechones lado a lado, cada uno de su largo, terminando en punta. Colgados del hueso.
  for (const [x, end, drift] of [
    [-0.042, 0.672, -0.006],
    [-0.014, 0.648, -0.002],
    [0.014, 0.658, 0.002],
    [0.042, 0.68, 0.006],
  ]) {
    parts.push(
      vertical('Hair', k.hair, ROUND, [
        [x, NAPE, -0.051, 0.034, 0.05],
        [x + drift * 0.5, 0.79, -0.055, 0.036, 0.042],
        [x + drift, 0.72, -0.058, 0.03, 0.032],
        [x + drift * 0.8, end, -0.06, 0.008, 0.01],
      ]),
    );
  }
  return parts;
}

function ellaParts(c) {
  const H = c.height;
  const k = c.colors;
  const vertical = (...args) => makePart(H, [X, Z], ...args);
  const arm = (...args) => makePart(H, [Z, Y], ...args);
  const forward = (...args) => makePart(H, [X, Y], ...args);

  const parts = [
    vertical('Hips', k.legs, LIMB, [[0, 0.47, 0.0028, 0.12, 0.0841], [0, 0.54, 0, 0.1268, 0.0841]]),
    // Vestido: cintura estrecha, busto, cadera marcada y falda en campana hasta arriba de la rodilla.
    vertical('Hips', k.top, CLOTH, [[0, 0.605, 0, 0.112, 0.08], [0, 0.545, 0.002, 0.169, 0.116], [0, 0.45, 0.004, 0.205, 0.149], [0, 0.35, 0.006, 0.2306, 0.1757]]),
    vertical('Spine', k.top, LIMB, [[0, 0.595, 0, 0.106, 0.077], [0, 0.68, 0.002, 0.12, 0.084]]),
    vertical('Chest', k.top, LIMB, [[0, 0.675, 0.002, 0.122, 0.086], [0, 0.712, 0.013, 0.14, 0.108], [0, 0.748, 0.0133, 0.15, 0.1146], [0, 0.775, 0.006, 0.162, 0.1], [0, 0.795, 0, 0.17, 0.082]]),
    // Escote y hombros descubiertos, que bajan en pendiente hacia el cuello.
    vertical('Chest', k.skin, LIMB, [[0, 0.79, -0.002, 0.168, 0.076], [0, 0.812, -0.004, 0.13, 0.066], [0, 0.84, -0.004, 0.062, 0.05]]),
    // Cuello más largo y fino.
    vertical('Neck', k.skin, LIMB, [[0, 0.828, 0, 0.042, 0.045], [0, 0.886, 0.003, 0.038, 0.042]]),
    // Cabeza más pequeña, rostro en V con mentón fino. Las alturas ya vienen comprimidas 0,9205
    // desde el mentón, que es como Jorge la dejó al retocarla en Blender.
    vertical('Head', k.skin, FACE, [
      [0, 0.8723, 0.0306, 0.0187, 0.0245],
      [0, 0.8913, 0.0143, 0.0603, 0.0714],
      [0, 0.9259, 0.0041, 0.078, 0.0918],
      [0, 0.9605, 0, 0.0832, 0.0979],
      [0, 0.9848, -0.0031, 0.0759, 0.0898],
      [0, 0.9951, -0.0041, 0.052, 0.0653],
    ]),
    vertical('Head', k.skin, BOX, [[0, 0.9121, 0.053, 0.0104, 0.0102], [0, 0.9311, 0.051, 0.0083, 0.0031]]),
    // Pelo largo: casquete con flequillo, melena que cae por la espalda y mechones enmarcando la cara.
    ...(c.newHair
      ? ellaHair(k, vertical)
      : [
          vertical('Head', k.hair, LIMB, [[0, 0.9389, -0.0061, 0.0978, 0.1102], [0, 0.9821, -0.0051, 0.0988, 0.1102], [0, 1.009, -0.0102, 0.0728, 0.0867]]),
          vertical('Head', k.hair, LIMB, [[0, 0.9502, 0.0367, 0.0894, 0.0408], [0, 0.9934, 0.0286, 0.079, 0.051]]),
          // La melena: de la coronilla a la nuca va con la cabeza; de la nuca para abajo cuelga de su propio hueso.
          vertical('Head', k.hair, CLOTH, [[0, 0.9864, -0.0408, 0.0998, 0.051], [0, 0.8653, -0.05, 0.1165, 0.051]]),
          vertical('Hair', k.hair, CLOTH, [[0, 0.8653, -0.05, 0.1165, 0.051], [0, 0.651, -0.0581, 0.1269, 0.0347]]),
        ]),
  ];

  for (const [, s] of SIDES) {
    parts.push(
      vertical('Head', k.eyes, BOX, [[0.0187, 0.9276, 0.051, 0.0187, 0.0061], [0.0187, 0.9354, 0.051, 0.0208, 0.0061]], s),
      // Los mechones que enmarcan la cara (con el pelo nuevo, redondeados y afinándose hacia la punta).
      c.newHair
        ? vertical('Head', k.hair, ROUND, [[0.0452, 0.968, 0.008, 0.026, 0.05], [0.0495, 0.925, 0.008, 0.03, 0.042], [0.0508, 0.88, 0.008, 0.028, 0.034], [0.047, 0.847, 0.014, 0.012, 0.016]], s)
        : vertical('Head', k.hair, LIMB, [[0.0447, 0.9648, 0.0082, 0.0208, 0.051], [0.0489, 0.8999, 0.0061, 0.025, 0.0459], [0.0499, 0.8523, 0.0041, 0.0208, 0.0347]], s),
      // Brazos finos con manga corta.
      arm(`${s === 1 ? 'Left' : 'Right'}UpperArm`, k.top, LIMB, [[0.098, 0.803, 0, 0.054, 0.056], [0.145, 0.803, 0, 0.05, 0.051]], s),
      arm(`${s === 1 ? 'Left' : 'Right'}UpperArm`, k.skin, LIMB, [[0.1, 0.805, 0, 0.051, 0.055], [0.19, 0.805, 0, 0.044, 0.044], [0.278, 0.805, 0, 0.036, 0.036]], s),
      arm(`${s === 1 ? 'Left' : 'Right'}LowerArm`, k.skin, LIMB, [[0.272, 0.805, 0, 0.037, 0.037], [0.32, 0.805, 0, 0.039, 0.039], [0.428, 0.805, 0, 0.026, 0.026]], s),
      ...handParts(arm, `${s === 1 ? 'Left' : 'Right'}Hand`, k.skin, s, c.wrist, c.handSize),
      // Piernas largas y finas, tobillos delgados, zapato de punta con tacón.
      vertical(`${s === 1 ? 'Left' : 'Right'}UpperLeg`, k.legs, LIMB, [[0.055, 0.5, 0, 0.0228, 0.0608], [0.056, 0.42, 0.004, 0.068, 0.075], [0.054, 0.272, 0, 0.045, 0.05]], s),
      vertical(`${s === 1 ? 'Left' : 'Right'}LowerLeg`, k.legs, LIMB, [[0.054, 0.28, 0.002, 0.045, 0.05], [0.054, 0.2, -0.006, 0.046, 0.054], [0.054, 0.075, 0, 0.027, 0.031]], s),
      forward(`${s === 1 ? 'Left' : 'Right'}Foot`, k.feet, LIMB, [[0.054, 0.046, -0.03, 0.034, 0.04], [0.054, 0.028, 0.05, 0.04, 0.03], [0.054, 0.012, 0.106, 0.022, 0.014]], s),
      vertical(`${s === 1 ? 'Left' : 'Right'}Foot`, k.feet, BOX, [[0.054, 0.0, -0.028, 0.016, 0.018], [0.054, 0.032, -0.03, 0.022, 0.026]], s),
    );
  }
  return parts;
}

// De la muñeca a los nudillos, en alturas de cuerpo (para una mano de tamaño 1).
const KNUCKLES = 0.05;
// Los cuatro dedos, del índice (del lado del pulgar) al meñique: [largo, cuánto se corren hacia el pulgar].
const FINGERS = [
  [0.038, 1.5],
  [0.042, 0.5],
  [0.039, -0.5],
  [0.031, -1.5],
];

// Palma, cuatro dedos y pulgar hacia adelante (en pose T la palma mira hacia abajo). `size` escala la mano.
// Los dedos van separados y en su propio hueso: al tomarse de las manos se cierran entre los del otro.
function handParts(arm, bone, color, s, wrist, size) {
  const n = (v) => v * size;
  const fingers = bone.replace('Hand', 'Fingers');
  const knuckles = wrist + n(KNUCKLES);
  const pitch = n(0.046) / 4;
  return [
    arm(bone, color, BOX, [[wrist, 0.805, 0, n(0.042), n(0.02)], [knuckles, 0.805, 0.002, n(0.048), n(0.022)]], s),
    ...FINGERS.map(([length, slot]) =>
      arm(fingers, color, BOX, [[knuckles - n(0.004), 0.805, 0.002 + slot * pitch, pitch * 0.82, n(0.017)], [knuckles + n(length), 0.805, slot * pitch * 0.9, pitch * 0.7, n(0.012)]], s),
    ),
    arm(bone, color, BOX, [[wrist + n(0.01), 0.805, n(0.022), n(0.012), n(0.014)], [wrist + n(0.045), 0.805, n(0.038), n(0.01), n(0.011)]], s),
  ];
}

const bodyParts = (c) => (c.build === 'ella' ? ellaParts(c) : elParts(c));

// Chibi: el mismo cuerpo y el mismo esqueleto, con otras proporciones (~2,5 cabezas de alto).
// Cada pieza está pegada rígidamente a un hueso, así que basta con escalarla alrededor de su articulación
// y recolocar las articulaciones en cadena. Escala por eje [x, y, z], en unidades del adulto.
const TORSO = [1.15, 0.6, 1.15];
const CHIBI_SCALE = {
  Hips: TORSO,
  Spine: TORSO,
  Chest: TORSO,
  LeftShoulder: TORSO,
  RightShoulder: TORSO,
  Neck: [1.3, 0.4, 1.3],
  Head: [2.2, 2.2, 2.2],
  Hair: [2.2, 2.2, 2.2],
  UpperArm: [0.5, 1.2, 1.2],
  LowerArm: [0.5, 1.2, 1.2],
  Hand: [0.8, 1.3, 1.3],
  Fingers: [0.8, 1.3, 1.3],
  UpperLeg: [1.1, 0.45, 1.1],
  LowerLeg: [1.1, 0.45, 1.1],
  Foot: [1.2, 1.2, 1.2],
};
// Lo que cuelga de la cabeza (el pelo largo de ella) crece menos hacia abajo, o le llegaría al suelo.
const HEAD_BELOW = 1.2;
// Ojos más grandes que el resto de la cara, como en cualquier chibi.
const CHIBI_EYES = [0.9, 3.4];

const scaleOf = (bone) => CHIBI_SCALE[bone] ?? CHIBI_SCALE[bone.replace(/^(Left|Right)/, '')];
const axisIndex = (axis) => (axis.x ? 0 : axis.y ? 1 : 2);
const lowestOf = (p, s) => s.c.y - (axisIndex(p.wAxis) === 1 ? s.w / 2 : axisIndex(p.dAxis) === 1 ? s.d / 2 : 0);
const highestOf = (p, s) => s.c.y + (axisIndex(p.wAxis) === 1 ? s.w / 2 : axisIndex(p.dAxis) === 1 ? s.d / 2 : 0);

function chibify(c, joints, parts) {
  const out = {};
  for (const [name, parent] of HIERARCHY) {
    if (!parent) {
      out[name] = joints[name].clone();
      continue;
    }
    const [sx, sy, sz] = scaleOf(parent);
    const d = joints[name].clone().sub(joints[parent]);
    out[name] = out[parent].clone().add(P(d.x * sx, d.y * sy, d.z * sz));
  }

  const chibiParts = parts.map((p) => {
    const scale = scaleOf(p.bone);
    const eyes = p.color === c.colors.eyes;
    const mean = p.sections.reduce((sum, s) => sum.add(s.c), P(0, 0, 0)).divideScalar(p.sections.length);
    return {
      ...p,
      sections: p.sections.map((s) => {
        // El pelo se escala desde la cabeza, como si fuera parte de ella (así el chibi queda igual que antes).
        const from = p.bone === 'Hair' ? 'Head' : p.bone;
        const d = s.c.clone().sub(joints[from]);
        const sy = from === 'Head' && d.y < 0 ? HEAD_BELOW : scale[1];
        let center = out[from].clone().add(P(d.x * scale[0], d.y * sy, d.z * scale[2]));
        let w = s.w * scale[axisIndex(p.wAxis)];
        const depth = s.d * scale[axisIndex(p.dAxis)];
        if (eyes) {
          const m = out[p.bone].clone().add(mean.clone().sub(joints[p.bone]).multiply(P(...scale)));
          center = m.clone().add(center.clone().sub(m).multiply(P(1, CHIBI_EYES[1], 1)));
          w *= CHIBI_EYES[0];
        }
        return { c: center, w, d: depth };
      }),
    };
  });

  // Con las piernas cortas los pies ya no tocan el suelo: se baja todo hasta apoyarlos.
  let low = Infinity;
  let high = -Infinity;
  for (const p of chibiParts) {
    for (const s of p.sections) {
      low = Math.min(low, lowestOf(p, s));
      high = Math.max(high, highestOf(p, s));
    }
  }
  for (const j of Object.values(out)) j.y -= low;
  for (const p of chibiParts) for (const s of p.sections) s.c.y -= low;
  return { joints: out, parts: chibiParts, height: high - low };
}

function loftTriangles({ sections, wAxis, dAxis, shape }) {
  const rings = sections.map(({ c, w, d }) => shape.map(([pu, pv]) => c.clone().addScaledVector(wAxis, (pu * w) / 2).addScaledVector(dAxis, (pv * d) / 2)));
  const triangles = [];
  // Cada triángulo se orienta hacia afuera respecto del eje de la pieza en ese tramo.
  const push = (tri, inside) => {
    const normal = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0]));
    const outward = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3).sub(inside);
    triangles.push(normal.dot(outward) < 0 ? [tri[0], tri[2], tri[1]] : tri);
  };
  for (let r = 0; r < rings.length - 1; r++) {
    const inside = sections[r].c.clone().add(sections[r + 1].c).multiplyScalar(0.5);
    const [a, b] = [rings[r], rings[r + 1]];
    for (let i = 0; i < shape.length; i++) {
      const n = (i + 1) % shape.length;
      push([a[i], a[n], b[n]], inside);
      push([a[i], b[n], b[i]], inside);
    }
  }
  // Tapas: se orientan alejándose de la sección vecina.
  const caps = [
    [0, 1],
    [rings.length - 1, rings.length - 2],
  ];
  for (const [end, neighbor] of caps) {
    const ring = rings[end];
    const inside = sections[neighbor].c;
    for (let i = 1; i < ring.length - 1; i++) push([ring[0], ring[i], ring[i + 1]], inside);
  }
  return triangles;
}

const deg = THREE.MathUtils.degToRad;
const rot = (axis, degrees) => new THREE.Quaternion().setFromAxisAngle(axis, deg(degrees));
// compose(a, b) applies b first, then a.
const compose = (...qs) => qs.reduce((acc, q) => acc.multiply(q), new THREE.Quaternion());

const quatTrack = (bone, times, quats) =>
  new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, quats.flatMap((q) => q.toArray()));

const armDown = (s, down, swing) => compose(rot(X, swing), rot(Z, -s * down));
const elbow = (s, bend) => rot(Y, -s * bend);

function idleClip(j) {
  const times = [0, 1.5, 3];
  const tracks = [
    new THREE.VectorKeyframeTrack('Hips.position', times, [0, j.Hips.y, 0, 0, j.Hips.y - 0.004, 0, 0, j.Hips.y, 0]),
    quatTrack('Hips', times, times.map(() => new THREE.Quaternion())),
    quatTrack('Spine', times, times.map(() => rot(X, 2))),
    quatTrack('Chest', times, [rot(X, 0), rot(X, -1.5), rot(X, 0)]),
    quatTrack('Head', times, [rot(X, 3), rot(X, 1), rot(X, 3)]),
  ];
  for (const [side, s] of SIDES) {
    tracks.push(quatTrack(`${side}UpperArm`, times, [armDown(s, 78, 0), armDown(s, 76, 2), armDown(s, 78, 0)]));
    tracks.push(quatTrack(`${side}LowerArm`, times, times.map(() => elbow(s, 8))));
    for (const bone of ['UpperLeg', 'LowerLeg', 'Foot']) {
      tracks.push(quatTrack(`${side}${bone}`, times, times.map(() => new THREE.Quaternion())));
    }
  }
  return new THREE.AnimationClip('Idle', 3, tracks);
}

function walkClip(c, j) {
  const H = c.height;
  const times = [0, 0.25, 0.5, 0.75, 1];
  const legs = {
    Left: { thigh: [-22, 0, 18, 0, -22], knee: [5, 8, 15, 45, 5], swing: [15, 0, -15, 0, 15], bend: [10, 12, 22, 12, 10] },
    Right: { thigh: [18, 0, -22, 0, 18], knee: [15, 45, 5, 8, 15], swing: [-15, 0, 15, 0, -15], bend: [22, 12, 10, 12, 22] },
  };
  const bob = [-0.03, -0.008, -0.03, -0.008, -0.03];
  const tracks = [
    new THREE.VectorKeyframeTrack('Hips.position', times, bob.flatMap((dy) => [0, j.Hips.y + dy * H, 0])),
    quatTrack('Hips', times, [-5, 0, 5, 0, -5].map((d) => rot(Y, d))),
    quatTrack('Spine', times, times.map(() => rot(X, 4))),
    quatTrack('Chest', times, [7, 0, -7, 0, 7].map((d) => rot(Y, d))),
    quatTrack('Head', times, times.map(() => rot(X, 2))),
  ];
  for (const [side, s] of SIDES) {
    const l = legs[side];
    tracks.push(quatTrack(`${side}UpperLeg`, times, l.thigh.map((d) => rot(X, d))));
    tracks.push(quatTrack(`${side}LowerLeg`, times, l.knee.map((d) => rot(X, d))));
    tracks.push(quatTrack(`${side}Foot`, times, l.thigh.map((d, i) => rot(X, -0.8 * (d + l.knee[i])))));
    tracks.push(quatTrack(`${side}UpperArm`, times, l.swing.map((d) => armDown(s, 78, d))));
    tracks.push(quatTrack(`${side}LowerArm`, times, l.bend.map((d) => elbow(s, d))));
  }
  return new THREE.AnimationClip('Walk', 1, tracks);
}

// Clips del vals. Cada uno abarca dos compases: el primero hacia la izquierda de él, el segundo hacia
// su derecha. Dentro de cada compás hay una llave por tiempo — uno, dos, tres — para que se sienta la
// caída y la subida que hace que un vals parezca un vals: el cuerpo baja en el uno y sube hasta el tres.
// La app pone su cuadro desde el reloj de la canción, nunca desde el tiempo transcurrido.
const BAR_TIMES = [0, 1 / 3, 2 / 3, 1, 4 / 3, 5 / 3, 2];

const WALTZ_STEP = {
  hipsX: [0, 0.007, 0.01, 0, -0.007, -0.01, 0],
  hipsY: [-0.028, -0.016, -0.006, -0.028, -0.016, -0.006, -0.028],
  lean: [0, -2.5, -3.5, 0, 2.5, 3.5, 0],
  Left: { abduct: [0, 14, 8, 0, -4, -2, 0], knee: [14, 8, 4, 14, 10, 6, 14] },
  Right: { abduct: [0, -4, -2, 0, -14, -8, 0], knee: [14, 10, 6, 14, 8, 4, 14] },
};

// Marcando el compás en el sitio, sin cruzar: la misma caída y subida, más pequeña.
const WALTZ_SWAY = {
  hipsX: [0, 0.004, 0.005, 0, -0.004, -0.005, 0],
  hipsY: [-0.022, -0.014, -0.008, -0.022, -0.014, -0.008, -0.022],
  lean: [0, -1.2, -1.8, 0, 1.2, 1.8, 0],
  Left: { abduct: [0, 3, 2, 0, -1, -1, 0], knee: [11, 7, 5, 11, 8, 6, 11] },
  Right: { abduct: [0, -1, -1, 0, -3, -2, 0], knee: [11, 8, 6, 11, 7, 5, 11] },
};

const legRotation = (thigh, abduct) => compose(rot(Z, abduct), rot(X, thigh));

function waltzClip(c, j, name, times, pattern) {
  const H = c.height;
  const follow = c.dancerRole === 'follow';
  // Partners face each other, so the follow mirrors the lead: his left leg is matched by her right.
  const flip = follow ? -1 : 1;
  const legs = follow ? { Left: pattern.Right, Right: pattern.Left } : pattern;
  const tracks = [
    new THREE.VectorKeyframeTrack(
      'Hips.position',
      times,
      times.flatMap((_, i) => [flip * pattern.hipsX[i] * H, j.Hips.y + pattern.hipsY[i] * H, 0]),
    ),
    quatTrack('Hips', times, times.map(() => new THREE.Quaternion())),
    quatTrack('Spine', times, pattern.lean.map((d) => rot(Z, flip * d))),
    quatTrack('Chest', times, times.map(() => rot(X, 3))),
    // She rests her head towards his chest, turned slightly to her left.
    quatTrack('Head', times, times.map(() => (follow ? compose(rot(Y, 14), rot(X, 8)) : rot(X, 5)))),
  ];
  for (const [side, s] of SIDES) {
    const leg = legs[side];
    tracks.push(quatTrack(`${side}UpperLeg`, times, leg.abduct.map((d, i) => legRotation(-0.4 * leg.knee[i], flip * d))));
    tracks.push(quatTrack(`${side}LowerLeg`, times, leg.knee.map((d) => rot(X, d))));
    tracks.push(quatTrack(`${side}Foot`, times, leg.knee.map((d) => rot(X, -0.6 * d))));
    tracks.push(quatTrack(`${side}UpperArm`, times, times.map(() => armDown(s, 78, 0))));
    tracks.push(quatTrack(`${side}LowerArm`, times, times.map(() => elbow(s, 8))));
  }
  return new THREE.AnimationClip(name, times[times.length - 1], tracks);
}

function buildCharacter(c) {
  let joints = jointPositions(c);
  let parts = bodyParts(c);
  let height = c.height;
  if (c.chibi) ({ joints, parts, height } = chibify(c, joints, parts));
  const sized = { ...c, height };
  // En los chibis los ojos no van en la malla: los dibuja el juego (Chibi.ts) sobre la cabeza, para poder
  // cambiarles el estilo y hacerlos parpadear. Aquí solo se anota dónde van, respecto de la articulación de la cabeza.
  let eyes = null;
  if (c.chibi) {
    const left = parts.find((p) => p.color === c.colors.eyes && p.sections[0].c.x > 0);
    const [a, b] = left.sections;
    const head = joints.Head;
    eyes = {
      x: (a.c.x + b.c.x) / 2 - head.x,
      y: (a.c.y + b.c.y) / 2 - head.y,
      z: Math.max(a.c.z + a.d / 2, b.c.z + b.d / 2) - head.z,
      width: a.w,
      height: Math.abs(b.c.y - a.c.y),
    };
    parts = parts.filter((p) => p.color !== c.colors.eyes);
  }
  const bones = {};
  for (const [name, parent] of HIERARCHY) {
    const bone = new THREE.Bone();
    bone.name = name;
    const local = joints[name].clone();
    if (parent) {
      local.sub(joints[parent]);
      bones[parent].add(bone);
    }
    bone.position.copy(local);
    bones[name] = bone;
  }
  const boneList = HIERARCHY.map(([name]) => bones[name]);
  const boneIndex = Object.fromEntries(HIERARCHY.map(([name], i) => [name, i]));

  const positions = [];
  const colors = [];
  const skinIndices = [];
  const skinWeights = [];
  const color = new THREE.Color();
  const low = new THREE.Color();
  const high = new THREE.Color();
  for (const p of parts) {
    color.set(p.color);
    if (p.gradient) {
      low.set(p.gradient.low);
      high.set(p.gradient.high);
    }
    for (const tri of loftTriangles(p)) {
      for (const vertex of tri) {
        positions.push(vertex.x, vertex.y, vertex.z);
        // Degradé por altura (el rapado de él): de `low` abajo a `high` arriba, con una curva suave.
        if (p.gradient) {
          const t = Math.max(0, Math.min(1, (vertex.y - p.gradient.from) / (p.gradient.to - p.gradient.from)));
          color.copy(low).lerp(high, t * t * (3 - 2 * t));
        }
        colors.push(color.r, color.g, color.b);
        skinIndices.push(boneIndex[p.bone], 0, 0, 0);
        skinWeights.push(1, 0, 0, 0);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ name: `${c.name}Material`, vertexColors: true, roughness: 0.9, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = `${c.name}Body`;

  const root = new THREE.Group();
  root.name = c.name;
  root.userData = eyes ? { heightMeters: height, eyes } : { heightMeters: height };
  root.add(bones.Hips);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(boneList));

  return {
    root,
    animations: [
      idleClip(joints),
      walkClip(sized, joints),
      waltzClip(sized, joints, 'DanceSway', BAR_TIMES, WALTZ_SWAY),
      waltzClip(sized, joints, 'DanceStep', BAR_TIMES, WALTZ_STEP),
    ],
    triangles: positions.length / 9,
  };
}

// Las versiones chibi de los minijuegos: mismos colores y mismo esqueleto.
CHARACTERS.push(...CHARACTERS.map((c) => ({ ...c, file: c.file.replace('.glb', '-chibi.glb'), name: `${c.name}Chibi`, chibi: true })));

// `--pelo-nuevo`: los dos adultos con el pelo nuevo, en archivos aparte (…-pelo.glb), para compararlos en ?modelos=pelo.
const NEW_HAIR = process.argv.includes('--pelo-nuevo');
if (NEW_HAIR) CHARACTERS.splice(0, CHARACTERS.length, ...CHARACTERS.filter((c) => !c.chibi).map((c) => ({ ...c, file: c.file.replace('.glb', '-pelo.glb'), newHair: true })));

// Un argumento filtra por nombre de archivo (p. ej. `chibi`), para no pisar modelos retocados a mano.
const only = process.argv.slice(2).find((arg) => !arg.startsWith('--'));

await mkdir(OUT_DIR, { recursive: true });
const exporter = new GLTFExporter();
for (const c of CHARACTERS.filter((c) => !only || c.file.includes(only))) {
  const { root, animations, triangles } = buildCharacter(c);
  const glb = await exporter.parseAsync(root, { binary: true, animations });
  await writeFile(new URL(c.file, OUT_DIR), Buffer.from(glb));
  console.log(`${c.file}: ${triangles} triángulos, ${HIERARCHY.length} huesos, ${(glb.byteLength / 1024).toFixed(1)} KB`);
}
