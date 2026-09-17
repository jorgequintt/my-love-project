import { useEffect, useMemo } from 'react';
import {
  AdditiveBlending,
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  CircleGeometry,
  Color,
  DoubleSide,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  Mesh,
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
} from 'three';
import { GARDEN_RADIUS, getGardenLayout, type GardenLayout, type Placement } from '@shared/garden.ts';
import { createRandom, type Random } from '@shared/random.ts';
import type { Vec2 } from '@shared/simulation.ts';
import { SkyAndLights } from '../experience/BaseScene';
import { PALETTE } from '../ui/theme';
import {
  bench,
  blossomTree,
  bush,
  flower,
  GARDEN_COLORS,
  grassTuft,
  LANTERN_LIGHT_HEIGHT,
  lanternLight,
  lanternPost,
  lilyPad,
  pineTree,
  reeds,
  rock,
  roundTree,
} from './assets';

const VARIANTS = 3;
const UP = new Vector3(0, 1, 0);
const PATH_WIDTH = 1.4;

// El jardín: cielo y luces del crepúsculo, suelo, sendero, estanque y todos los assets colocados con instancias.
export function GardenScene() {
  const garden = useMemo(() => buildGarden(getGardenLayout()), []);
  useEffect(() => () => disposeGroup(garden), [garden]);

  return (
    <>
      <SkyAndLights fogNear={18} fogFar={80} />
      <primitive object={garden} />
    </>
  );
}

function buildGarden(layout: GardenLayout) {
  const random = createRandom('jardin-assets');
  const group = new Group();
  group.name = 'Jardin';

  const solid = new MeshLambertMaterial({ vertexColors: true });
  // Hojas de pasto, juncos y nenúfares son planos: se ven de los dos lados.
  const thin = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
  // El sendero se dibuja apenas por encima del suelo sin pelear con él.
  const decal = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });

  group.add(new Mesh(groundGeometry(random), solid));
  group.add(new Mesh(pathGeometry(layout.path, random), decal));
  group.add(new Mesh(pathGeometry(layout.pondPath, random), decal));
  group.add(...pond(layout, random));

  // Cada asset tiene tres variantes; cada variante es un InstancedMesh con todas sus copias.
  const variants = (build: (random: Random) => BufferGeometry) => Array.from({ length: VARIANTS }, () => build(random));
  const place = <T extends Placement>(geometries: BufferGeometry[], material: Material, items: T[], y = 0) => {
    geometries.forEach((geometry, variant) => {
      const mesh = instanced(geometry, material, items.filter((item) => item.variant === variant), random, y);
      if (mesh) group.add(mesh);
    });
  };

  place(variants(roundTree), solid, layout.trees.filter((t) => t.kind === 'round'));
  place(variants(pineTree), solid, layout.trees.filter((t) => t.kind === 'pine'));
  place(variants(blossomTree), solid, layout.trees.filter((t) => t.kind === 'blossom'));
  place(variants((r) => bush(r, false)), solid, layout.bushes.filter((b) => !b.flowering));
  place(variants((r) => bush(r, true)), solid, layout.bushes.filter((b) => b.flowering));
  place(variants(rock), solid, layout.rocks);
  place(variants(grassTuft), thin, layout.grass);
  place(variants(reeds), thin, layout.reeds);
  place([lilyPad(random, false), lilyPad(random, false), lilyPad(random, true)], thin, layout.lilies, 0.02);
  for (const color of ['rose', 'candle', 'pink', 'lavender', 'wine'] as const) {
    place(variants((r) => flower(r, color)), thin, layout.flowers.filter((f) => f.color === color));
  }
  place([bench(random)], solid, layout.benches);
  place([lanternPost(random)], solid, layout.lanterns);

  // Las luces de los farolitos no reciben iluminación: brillan con el color de la vela, con un halo suave.
  const glow = new MeshBasicMaterial({ color: PALETTE.candle });
  const lights = instanced(lanternLight(), glow, layout.lanterns, random, 0, false);
  if (lights) group.add(lights);
  const halo = new SpriteMaterial({ map: haloTexture(), color: PALETTE.candle, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.55 });
  for (const lantern of layout.lanterns) {
    const sprite = new Sprite(halo);
    sprite.position.set(lantern.x, LANTERN_LIGHT_HEIGHT, lantern.z);
    sprite.scale.setScalar(1.3);
    group.add(sprite);
  }

  return group;
}

function instanced(geometry: BufferGeometry, material: Material, items: Placement[], random: Random, y = 0, tint = true) {
  if (items.length === 0) return null;
  const mesh = new InstancedMesh(geometry, material, items.length);
  const matrix = new Matrix4();
  const position = new Vector3();
  const rotation = new Quaternion();
  const scale = new Vector3();
  const color = new Color();
  items.forEach((item, i) => {
    matrix.compose(position.set(item.x, y, item.z), rotation.setFromAxisAngle(UP, item.spin), scale.setScalar(item.scale));
    mesh.setMatrixAt(i, matrix);
    // Pequeñas diferencias de tono entre copias, para que no se vean clonadas.
    if (tint) mesh.setColorAt(i, color.setScalar(0.88 + random() * 0.2));
  });
  mesh.instanceMatrix.needsUpdate = true;
  // Las copias están repartidas por todo el jardín: se calcula la esfera que las contiene a todas.
  mesh.computeBoundingSphere();
  return mesh;
}

