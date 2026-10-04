import {
  AmbientLight,
  BoxGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DirectionalLight,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshLambertMaterial,
  PerspectiveCamera,
  SRGBColorSpace,
  Scene,
  SphereGeometry,
  TorusGeometry,
  WebGLRenderTarget,
  type BufferGeometry,
  type Material,
  type Object3D,
  type WebGLRenderer,
} from 'three';
import type { Animal } from '@shared/minigames/count.ts';

// Animalitos low-poly hechos por código, mirando hacia +z. Cada uno sabe moverse a su manera: el conejo
// salta, el pato se bambolea, los de cuatro patas trotan.
export const ANIMAL_SCALE = 1.45;

const mat = (color: string) => new MeshLambertMaterial({ color, flatShading: true });
const MATS = {
  rabbit: mat('#d2b08a'),
  rabbitLight: mat('#f4ece2'),
  pinkEar: mat('#f2a7b5'),
  fox: mat('#e8793a'),
  white: mat('#fbf7f0'),
  dark: mat('#3b3340'),
  duck: mat('#ffd84a'),
  beak: mat('#f28b2a'),
  pig: mat('#f4a6b8'),
  pigDark: mat('#e07f96'),
  wool: mat('#fbfaf5'),
  sheepFace: mat('#4a4150'),
  eye: new MeshLambertMaterial({ color: '#1d1820' }),
};

export type AnimalRig = {
  kind: Animal;
  group: Group;
  // Lo que rebota o se bambolea (todo menos la sombra).
  body: Group;
  legs: Mesh[];
  // Algo que se mueve aparte: las orejas del conejo, la cola del zorro, la colita del cerdito.
  wag: Group | null;
};

const shadowMaterial = new MeshLambertMaterial({ color: '#2d3a24', transparent: true, opacity: 0.22, depthWrite: false });
const shadowGeometry = new CylinderGeometry(0.2, 0.2, 0.005, 12);

function part(geometry: BufferGeometry, material: Material, x: number, y: number, z: number, parent: Object3D, rx = 0, ry = 0, rz = 0, sx = 1, sy = 1, sz = 1) {
  const mesh = new Mesh(geometry, material);
  mesh.position.set(x, y, z);
  mesh.rotation.set(rx, ry, rz);
  mesh.scale.set(sx, sy, sz);
  parent.add(mesh);
  return mesh;
}

// Una pata con el pivote arriba (para balancearla).
function leg(material: Material, x: number, y: number, z: number, length: number, width: number, parent: Group) {
  const geometry = new BoxGeometry(width, length, width).translate(0, -length / 2, 0);
  return part(geometry, material, x, y, z, parent);
}

function eyes(y: number, z: number, spread: number, parent: Group) {
  const geometry = new SphereGeometry(0.018, 5, 4);
  part(geometry, MATS.eye, -spread, y, z, parent);
  part(geometry, MATS.eye, spread, y, z, parent);
}

