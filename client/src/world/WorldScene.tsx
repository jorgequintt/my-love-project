import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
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
  MeshBasicMaterial,
  MeshLambertMaterial,
  MeshPhongMaterial,
  PlaneGeometry,
  PointLight,
  Quaternion,
  Sprite,
  SpriteMaterial,
  Vector3,
  type Material,
} from 'three';
import { GARDEN_RADIUS } from '@shared/garden.ts';
import { createRandom, type Random } from '@shared/random.ts';
import { ASSET_ELEVATION, ASSET_TYPES, VARIANTS } from '@shared/world/catalog.ts';
import type { AssetType, Item, Path, Pond, WorldDoc } from '@shared/world/types.ts';
import type { Vec2 } from '@shared/simulation.ts';
import { SkyAndLights } from '../experience/BaseScene';
import { GARDEN_COLORS } from '../garden/assets';
import { PALETTE } from '../ui/theme';
import type { LiveAtmosphere } from './atmosphere';
import { assetGeometry, BUILDERS } from './builders';
import { FountainWater } from './FountainWater';
import { Horizon } from './Horizon';

const UP = new Vector3(0, 1, 0);

// Materiales compartidos por todas las capas: nunca se descartan.
const solid = new MeshLambertMaterial({ vertexColors: true });
// Hojas de pasto, juncos y nenúfares son planos: se ven de los dos lados.
const thin = new MeshLambertMaterial({ vertexColors: true, side: DoubleSide });
// El sendero y la orilla se dibujan apenas por encima del suelo sin pelear con él.
const decal = new MeshLambertMaterial({ vertexColors: true, polygonOffset: true, polygonOffsetFactor: -2, polygonOffsetUnits: -2 });
const mud = new MeshLambertMaterial({ color: GARDEN_COLORS.mud, polygonOffset: true, polygonOffsetFactor: -1, polygonOffsetUnits: -1 });
const water = new MeshPhongMaterial({ color: GARDEN_COLORS.water, specular: new Color(PALETTE.rose), shininess: 40, flatShading: true });
// Las luces de los farolitos no reciben iluminación: brillan con el color de la vela, con un halo suave.
const glow = new MeshBasicMaterial({ color: PALETTE.candle });
let halo: SpriteMaterial | null = null;
const haloMaterial = () =>
  (halo ??= new SpriteMaterial({ map: haloTexture(), color: PALETTE.candle, blending: AdditiveBlending, depthWrite: false, transparent: true, opacity: 0.7 }));
// Las geometrías que brillan también se comparten entre todas las copias.
const glowCache = new Map<string, BufferGeometry>();
function glowGeometry(type: AssetType, build: () => BufferGeometry) {
  let geometry = glowCache.get(type);
  if (!geometry) {
    geometry = build();
    glowCache.set(type, geometry);
  }
  return geometry;
}

// Datos que el editor usa para saber qué objeto hay bajo el puntero.
export type LayerData = { type: AssetType; ids: string[] };

/**
 * El mundo dibujado a partir de su documento: cielo, suelo, senderos, estanques y cada tipo de asset.
 * Cada capa se reconstruye solo cuando cambia su parte del documento, así el editor responde al instante.
 */
export function WorldScene({ doc, atmosphere }: { doc: WorldDoc; atmosphere: LiveAtmosphere }) {
  return (
    <>
      <SkyAndLights atmosphere={atmosphere} />
      <Ground />
      <Horizon doc={doc} atmosphere={atmosphere} />
      {doc.objects['grand-fountain'] && <FountainWater items={doc.objects['grand-fountain']} atmosphere={atmosphere} />}
      <BenchLights doc={doc} atmosphere={atmosphere} />
      {doc.paths.map((path) => (
        <PathMesh key={path.id} path={path} />
      ))}
      {doc.ponds.map((pond) => (
        <PondMesh key={pond.id} pond={pond} />
      ))}
      {ASSET_TYPES.map((type) => {
        const items = doc.objects[type];
        return items && items.length > 0 ? <AssetLayer key={type} type={type} items={items} /> : null;
      })}
    </>
  );
}

// Los faroles de papel junto a un banco alumbran de verdad, con luz de vela: sentados ahí no quedan a oscuras.
// Más fuertes de noche. Siempre encendidas (prender o apagar una luz hace que el teléfono recompile los materiales).
const BENCH_LANTERN_REACH = 2.4;
function BenchLights({ doc, atmosphere }: { doc: WorldDoc; atmosphere: LiveAtmosphere }) {
  const lanterns = useMemo(() => {
    const benches = doc.objects.bench ?? [];
    return (doc.objects['paper-lantern'] ?? []).filter((lantern) => benches.some((bench) => Math.hypot(bench.x - lantern.x, bench.z - lantern.z) < BENCH_LANTERN_REACH));
  }, [doc]);
  const lights = useRef<(PointLight | null)[]>([]);
  useFrame(() => {
    const intensity = 1.2 + 3.3 * atmosphere.nightAmount;
    for (const light of lights.current) if (light) light.intensity = intensity;
  });
  return (
    <>
      {lanterns.map((lantern, i) => (
        <pointLight
          key={lantern.id}
          ref={(light) => {
            lights.current[i] = light;
          }}
          color={PALETTE.candle}
          intensity={1.2}
          distance={6}
          decay={1.5}
          position={[lantern.x, 1.3 * lantern.s, lantern.z]}
        />
      ))}
    </>
  );
}

