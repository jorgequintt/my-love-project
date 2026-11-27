import { useEffect, useMemo } from 'react';
import { AlwaysDepth, BoxGeometry, DoubleSide, BufferAttribute, BufferGeometry, CircleGeometry, Color, CylinderGeometry, Group, Mesh, MeshLambertMaterial, ShaderMaterial, SphereGeometry, Vector3 } from 'three';
import { createRandom } from '@shared/random.ts';
import { PLACES } from '@shared/world/places.ts';
import { BANK, RIVER_BED, WATER_LEVEL, bridgesOf, riverPath, type RiverPoint } from '@shared/world/river.ts';
import type { Pond, WorldDoc } from '@shared/world/types.ts';
import { bake, piece, place } from '../garden/assets';
import { markRim, pondWater, riverWater } from './PondWater';
import { groundTone } from './groundTone';

/**
 * El agua con su cauce (JU-88): el río y el laguito están hundidos en el suelo, con orillas en pendiente, y el agua
 * encima. El suelo es un plano: para «abrirlo» donde hay agua, una tapa invisible (dibujada justo después del suelo)
 * devuelve la profundidad al fondo en esa zona, y encima se dibujan el cauce y el agua; todo lo demás va después,
 * normal. Así no hace falta recortar el suelo.
 */
// El orden de dibujo: el suelo, la tapa, el cauce, el agua; después todo lo demás.
export const GROUND_ORDER = -30;
const CAP_ORDER = -20;
const BED_ORDER = -19;
const WATER_ORDER = -18;

// El borde de arriba de la orilla toma el color del prado de ese punto (si no, se notaba otro verde).
const GRASS = new Color('#5f7a4e');
const tone = new Color();
const MUD = new Color('#7a6150');
const DEEP_MUD = new Color('#4d3d35');

// La tapa: no pinta nada; pone la profundidad en el fondo (z = w) para que el cauce se vea aunque el suelo esté encima.
const capMaterial = new ShaderMaterial({
  side: DoubleSide,
  colorWrite: false,
  depthWrite: true,
  depthFunc: AlwaysDepth,
  vertexShader: /* glsl */ `
    void main() {
      gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      // Justo antes del plano lejano (en él exacto, el recorte lo descarta).
      gl_Position.z = gl_Position.w * 0.99999;
    }
  `,
  fragmentShader: /* glsl */ `void main() { gl_FragColor = vec4(0.0); }`,
});
const bedMaterial = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });

/**
 * Que los triángulos miren hacia arriba (Jorge, 27 nov: «las costas del agua tienen un borde negro extraño»): con la
 * cinta dada vuelta, three daba vuelta también las normales de los bordes (que deben mirar hacia arriba, como el prado)
 * y la orilla quedaba a oscuras. Si en promedio miran hacia abajo, se invierte el orden de cada triángulo.
 */
function faceUp(geometry: BufferGeometry) {
  geometry.computeVertexNormals();
  const normals = geometry.getAttribute('normal');
  let up = 0;
  for (let i = 0; i < normals.count; i++) up += normals.getY(i);
  if (up >= 0) return;
  const index = geometry.getIndex()!;
  for (let i = 0; i < index.count; i += 3) {
    const a = index.getX(i + 1);
    index.setX(i + 1, index.getX(i + 2));
    index.setX(i + 2, a);
  }
  index.needsUpdate = true;
  geometry.computeVertexNormals();
}