export function makeAnimal(kind: Animal): AnimalRig {
  const group = new Group();
  const body = new Group();
  group.add(body);
  const shadow = new Mesh(shadowGeometry, shadowMaterial);
  shadow.position.y = 0.003;
  shadow.name = 'shadow';
  group.add(shadow);
  const legs: Mesh[] = [];
  let wag: Group | null = null;

  if (kind === 'conejo') {
    part(new SphereGeometry(0.14, 7, 5), MATS.rabbit, 0, 0.15, 0, body, 0, 0, 0, 1, 0.9, 1.2);
    part(new SphereGeometry(0.1, 7, 5), MATS.rabbit, 0, 0.29, 0.13, body);
    part(new SphereGeometry(0.045, 5, 4), MATS.rabbitLight, 0, 0.26, 0.22, body);
    part(new SphereGeometry(0.05, 5, 4), MATS.rabbitLight, 0, 0.19, -0.17, body);
    eyes(0.32, 0.21, 0.045, body);
    wag = new Group();
    wag.position.set(0, 0.36, 0.1);
    body.add(wag);
    for (const s of [-1, 1]) {
      part(new BoxGeometry(0.045, 0.2, 0.025).translate(0, 0.1, 0), MATS.rabbit, s * 0.04, 0, 0, wag, -0.25, 0, s * -0.12);
      part(new BoxGeometry(0.025, 0.15, 0.01).translate(0, 0.09, 0), MATS.pinkEar, s * 0.04, 0, 0.014, wag, -0.25, 0, s * -0.12);
    }
    for (const s of [-1, 1]) legs.push(leg(MATS.rabbitLight, s * 0.07, 0.07, 0.08, 0.07, 0.04, body));
  } else if (kind === 'zorro') {
    part(new BoxGeometry(0.17, 0.14, 0.34), MATS.fox, 0, 0.2, 0, body);
    part(new BoxGeometry(0.11, 0.08, 0.2), MATS.white, 0, 0.15, 0.04, body);
    part(new BoxGeometry(0.16, 0.13, 0.14), MATS.fox, 0, 0.29, 0.2, body);
    part(new ConeGeometry(0.055, 0.12, 5).rotateX(Math.PI / 2), MATS.white, 0, 0.26, 0.32, body);
    part(new SphereGeometry(0.02, 4, 3), MATS.dark, 0, 0.265, 0.385, body);
    eyes(0.32, 0.275, 0.045, body);
    for (const s of [-1, 1]) part(new ConeGeometry(0.04, 0.09, 4), MATS.fox, s * 0.05, 0.39, 0.19, body);
    wag = new Group();
    wag.position.set(0, 0.24, -0.16);
    body.add(wag);
    part(new SphereGeometry(0.075, 6, 5), MATS.fox, 0, 0.04, -0.14, wag, 0.5, 0, 0, 1, 1, 2.1);
    part(new SphereGeometry(0.05, 5, 4), MATS.white, 0, 0.1, -0.28, wag);
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) legs.push(leg(MATS.dark, x * 0.055, 0.14, z * 0.12, 0.14, 0.045, body));
  } else if (kind === 'pato') {
    part(new SphereGeometry(0.13, 7, 5), MATS.duck, 0, 0.16, 0, body, 0, 0, 0, 1, 0.85, 1.25);
    part(new ConeGeometry(0.07, 0.12, 5).rotateX(-Math.PI / 2 - 0.6), MATS.duck, 0, 0.21, -0.17, body);
    part(new SphereGeometry(0.085, 7, 5), MATS.duck, 0, 0.32, 0.1, body);
    part(new BoxGeometry(0.08, 0.025, 0.08), MATS.beak, 0, 0.3, 0.2, body);
    eyes(0.34, 0.17, 0.045, body);
    for (const s of [-1, 1]) part(new SphereGeometry(0.07, 5, 4), MATS.duck, s * 0.11, 0.17, -0.01, body, 0, 0, 0, 0.35, 0.8, 1.2);
    for (const s of [-1, 1]) {
      const foot = leg(MATS.beak, s * 0.06, 0.06, 0.02, 0.06, 0.02, body);
      part(new BoxGeometry(0.06, 0.012, 0.07), MATS.beak, 0, -0.06, 0.02, foot);
      legs.push(foot);
    }
  } else if (kind === 'cerdito') {
    part(new SphereGeometry(0.16, 8, 6), MATS.pig, 0, 0.19, 0, body, 0, 0, 0, 1, 0.9, 1.2);
    part(new SphereGeometry(0.11, 7, 5), MATS.pig, 0, 0.25, 0.17, body);
    part(new CylinderGeometry(0.05, 0.05, 0.04, 8).rotateX(Math.PI / 2), MATS.pigDark, 0, 0.23, 0.28, body);
    eyes(0.29, 0.26, 0.05, body);
    for (const s of [-1, 1]) part(new ConeGeometry(0.035, 0.07, 4), MATS.pigDark, s * 0.06, 0.35, 0.16, body, -0.4, 0, s * -0.3);
    wag = new Group();
    wag.position.set(0, 0.22, -0.19);
    body.add(wag);
    part(new TorusGeometry(0.03, 0.01, 4, 8, Math.PI * 1.6), MATS.pigDark, 0, 0.02, -0.02, wag, 0, Math.PI / 2, 0);
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) legs.push(leg(MATS.pigDark, x * 0.075, 0.09, z * 0.1, 0.09, 0.05, body));
  } else {
    part(new IcosahedronGeometry(0.17, 0), MATS.wool, 0, 0.25, 0, body, 0, 0, 0, 1, 0.85, 1.25);
    part(new IcosahedronGeometry(0.08, 0), MATS.wool, 0, 0.36, 0.14, body);
    part(new BoxGeometry(0.1, 0.12, 0.12), MATS.sheepFace, 0, 0.27, 0.22, body);
    eyes(0.3, 0.285, 0.035, body);
    for (const s of [-1, 1]) part(new BoxGeometry(0.08, 0.03, 0.04), MATS.sheepFace, s * 0.08, 0.3, 0.2, body, 0, 0, s * -0.4);
    for (const [x, z] of [[-1, 1], [1, 1], [-1, -1], [1, -1]]) legs.push(leg(MATS.sheepFace, x * 0.07, 0.14, z * 0.1, 0.14, 0.035, body));
  }
  group.scale.setScalar(ANIMAL_SCALE);
  return { kind, group, body, legs, wag };
}

