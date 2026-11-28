import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BufferGeometry,
  Color,
  ConeGeometry,
  CylinderGeometry,
  DoubleSide,
  Float32BufferAttribute,
  IcosahedronGeometry,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  Quaternion,
  ShaderMaterial,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRandom, type Random } from '@shared/random.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import { hasNorth } from '@shared/world/world.ts';
import { outsideDistance, terrainHeight } from '@shared/world/terrain.ts';
import { GARDEN_COLORS } from '../garden/assets';
import type { LiveAtmosphere } from './atmosphere';

/**
 * El horizonte: que el bosque no termine en seco y que a lo lejos haya algo más que una línea recta.
 *
 * - Un bosque de fondo, de árboles simples, desde un poco más allá de donde se puede caminar hasta unos 105 m,
 *   cada vez más ralo. La niebla del mundo lo va fundiendo con el horizonte, como al resto.
 * - Dos cordones de montañas bajas y facetadas, uno más cerca y oscuro y otro más lejos y claro. No usan la niebla
 *   (estarían más allá de ella): se tiñen solos con los colores del cielo de cada momento, así de noche, en el baile
 *   del claro, también se vuelven azules.
 * - Dos franjas de bruma pegadas al suelo: una entre los árboles del fondo y otra al pie de las montañas.
 *
 * Deja libre la vista de cada banco (lo que se ve sentado, como el lago desde el mirador).
 */
type Props = { doc: WorldDoc; atmosphere: LiveAtmosphere };

// Bosque de fondo: desde dónde (más allá del borde caminable) y hasta dónde, y cuántos árboles.
const FOREST_FROM = 3;
const FOREST_DEPTH = 44;
const FOREST_TREES = 460;
// El cono de vista de un banco que queda sin árboles (radianes a cada lado).
const BENCH_VIEW = 0.17;
// Montañas: radio, altura mínima y máxima, cuánto se parecen al color del horizonte (0: oscuras, 1: se pierden).
// Bajas: apenas asoman (unos 4 a 6°), y el resplandor del atardecer se sigue viendo por encima.
const RIDGES = [
  { radius: 235, low: 6, high: 24, haze: 0.48, seed: 'lejos' },
  { radius: 175, low: 3, high: 13, haze: 0.2, seed: 'cerca' },
];
// La bruma: radio, alto y cuánto tapa abajo del todo.
// Cuánto (radianes, a cada lado del norte) queda abierta la bruma con el mapa grande.
const MIST_GAP = 0.95;
// Con el mapa grande, las montañas lejanas se corren hacia atrás al norte (detrás de la montaña de verdad).
const RIDGE_NORTH = 270;
const MISTS = [
  { radius: 92, height: 14, strength: 0.42 },
  { radius: 160, height: 12, strength: 0.7 },
];

export function Horizon({ doc, atmosphere }: Props) {
  const north = hasNorth(doc);
  const forest = useMemo(() => backgroundForest(doc), [doc]);
  const ridges = useMemo(() => RIDGES.map((ridge) => ({ ...ridge, geometry: ridgeGeometry(ridge, createRandom(`montaña:${ridge.seed}`), north) })), [north]);
  const ridgeMaterials = useMemo(() => RIDGES.map((ridge) => ridgeMaterial(ridge.haze)), []);
  const mists = useMemo(() => MISTS.map((mist) => ({ ...mist, material: mistMaterial(mist.strength) })), []);

  useEffect(
    () => () => {
      forest.forEach((mesh) => mesh.dispose());
      ridges.forEach((ridge) => ridge.geometry.dispose());
    },
    [forest, ridges],
  );

  // Los colores del cielo cambian (un evento, el baile del claro): las montañas y la bruma los siguen cada cuadro.
  useFrame(() => {
    const a = atmosphere.current;
    for (const material of ridgeMaterials) {
      material.uniforms.top.value.copy(a.skyTop);
      material.uniforms.horizon.value.copy(a.skyHorizon);
      material.uniforms.glow.value.copy(a.skyGlow);
    }
    for (const { material } of mists) {
      material.uniforms.horizon.value.copy(a.skyHorizon);
      material.uniforms.glow.value.copy(a.skyGlow);
    }
  });

  return (
    <>
      {forest.map((mesh) => (
        <primitive key={mesh.uuid} object={mesh} />
      ))}
      {ridges.map((ridge, i) => (
        <mesh key={ridge.seed} geometry={ridge.geometry} material={ridgeMaterials[i]} renderOrder={-0.5} frustumCulled={false} />
      ))}
      {mists.map((mist) => (
        <mesh key={mist.radius} material={mist.material} position-y={mist.height / 2 - 0.5} renderOrder={1} frustumCulled={false}>
          {/* Con el mapa grande, abierta hacia el norte (las faldas y la montaña pasan por ahí). */}
          <cylinderGeometry args={north ? [mist.radius, mist.radius, mist.height, 48, 1, true, Math.PI + MIST_GAP, Math.PI * 2 - MIST_GAP * 2] : [mist.radius, mist.radius, mist.height, 48, 1, true]} />
        </mesh>
      ))}
    </>
  );
}