function Ground() {
  const geometry = useMemo(() => groundGeometry(createRandom('suelo')), []);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={solid} />;
}

function PathMesh({ path }: { path: Path }) {
  const geometry = useMemo(() => pathGeometry(path.points, path.width, createRandom(`sendero:${path.id}`)), [path]);
  useEffect(() => () => geometry?.dispose(), [geometry]);
  return geometry ? <mesh geometry={geometry} material={decal} /> : null;
}

// Estanque: orilla de barro y agua quieta que devuelve un brillo rosado del cielo.
function PondMesh({ pond }: { pond: Pond }) {
  const [shore, surface] = useMemo(() => {
    const random = createRandom(`estanque:${pond.id}`);
    return [irregularDisc(pond, pond.radius + 0.7, 0.015, random), irregularDisc(pond, pond.radius, 0.03, random)];
  }, [pond]);
  useEffect(
    () => () => {
      shore.dispose();
      surface.dispose();
    },
    [shore, surface],
  );
  return (
    <>
      <mesh geometry={shore} material={mud} />
      <mesh geometry={surface} material={water} />
    </>
  );
}

function AssetLayer({ type, items }: { type: AssetType; items: Item[] }) {
  const group = useMemo(() => buildLayer(type, items), [type, items]);
  useEffect(
    () => () => {
      // Las geometrías de los assets se comparten; solo se liberan las instancias.
      group.traverse((object) => {
        if (object instanceof InstancedMesh) object.dispose();
      });
    },
    [group],
  );
  return <primitive object={group} />;
}

function buildLayer(type: AssetType, items: Item[]) {
  const group = new Group();
  const material = BUILDERS[type].thin ? thin : solid;
  const y = ASSET_ELEVATION[type] ?? 0;
  for (let variant = 0; variant < VARIANTS; variant++) {
    const subset = items.filter((item) => item.v % VARIANTS === variant);
    const mesh = instanced(assetGeometry(type, variant), material, subset, y, true);
    if (mesh) {
      mesh.userData = { type, ids: subset.map((item) => item.id) } satisfies LayerData;
      group.add(mesh);
    }
  }
  // Lo que brilla (faroles, guirnaldas, velas): una capa sin iluminación y un halo suave por cada luz.
  const builder = BUILDERS[type];
  if (builder.glow) {
    const lights = instanced(glowGeometry(type, builder.glow), glow, items, 0, false);
    if (lights) {
      lights.userData = { type, ids: items.map((item) => item.id) } satisfies LayerData;
      group.add(lights);
    }
    for (const item of items) {
      for (const [hx, hy, hz] of builder.halos?.() ?? []) {
        const sprite = new Sprite(haloMaterial());
        const cos = Math.cos(item.r);
        const sin = Math.sin(item.r);
        sprite.position.set(item.x + (hx * cos + hz * sin) * item.s, hy * item.s, item.z + (-hx * sin + hz * cos) * item.s);
        sprite.scale.setScalar(1.5 * item.s);
        sprite.raycast = () => {};
        group.add(sprite);
      }
    }
  }
  return group;
}

const matrix = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const tone = new Color();

function instanced(geometry: BufferGeometry, material: Material, items: Item[], y: number, tint: boolean) {
  if (items.length === 0) return null;
  const mesh = new InstancedMesh(geometry, material, items.length);
  items.forEach((item, i) => {
    matrix.compose(position.set(item.x, y, item.z), rotation.setFromAxisAngle(UP, item.r), scale.setScalar(item.s));
    mesh.setMatrixAt(i, matrix);
    // Pequeñas diferencias de tono entre copias, para que no se vean clonadas. Derivadas del id: estables al editar.
    if (tint) mesh.setColorAt(i, tone.setScalar(0.88 + 0.2 * hashUnit(item.id)));
  });
  mesh.instanceMatrix.needsUpdate = true;
  // Las copias están repartidas por todo el jardín: se calcula la esfera que las contiene a todas.
  mesh.computeBoundingSphere();
  return mesh;
}

function hashUnit(text: string) {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i++) hash = Math.imul(hash ^ text.charCodeAt(i), 16777619);
  return ((hash >>> 0) % 1000) / 1000;
}

function irregularDisc(pond: Pond, radius: number, y: number, random: Random) {
  const geometry = new CircleGeometry(radius, 18).rotateX(-Math.PI / 2);
  const attribute = geometry.getAttribute('position');
  for (let i = 1; i < attribute.count; i++) {
    const wobble = 0.9 + random() * 0.18;
    attribute.setXYZ(i, attribute.getX(i) * wobble, y, attribute.getZ(i) * wobble);
  }
  geometry.translate(pond.x, 0, pond.z);
  return geometry;
}

// Prado facetado: triángulos de verdes apagados, con manchas amplias para que no se vea uniforme.
// Llega hasta el pie de las montañas del horizonte (Horizon), que la niebla ya funde con el cielo.
function groundGeometry(random: Random) {
  const size = (GARDEN_RADIUS + 210) * 2;
  const geometry = new PlaneGeometry(size, size, 96, 96).rotateX(-Math.PI / 2).toNonIndexed();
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
function pathGeometry(points: Vec2[], width: number, random: Random) {
  if (points.length < 2) return null;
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
    const half = (width / 2) * (0.35 + 0.65 * ends);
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