// Cuántos pasos (o saltos) da cada uno por metro recorrido: tranquilos, que se lean bien.
const STEPS_PER_METER: Record<Animal, number> = { conejo: 0.9, pato: 2.2, zorro: 1.3, oveja: 1.5, cerdito: 1.8 };

/**
 * Pone al animal en su paso: `stride` es cuánto lleva recorrido (en metros), así el paso sigue a la velocidad.
 * `seed` desfasa a cada uno para que no se muevan todos al unísono.
 */
export function animate(rig: AnimalRig, stride: number, seed: number) {
  const { body, legs, wag } = rig;
  body.position.set(0, 0, 0);
  body.rotation.set(0, 0, 0);
  if (rig.kind === 'conejo') {
    // Saltos: arriba y abajo, inclinándose al despegar y al caer.
    const phase = stride * STEPS_PER_METER.conejo + seed;
    const hop = Math.abs(Math.sin(phase * Math.PI));
    body.position.y = hop * 0.16;
    body.rotation.x = -Math.cos(phase * Math.PI) * 0.25 * Math.sign(Math.sin(phase * Math.PI));
    if (wag) wag.rotation.x = -0.4 * hop;
    legs.forEach((l) => (l.rotation.x = hop > 0.2 ? -0.9 : 0.2));
  } else if (rig.kind === 'pato') {
    // Bamboleo de lado a lado con pasitos cortos.
    const phase = stride * STEPS_PER_METER.pato + seed;
    body.rotation.z = Math.sin(phase * Math.PI) * 0.22;
    body.position.y = Math.abs(Math.cos(phase * Math.PI)) * 0.03;
    legs.forEach((l, i) => (l.rotation.x = Math.sin(phase * Math.PI + i * Math.PI) * 0.7));
  } else {
    // Trote: dos pares de patas en contra, el cuerpo sube un poquito en cada paso.
    const phase = stride * STEPS_PER_METER[rig.kind] + seed;
    body.position.y = Math.abs(Math.sin(phase * Math.PI)) * 0.035;
    body.rotation.x = Math.sin(phase * Math.PI * 2) * 0.04;
    legs.forEach((l, i) => (l.rotation.x = Math.sin(phase * Math.PI + (i === 0 || i === 3 ? 0 : Math.PI)) * 0.8));
    if (wag) wag.rotation.y = Math.sin(phase * Math.PI * 2) * (rig.kind === 'zorro' ? 0.35 : 0.6);
  }
}

/**
 * Una foto del animal (en tres cuartos, fondo transparente) para los botones y los carteles: se saca una
 * vez con el mismo renderer de la escena y queda como imagen.
 */
export function snapshot(gl: WebGLRenderer, kind: Animal, size = 160) {
  const scene = new Scene();
  scene.add(new AmbientLight('#fff2f2', 1.6));
  const sun = new DirectionalLight('#fff1d6', 2.4);
  sun.position.set(2, 4, 5);
  scene.add(sun);
  const rig = makeAnimal(kind);
  rig.group.scale.setScalar(1);
  rig.group.getObjectByName('shadow')!.visible = false;
  animate(rig, 0, 0);
  rig.group.rotation.y = -0.65;
  scene.add(rig.group);
  const camera = new PerspectiveCamera(30, 1, 0.1, 10);
  camera.position.set(0, 0.45, 1.1);
  camera.lookAt(0, 0.21, 0);

  const target = new WebGLRenderTarget(size, size, { samples: 4 });
  target.texture.colorSpace = SRGBColorSpace;
  const previous = gl.getRenderTarget();
  const clearColor = gl.getClearColor(new Color());
  const clearAlpha = gl.getClearAlpha();
  gl.setRenderTarget(target);
  gl.setClearColor(0x000000, 0);
  gl.clear();
  gl.render(scene, camera);
  const pixels = new Uint8Array(size * size * 4);
  gl.readRenderTargetPixels(target, 0, 0, size, size, pixels);
  gl.setRenderTarget(previous);
  gl.setClearColor(clearColor, clearAlpha);
  target.dispose();

  // WebGL lee de abajo hacia arriba: se da vuelta al pasarlo a la imagen.
  const canvas = document.createElement('canvas');
  canvas.width = size;
  canvas.height = size;
  const context = canvas.getContext('2d')!;
  const image = context.createImageData(size, size);
  for (let row = 0; row < size; row++) image.data.set(pixels.subarray((size - 1 - row) * size * 4, (size - row) * size * 4), row * size * 4);
  context.putImageData(image, 0, 0);
  return canvas.toDataURL('image/png');
}