// Una cinta a lo largo del río: cada punto, `columns` vértices de un lado al otro ([desplazamiento lateral, altura,
// color]). `uv`: u de orilla a orilla (0–1), v el largo recorrido (m).
function ribbon(path: RiverPoint[], columns: (p: RiverPoint) => [number, number, Color][]) {
  const rows = path.map(columns);
  const width = rows[0].length;
  const positions: number[] = [];
  const colors: number[] = [];
  const uvs: number[] = [];
  let travelled = 0;
  path.forEach((p, i) => {
    if (i > 0) travelled += Math.hypot(p.x - path[i - 1].x, p.z - path[i - 1].z);
    // Hacia la izquierda del río.
    const nx = -p.tz;
    const nz = p.tx;
    rows[i].forEach(([offset, y, color], j) => {
      const x = p.x + nx * offset;
      const z = p.z + nz * offset;
      positions.push(x, y, z);
      const c = color === GRASS ? groundTone(x, z, tone) : color;
      colors.push(c.r, c.g, c.b);
      uvs.push(j / (width - 1), travelled);
    });
  });
  const index: number[] = [];
  for (let i = 0; i < path.length - 1; i++) {
    for (let j = 0; j < width - 1; j++) {
      const a = i * width + j;
      const b = a + width;
      index.push(a, b, a + 1, a + 1, b, b + 1);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setAttribute('uv', new BufferAttribute(new Float32Array(uvs), 2));
  geometry.setIndex(index);
  faceUp(geometry);
  // Los bordes (al ras del suelo) miran hacia arriba, como el prado: así reciben la misma luz.
  const normals = geometry.getAttribute('normal');
  // (Y el pasto que baja un poquito hacia el agua, también: que se vea como el prado.)
  const grassy = (j: number) => j === 0 || j === width - 1 || (width > 4 && (j === 1 || j === width - 2));
  for (let i = 0; i < path.length; i++) for (let j = 0; j < width; j++) if (grassy(j)) normals.setXYZ(i * width + j, 0, 1, 0);
  return geometry;
}

// Los extremos del río no terminan en seco: se alargan un poco hacia afuera del mapa.
function extended(path: RiverPoint[]) {
  if (path.length < 2) return path;
  const first = path[0];
  const last = path[path.length - 1];
  return [{ ...first, x: first.x - first.tx * 12, z: first.z - first.tz * 12 }, ...path, { ...last, x: last.x + last.tx * 12, z: last.z + last.tz * 12 }];
}

function buildRiver(doc: WorldDoc) {
  const group = new Group();
  const path = extended(riverPath(doc));
  if (path.length < 2) return group;
  // La tapa (un poco más angosta que el cauce, que la cubre entera).
  const cap = new Mesh(ribbon(path, (p) => [[-(p.half + BANK - 0.05), 0, GRASS], [p.half + BANK - 0.05, 0, GRASS]]), capMaterial);
  cap.renderOrder = CAP_ORDER;
  cap.frustumCulled = false;
  // El cauce: del pasto de arriba, por el barro de la orilla, hasta el fondo.
  const bed = new Mesh(
    ribbon(path, (p) => [
      [-(p.half + BANK), 0.01, GRASS],
      [-(p.half + BANK * 0.72), -0.015, GRASS],
      [-(p.half + BANK * 0.45), WATER_LEVEL * 0.35, MUD],
      [-p.half, WATER_LEVEL - 0.05, MUD],
      [-p.half * 0.4, RIVER_BED, DEEP_MUD],
      [p.half * 0.4, RIVER_BED, DEEP_MUD],
      [p.half, WATER_LEVEL - 0.05, MUD],
      [p.half + BANK * 0.45, WATER_LEVEL * 0.35, MUD],
      [p.half + BANK * 0.72, -0.015, GRASS],
      [p.half + BANK, 0.01, GRASS],
    ]),
    bedMaterial,
  );
  bed.renderOrder = BED_ORDER;
  // El agua: un poco más ancha que el borde mojado, para que no se vea una raya.
  const water = new Mesh(ribbon(path, (p) => [[-(p.half + 0.12), WATER_LEVEL, GRASS], [0, WATER_LEVEL, GRASS], [p.half + 0.12, WATER_LEVEL, GRASS]]), riverWater);
  water.renderOrder = WATER_ORDER;
  group.add(cap, bed, water);
  // Piedritas en la orilla.
  const random = createRandom('rio-piedras');
  const stones: BufferGeometry[] = [];
  path.forEach((p, i) => {
    if (i % 2 !== 0) return;
    for (const side of [-1, 1]) {
      if (random() < 0.45) continue;
      const offset = side * (p.half + 0.1 + random() * 0.4);
      stones.push(place(piece(new SphereGeometry(0.12 + random() * 0.14, 5, 3), random() < 0.5 ? '#8f8a8c' : '#a39a92', random, { jitter: 0.03 }), p.x - p.tz * offset, WATER_LEVEL + 0.02, p.z + p.tx * offset, undefined, new Vector3(1, 0.6, 1)));
    }
  });
  if (stones.length) group.add(new Mesh(bake(stones), bedMaterial));
  for (const bridge of bridgesOf(path)) group.add(makeBridge(bridge));
  // La islita del sauce: una lengua de pasto sobre el agua, unida a la orilla.
  const islita = PLACES.islita;
  const island = new Mesh(new CylinderGeometry(islita.r, islita.r + 0.6, 0.45, 18).translate(islita.x, -0.21, islita.z), new MeshLambertMaterial({ color: groundTone(islita.x, islita.z) }));
  group.add(island);
  return group;
}

// El puente de madera: tablas de orilla a orilla, un poco arqueado, con barandas.
function makeBridge(b: { x: number; z: number; half: number; width: number; ax: number; az: number }) {
  const random = createRandom('puente');
  const pieces: BufferGeometry[] = [];
  const angle = Math.atan2(b.ax, b.az);
  const planks = Math.round((b.half * 2) / 0.22);
  for (let i = 0; i <= planks; i++) {
    const s = -b.half + (i / planks) * b.half * 2;
    const y = 0.08 + 0.22 * (1 - (s / b.half) ** 2);
    pieces.push(place(piece(new BoxGeometry(b.width, 0.06, 0.2), i % 2 ? '#a0744f' : '#8d6443', random), 0, y, s));
  }
  for (const side of [-1, 1]) {
    for (let i = 0; i <= 4; i++) {
      const s = -b.half + (i / 4) * b.half * 2;
      const y = 0.08 + 0.22 * (1 - (s / b.half) ** 2);
      pieces.push(place(piece(new BoxGeometry(0.07, 0.75, 0.07), '#7a5238', random), side * (b.width / 2), y + 0.37, s));
    }
    for (let i = 0; i < 8; i++) {
      const s0 = -b.half + (i / 8) * b.half * 2;
      const s1 = -b.half + ((i + 1) / 8) * b.half * 2;
      const y0 = 0.08 + 0.22 * (1 - (s0 / b.half) ** 2) + 0.72;
      const y1 = 0.08 + 0.22 * (1 - (s1 / b.half) ** 2) + 0.72;
      const len = Math.hypot(s1 - s0, y1 - y0);
      const rail = new BoxGeometry(0.06, 0.06, len);
      rail.rotateX(-Math.atan2(y1 - y0, s1 - s0));
      pieces.push(place(piece(rail, '#7a5238', random), side * (b.width / 2), (y0 + y1) / 2, (s0 + s1) / 2));
    }
  }
  const mesh = new Mesh(bake(pieces), bedMaterial);
  mesh.position.set(b.x, 0, b.z);
  mesh.rotation.y = angle;
  return mesh;
}

// El laguito (y cualquier estanque hondo): un cuenco con orilla en pendiente y el agua abajo.
function buildPond(pond: Pond) {
  const group = new Group();
  const random = createRandom(`estanque:${pond.id}`);
  const segments = 24;
  const wobble = Array.from({ length: segments }, () => 0.9 + random() * 0.18);
  // Anillos: [radio relativo al borde del agua (+ orilla), altura, color].
  const rings: [number, number, Color][] = [
    [pond.radius + BANK + 0.3, 0.01, GRASS],
    [pond.radius + BANK * 0.75, -0.015, GRASS],
    [pond.radius + BANK * 0.4, WATER_LEVEL * 0.35, MUD],
    [pond.radius, WATER_LEVEL - 0.05, MUD],
    [pond.radius * 0.55, RIVER_BED - 0.2, DEEP_MUD],
  ];
  const positions: number[] = [];
  const colors: number[] = [];
  for (const [r, y, color] of rings) {
    for (let i = 0; i < segments; i++) {
      const a = (i / segments) * Math.PI * 2;
      const x = pond.x + Math.cos(a) * r * wobble[i];
      const z = pond.z + Math.sin(a) * r * wobble[i];
      positions.push(x, y, z);
      const c = color === GRASS ? groundTone(x, z, tone) : color;
      colors.push(c.r, c.g, c.b);
    }
  }
  positions.push(pond.x, RIVER_BED - 0.25, pond.z);
  colors.push(DEEP_MUD.r, DEEP_MUD.g, DEEP_MUD.b);
  const index: number[] = [];
  for (let k = 0; k < rings.length - 1; k++) {
    for (let i = 0; i < segments; i++) {
      const a = k * segments + i;
      const b = k * segments + ((i + 1) % segments);
      index.push(a, b, a + segments, b, b + segments, a + segments);
    }
  }
  const center = rings.length * segments;
  for (let i = 0; i < segments; i++) index.push((rings.length - 1) * segments + i, (rings.length - 1) * segments + ((i + 1) % segments), center);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(new Float32Array(positions), 3));
  geometry.setAttribute('color', new BufferAttribute(new Float32Array(colors), 3));
  geometry.setIndex(index);
  faceUp(geometry);
  // El anillo de arriba mira hacia arriba, como el prado.
  const normals = geometry.getAttribute('normal');
  for (let i = 0; i < segments * 2; i++) normals.setXYZ(i, 0, 1, 0);
  const bowl = new Mesh(geometry, new MeshLambertMaterial({ vertexColors: true, side: DoubleSide }));
  bowl.renderOrder = BED_ORDER;
  const cap = new Mesh(new CircleGeometry((pond.radius + BANK + 0.2) * 0.9, segments).rotateX(-Math.PI / 2).translate(pond.x, 0, pond.z), capMaterial);
  cap.renderOrder = CAP_ORDER;
  const surface = markRim(new CircleGeometry(pond.radius + 0.1, segments).rotateX(-Math.PI / 2).translate(pond.x, WATER_LEVEL, pond.z));
  const water = new Mesh(surface, pondWater);
  water.renderOrder = WATER_ORDER;
  group.add(cap, bowl, water);
  return group;
}

export function Waters({ doc }: { doc: WorldDoc }) {
  const group = useMemo(() => {
    const g = new Group();
    g.add(buildRiver(doc));
    for (const pond of doc.ponds) if (!pond.shallow) g.add(buildPond(pond));
    return g;
  }, [doc]);
  useEffect(
    () => () =>
      group.traverse((o) => {
        (o as Mesh).geometry?.dispose();
      }),
    [group],
  );
  return <primitive object={group} />;
}