// --- El bosque de fondo -------------------------------------------------------------------------------------------

const material = new MeshLambertMaterial({ vertexColors: true, flatShading: true });

function painted(geometry: BufferGeometry, hex: string, random: Random) {
  const shape = geometry.toNonIndexed();
  shape.deleteAttribute('uv');
  const position = shape.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const base = new Color(hex);
  const tone = new Color();
  for (let face = 0; face < position.count / 3; face++) {
    tone.copy(base).multiplyScalar(0.9 + random() * 0.2);
    for (let v = 0; v < 3; v++) tone.toArray(colors, (face * 3 + v) * 3);
  }
  shape.setAttribute('color', new Float32BufferAttribute(colors, 3));
  return shape;
}

// Dos árboles de lejos, de pocos triángulos: un pino de tres pisos y uno redondo. Miden 1 de alto (se escalan).
function farTrees() {
  const random = createRandom('árboles lejanos');
  const pine = mergeGeometries([
    painted(new CylinderGeometry(0.02, 0.03, 0.2, 5).translate(0, 0.1, 0), GARDEN_COLORS.trunk, random),
    painted(new ConeGeometry(0.2, 0.42, 6).translate(0, 0.36, 0), GARDEN_COLORS.pine, random),
    painted(new ConeGeometry(0.16, 0.36, 6).translate(0, 0.6, 0), GARDEN_COLORS.pine, random),
    painted(new ConeGeometry(0.11, 0.3, 6).translate(0, 0.83, 0), GARDEN_COLORS.pineLight, random),
  ])!;
  const round = mergeGeometries([
    painted(new CylinderGeometry(0.025, 0.04, 0.45, 5).translate(0, 0.22, 0), GARDEN_COLORS.trunk, random),
    painted(new IcosahedronGeometry(0.3, 0).scale(1, 0.85, 1).translate(0, 0.68, 0), GARDEN_COLORS.foliageDark, random),
  ])!;
  for (const geometry of [pine, round]) geometry.computeVertexNormals();
  return [pine, round];
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const UP = new Vector3(0, 1, 0);

function backgroundForest(doc: WorldDoc) {
  const random = createRandom('bosque de fondo');
  const from = doc.walkRadius + FOREST_FROM;
  // Lo que se ve desde cada banco queda libre: el cono de su frente.
  const views = (doc.objects.bench ?? []).map((bench) => ({ x: bench.x, z: bench.z, angle: Math.atan2(Math.sin(bench.r), Math.cos(bench.r)) }));
  const blocked = (x: number, z: number) =>
    views.some((view) => {
      const diff = Math.atan2(x - view.x, z - view.z) - view.angle;
      return Math.abs(Math.atan2(Math.sin(diff), Math.cos(diff))) < BENCH_VIEW;
    });

  const north = hasNorth(doc);
  const kinds = farTrees();
  const placed: { x: number; z: number; height: number; r: number }[][] = [[], []];
  let tries = 0;
  const total = north ? FOREST_TREES * 2 : FOREST_TREES;
  while (placed[0].length + placed[1].length < total && tries++ < total * 12) {
    // Más tupido cerca del borde y cada vez más ralo hacia afuera.
    let depth = FOREST_DEPTH * random() ** 1.6;
    let x: number;
    let z: number;
    if (north && random() < 0.55) {
      // Alrededor de las faldas y la montaña: a esa distancia del borde caminable (JU-50).
      x = -230 + random() * 460;
      z = -380 + random() * 300;
      const out = outsideDistance(x, z, doc.walkRadius);
      if (out < FOREST_FROM || out > FOREST_FROM + FOREST_DEPTH * 1.4) continue;
      depth = out - FOREST_FROM;
    } else {
      const angle = random() * Math.PI * 2;
      x = Math.sin(angle) * (from + depth);
      z = Math.cos(angle) * (from + depth);
      if (north && outsideDistance(x, z, doc.walkRadius) < FOREST_FROM) continue;
    }
    if (blocked(x, z)) continue;
    const kind = random() < 0.55 ? 0 : 1;
    // Los de más lejos, un poco más altos: así asoman por encima de los de adelante.
    placed[kind].push({ x, z, height: (kind === 0 ? 8 : 6.5) * (0.75 + random() * 0.55) * (1 + depth / FOREST_DEPTH / 3), r: random() * Math.PI * 2 });
  }
  return kinds.map((geometry, kind) => {
    const trees = placed[kind];
    const mesh = new InstancedMesh(geometry, material, trees.length);
    trees.forEach((tree, i) => {
      matrix.compose(position.set(tree.x, terrainHeight(tree.x, tree.z), tree.z), rotation.setFromAxisAngle(UP, tree.r), scale.set(tree.height, tree.height, tree.height));
      mesh.setMatrixAt(i, matrix);
    });
    mesh.instanceMatrix.needsUpdate = true;
    mesh.computeBoundingSphere();
    // No se pueden tocar ni elegir en el editor.
    mesh.raycast = () => {};
    return mesh;
  });
}

// --- Las montañas -------------------------------------------------------------------------------------------------

// Un cordón entero alrededor: la silueta sale de varias ondas superpuestas (lomas largas y picos más cortos), y cada
// tramo se parte en dos triángulos facetados. `haze` (atributo) vale 1 abajo, en la bruma, y 0 en la cresta.
function ridgeGeometry(ridge: (typeof RIDGES)[number], random: Random, north = false) {
  const segments = 180;
  const waves = [1, 2, 3, 5, 8, 13].map((n, i) => ({ n: n + Math.floor(random() * 3), phase: random() * Math.PI * 2, weight: 1 / (i + 1.2) }));
  const total = waves.reduce((sum, wave) => sum + wave.weight, 0);
  const crest = (angle: number) => {
    const wave = waves.reduce((sum, w) => sum + w.weight * Math.sin(angle * w.n + w.phase), 0) / total;
    return ridge.low + (ridge.high - ridge.low) * (0.5 + 0.5 * wave);
  };
  const positions: number[] = [];
  const hazes: number[] = [];
  const shades: number[] = [];
  // Al norte (cos < 0), más lejos y más altas: asoman detrás de la montaña.
  const back = (angle: number) => (north ? Math.max(0, -Math.cos(angle)) ** 1.5 : 0);
  const point = (angle: number, height: number) => {
    const r = ridge.radius + RIDGE_NORTH * back(angle);
    return [Math.sin(angle) * r, height * (1 + 1.6 * back(angle)), Math.cos(angle) * r];
  };
  // Las alturas de la cresta, con un poco de picado; la última se une con la primera.
  const heights = Array.from({ length: segments }, (_, i) => crest((i / segments) * Math.PI * 2) + (random() - 0.5) * 1.2);
  for (let i = 0; i < segments; i++) {
    const a = (i / segments) * Math.PI * 2;
    const b = ((i + 1) / segments) * Math.PI * 2;
    const ha = heights[i];
    const hb = heights[(i + 1) % segments];
    // Facetado como el resto del mundo: las laderas que suben (mirando al atardecer) más claras, las que bajan más
    // oscuras, como si el sol les diera de costado.
    const slope = (hb - ha) / ((Math.PI * 2 * ridge.radius) / segments);
    const shade = Math.min(1.18, Math.max(0.8, 1 + slope * 0.9));
    for (const [p, haze] of [
      [point(a, -2), 1],
      [point(b, -2), 1],
      [point(b, hb), 0],
      [point(a, -2), 1],
      [point(b, hb), 0],
      [point(a, ha), 0],
    ] as const) {
      positions.push(...p);
      hazes.push(haze);
      shades.push(shade);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('haze', new Float32BufferAttribute(hazes, 1));
  geometry.setAttribute('shade', new Float32BufferAttribute(shades, 1));
  return geometry;
}

// Las montañas: entre el violeta de arriba del cielo y el rosa del horizonte, más perdidas en la bruma hacia abajo.
// Sale por el mismo mapeo de tonos y paso a sRGB que el cielo, para que los colores coincidan.
function ridgeMaterial(haze: number) {
  return new ShaderMaterial({
    side: DoubleSide,
    uniforms: { top: { value: new Color() }, horizon: { value: new Color() }, glow: { value: new Color() } },
    vertexShader: /* glsl */ `
      attribute float haze;
      attribute float shade;
      varying float vHaze;
      varying float vShade;
      void main() {
        vHaze = haze;
        vShade = shade;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 glow;
      varying float vHaze;
      varying float vShade;
      void main() {
        vec3 rock = mix(top, horizon, ${haze.toFixed(3)}) * vShade;
        // Un borde tibio en las crestas, del último sol, y abajo la bruma del color del horizonte.
        rock = mix(rock, glow, 0.14 * smoothstep(0.35, 0.0, vHaze));
        vec3 color = mix(rock, horizon, smoothstep(0.3, 1.0, vHaze) * 0.85);
        // Desde lo alto (la cumbre, JU-50) quedan por debajo de la vista: se pierden en la bruma, como un mar de niebla.
        color = mix(color, horizon, smoothstep(14.0, 40.0, cameraPosition.y) * 0.92);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// --- La bruma -------------------------------------------------------------------------------------------------------

// Una franja de bruma alrededor, del color del horizonte con un poco del resplandor, que se desvanece hacia arriba.
// Desde muy alto (la cámara del editor) desaparece, para no verse como un anillo.
function mistMaterial(strength: number) {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { horizon: { value: new Color() }, glow: { value: new Color() } },
    vertexShader: /* glsl */ `
      varying float vUp;
      void main() {
        vUp = uv.y;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 horizon;
      uniform vec3 glow;
      varying float vUp;
      void main() {
        float alpha = pow(1.0 - vUp, 1.8) * ${strength.toFixed(3)} * (1.0 - smoothstep(12.0, 40.0, cameraPosition.y));
        gl_FragColor = vec4(mix(horizon, glow, 0.12), alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}
