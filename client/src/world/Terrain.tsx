import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { BufferGeometry, Color, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial } from 'three';
import { createRandom } from '@shared/random.ts';
import { CRAG, LAKE, LAKE_LEVEL, TERRAIN_COLS, TERRAIN_MIN_X, TERRAIN_MIN_Z, TERRAIN_ROWS, TERRAIN_STEP, gridHeight } from '@shared/world/terrain.ts';
import { GARDEN_COLORS } from '../garden/assets';
import { groundTone } from './groundTone';
import type { LiveAtmosphere } from './atmosphere';

/**
 * El suelo con su relieve (JU-52, shared/src/world/terrain.ts): la misma cuadrícula y los mismos triángulos que usa
 * `terrainHeight`, así los pies y las cosas quedan justo encima. En parcelas de TILE cuadros, cada una su dibujo: las
 * que quedan más allá de la niebla no se dibujan, salvo las altas (la montaña se ve de lejos).
 *
 * Los colores: el prado de siempre en el bosque; en las faldas, más claro y florido; la montaña, cada vez más pasto
 * seco y roca hacia arriba y en lo empinado; la orilla del lago, de barro y arena.
 */
const TILE = 24;
// Lo alto no se pierde del todo en la niebla: hasta la mitad, como las montañas del horizonte.
const HIGH_HAZE = 0.5;

export const terrainMaterial = new MeshLambertMaterial({ vertexColors: true });
terrainMaterial.onBeforeCompile = (shader) => {
  shader.vertexShader = shader.vertexShader
    .replace('#include <common>', '#include <common>\nvarying float vTerrainY;')
    .replace('#include <fog_vertex>', '#include <fog_vertex>\nvTerrainY = (modelMatrix * vec4(transformed, 1.0)).y;');
  shader.fragmentShader = shader.fragmentShader
    .replace('#include <common>', '#include <common>\nvarying float vTerrainY;')
    .replace(
      '#include <fog_fragment>',
      `#ifdef USE_FOG
        float fogFactor = smoothstep(fogNear, fogFar, vFogDepth) * (1.0 - ${HIGH_HAZE.toFixed(2)} * smoothstep(4.0, 30.0, vTerrainY));
        gl_FragColor.rgb = mix(gl_FragColor.rgb, fogColor, fogFactor);
      #endif`,
    );
};
terrainMaterial.customProgramCacheKey = () => 'terrain-high-haze';

const meadowBright = new Color(GARDEN_COLORS.meadowLight).lerp(new Color('#9cc46f'), 0.35);
const dryGrass = new Color('#9a9a62');
const rock = new Color('#8a8580');
const rockDark = new Color('#6c6762');
const mud = new Color('#7a6150');
const sand = new Color('#b9a37f');

const smoothstep = (a: number, b: number, v: number) => {
  const t = Math.max(0, Math.min(1, (v - a) / (b - a)));
  return t * t * (3 - 2 * t);
};

// El color de una cara: dónde está, qué tan alta y qué tan empinada.
function faceTone(x: number, z: number, y: number, steep: number, out: Color) {
  groundTone(x, z, out);
  if (z > -92) return out;
  // Las faldas: un prado más claro.
  out.lerp(meadowBright, 0.35 * smoothstep(-95, -140, z));
  // Hacia arriba, pasto seco; arriba de todo, un poco de roca.
  out.lerp(dryGrass, 0.55 * smoothstep(14, 34, y));
  // Lo empinado (y la peña de la cascada), roca.
  const crag = Math.hypot(x - CRAG.x, z - CRAG.z) < CRAG.r + 1.5 ? 1 : 0;
  out.lerp(steep > 0.9 || crag ? rockDark : rock, Math.max(crag * 0.9, smoothstep(0.55, 1.1, steep)));
  // La orilla del lago: barro junto al agua y una franja de arena.
  const e = Math.hypot((x - LAKE.x) / LAKE.rx, (z - LAKE.z) / LAKE.rz);
  if (e < 1.35) out.lerp(y < LAKE_LEVEL + 0.15 ? mud : sand, y < LAKE_LEVEL + 0.15 ? 0.85 : 0.6 * smoothstep(1.35, 1.05, e));
  return out;
}

function tileGeometry(ti: number, tj: number) {
  const random = createRandom(`suelo:${ti},${tj}`);
  const positions: number[] = [];
  const colors: number[] = [];
  const tone = new Color();
  let high = 0;
  const vertex = (i: number, j: number) => [TERRAIN_MIN_X + i * TERRAIN_STEP, gridHeight(i, j), TERRAIN_MIN_Z + j * TERRAIN_STEP] as const;
  const face = (a: readonly number[], b: readonly number[], c: readonly number[]) => {
    const x = (a[0] + b[0] + c[0]) / 3;
    const y = (a[1] + b[1] + c[1]) / 3;
    const z = (a[2] + b[2] + c[2]) / 3;
    const steep = (Math.max(a[1], b[1], c[1]) - Math.min(a[1], b[1], c[1])) / TERRAIN_STEP;
    faceTone(x, z, y, steep, tone).multiplyScalar(0.94 + random() * 0.12);
    for (const v of [a, b, c]) {
      positions.push(v[0], v[1], v[2]);
      colors.push(tone.r, tone.g, tone.b);
      high = Math.max(high, v[1]);
    }
  };
  for (let j = tj; j < Math.min(TERRAIN_ROWS, tj + TILE); j++) {
    for (let i = ti; i < Math.min(TERRAIN_COLS, ti + TILE); i++) {
      // Los mismos dos triángulos que terrainHeight: la diagonal va de (i+1, j) a (i, j+1). Hacia arriba.
      const a = vertex(i, j);
      const b = vertex(i + 1, j);
      const c = vertex(i, j + 1);
      const d = vertex(i + 1, j + 1);
      face(a, c, b);
      face(b, c, d);
    }
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, high };
}

export function Terrain({ atmosphere, cull, renderOrder }: { atmosphere: LiveAtmosphere; cull: boolean; renderOrder: number }) {
  const group = useMemo(() => {
    const g = new Group();
    for (let tj = 0; tj < TERRAIN_ROWS; tj += TILE) {
      for (let ti = 0; ti < TERRAIN_COLS; ti += TILE) {
        const { geometry, high } = tileGeometry(ti, tj);
        const mesh = new Mesh(geometry, terrainMaterial);
        mesh.renderOrder = renderOrder;
        mesh.userData.high = high;
        mesh.raycast = () => {};
        g.add(mesh);
      }
    }
    return g;
  }, [renderOrder]);
  useEffect(() => () => group.children.forEach((mesh) => (mesh as Mesh).geometry.dispose()), [group]);
  // Las parcelas bajas más allá de la niebla no se dibujan (las altas sí: la montaña se ve desde el bosque).
  useFrame(({ camera }) => {
    if (!cull) return;
    const far = atmosphere.current.fogFar;
    for (const mesh of group.children as Mesh[]) {
      const sphere = mesh.geometry.boundingSphere!;
      const d = Math.hypot(camera.position.x - sphere.center.x, camera.position.z - sphere.center.z) - sphere.radius;
      mesh.visible = d < far || mesh.userData.high > 6;
    }
  });
  return <primitive object={group} />;
}