// Prado facetado: triángulos de verdes apagados, con manchas amplias para que no se vea uniforme.
function groundGeometry(random: Random) {
  const size = (GARDEN_RADIUS + 70) * 2;
  const geometry = new PlaneGeometry(size, size, 44, 44).rotateX(-Math.PI / 2).toNonIndexed();
  geometry.deleteAttribute('uv');
  geometry.deleteAttribute('normal');
  const position = geometry.getAttribute('position');
  const colors = new Float32Array(position.count * 3);
  const a = new Color(GARDEN_COLORS.meadow);
  const b = new Color(GARDEN_COLORS.meadowLight);
  const c = new Color(GARDEN_COLORS.meadowViolet);
  const tone = new Color();
  for (let face = 0; face < position.count / 3; face++) {
    const x = position.getX(face * 3);
    const z = position.getZ(face * 3);
    const patch = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.09) * 2) * Math.cos(z * 0.11 - x * 0.05);
    tone.copy(a).lerp(b, patch).lerp(c, Math.max(0, Math.sin(x * 0.05 + z * 0.07)) * 0.5);
    tone.multiplyScalar(0.94 + random() * 0.12);
    for (let v = 0; v < 3; v++) tone.toArray(colors, (face * 3 + v) * 3);
  }
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  return geometry;
}

// Sendero de tierra: una cinta que sigue una curva suave, con bordes irregulares.
function pathGeometry(points: Vec2[], random: Random) {
  const curve = new CatmullRomCurve3(points.map((p) => new Vector3(p.x, 0.02, p.z)));
  const samples = Math.max(8, Math.round(curve.getLength() / 0.7));
  const left: Vector3[] = [];
  const right: Vector3[] = [];
  for (let i = 0; i <= samples; i++) {
    const t = i / samples;
    const at = curve.getPointAt(t);
    const tangent = curve.getTangentAt(t);
    const side = new Vector3(-tangent.z, 0, tangent.x).normalize();
    // Se angosta en las puntas para fundirse con el pasto.
    const ends = Math.min(1, t * 8, (1 - t) * 8);
    const half = (PATH_WIDTH / 2) * (0.35 + 0.65 * ends);
    left.push(at.clone().addScaledVector(side, half * (0.85 + random() * 0.3)));
    right.push(at.clone().addScaledVector(side, -half * (0.85 + random() * 0.3)));
  }
  const positions: number[] = [];
  const colors: number[] = [];
  const base = new Color(GARDEN_COLORS.dirt);
  const tone = new Color();
  const triangle = (...vertices: Vector3[]) => {
    tone.copy(base).multiplyScalar(0.9 + random() * 0.2);
    for (const v of vertices) {
      positions.push(v.x, v.y, v.z);
      colors.push(tone.r, tone.g, tone.b);
    }
  };
  for (let i = 0; i < samples; i++) {
    triangle(left[i], right[i], right[i + 1]);
    triangle(left[i], right[i + 1], left[i + 1]);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new Float32BufferAttribute(colors, 3));
  geometry.computeVertexNormals();
  // La cinta se construyó en ambos sentidos según la curva: se asegura que mire hacia arriba.
  const normal = geometry.getAttribute('normal');
  if (normal.getY(0) < 0) {
    for (let i = 0; i < positions.length / 9; i++) {
      for (const attribute of [geometry.getAttribute('position'), geometry.getAttribute('color')]) {
        const a = [attribute.getX(i * 3 + 1), attribute.getY(i * 3 + 1), attribute.getZ(i * 3 + 1)];
        attribute.setXYZ(i * 3 + 1, attribute.getX(i * 3 + 2), attribute.getY(i * 3 + 2), attribute.getZ(i * 3 + 2));
        attribute.setXYZ(i * 3 + 2, a[0], a[1], a[2]);
      }
    }
    geometry.computeVertexNormals();
  }
  return geometry;
}

// Estanque: orilla de barro y agua quieta que devuelve un brillo rosado del cielo.
function pond(layout: GardenLayout, random: Random) {
  const { x, z, radius } = layout.pond;
  const irregular = (r: number, segments: number, y: number) => {
    const geometry = new CircleGeometry(r, segments).rotateX(-Math.PI / 2);
    const position = geometry.getAttribute('position');
    for (let i = 1; i < position.count; i++) {
      const wobble = 0.9 + random() * 0.18;
      position.setXYZ(i, position.getX(i) * wobble, y, position.getZ(i) * wobble);
    }
    geometry.translate(x, 0, z);
    return geometry;
  };
  const mud = new Mesh(irregular(radius + 0.7, 18, 0.015), new MeshLambertMaterial({ color: GARDEN_COLORS.mud, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 }));
  const water = new Mesh(irregular(radius, 18, 0.03), new MeshPhongMaterial({ color: GARDEN_COLORS.water, specular: new Color(PALETTE.rose), shininess: 40, flatShading: true }));
  return [mud, water];
}

function haloTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 64;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(32, 32, 0, 32, 32, 32);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.35, 'rgba(255,255,255,0.35)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 64, 64);
  return new CanvasTexture(canvas);
}

function disposeGroup(group: Group) {
  group.traverse((object) => {
    const mesh = object as Mesh;
    mesh.geometry?.dispose();
    const material = mesh.material as Material | Material[] | undefined;
    for (const m of Array.isArray(material) ? material : material ? [material] : []) m.dispose();
  });
}
