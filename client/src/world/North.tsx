import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  BackSide,
  BufferAttribute,
  BufferGeometry,
  CircleGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  DodecahedronGeometry,
  Float32BufferAttribute,
  Group,
  IcosahedronGeometry,
  Mesh,
  MeshLambertMaterial,
  ShaderMaterial,
  UniformsLib,
  UniformsUtils,
  Vector3,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { CAVE, CAVE_DOOR_YAW, CAVE_FLOOR, FALLS, LAKE, LAKE_LEVEL, SUMMIT, SUMMIT_HEIGHT, terrainHeight } from '@shared/world/terrain.ts';
import { bake, piece, place } from '../garden/assets';
import { markRim, pondWater } from './PondWater';
import { occluderFade } from './WorldScene';

/**
 * Lo del norte que no son cosas del editor (JU-50a): el agua del lago, la cascada que baja de la peña, la cueva de la
 * ladera (oscura por dentro; con alguien adentro, su techo no se dibuja) y el montoncito de piedras de la cumbre.
 */
const rockMaterial = new MeshLambertMaterial({ vertexColors: true });
const caveInside = new MeshLambertMaterial({ vertexColors: true, side: BackSide });

// La cascada: vetas blancas que caen rápido sobre agua clara, con espuma abajo.
const fallsMaterial = new ShaderMaterial({
  fog: true,
  side: DoubleSide,
  transparent: true,
  depthWrite: false,
  uniforms: UniformsUtils.merge([UniformsLib.fog, { time: { value: 0 }, night: { value: 0 } }]),
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    #include <fog_pars_vertex>
    void main() {
      vUv = uv;
      vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float time;
    uniform float night;
    varying vec2 vUv;
    #include <fog_pars_fragment>
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    void main() {
      float across = abs(vUv.x - 0.5) * 2.0;
      float fall = vUv.y * 0.5 + time * 2.6;
      float streak = noise(vec2(vUv.x * 18.0, fall * 1.3));
      vec3 water = mix(vec3(0.42, 0.62, 0.6), vec3(0.92, 0.96, 0.95), smoothstep(0.35, 0.85, streak));
      water = mix(water, water * vec3(0.3, 0.34, 0.42), night * 0.85);
      float alpha = (0.78 + 0.22 * streak) * (1.0 - smoothstep(0.7, 1.0, across));
      gl_FragColor = vec4(water, alpha);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
});
// La espuma al pie: un disco que late.
const splashMaterial = new ShaderMaterial({
  transparent: true,
  depthWrite: false,
  uniforms: { time: { value: 0 }, night: { value: 0 } },
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    void main() { vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }
  `,
  fragmentShader: /* glsl */ `
    uniform float time;
    uniform float night;
    varying vec2 vUv;
    void main() {
      float r = length(vUv - 0.5) * 2.0;
      float ring = smoothstep(1.0, 0.2, r) * (0.55 + 0.45 * sin(time * 5.0 - r * 9.0));
      gl_FragColor = vec4(mix(vec3(0.95), vec3(0.35, 0.4, 0.48), night * 0.8), ring * 0.7);
    }
  `,
});

/** Una cinta que baja por la ladera de la peña hasta el lago, pegada al relieve. */
function fallsGeometry() {
  const steps = 18;
  const top = FALLS.top;
  const bottom = FALLS.bottom;
  const dx = bottom.x - top.x;
  const dz = bottom.z - top.z;
  const length = Math.hypot(dx, dz);
  const sx = -dz / length;
  const sz = dx / length;
  const positions: number[] = [];
  const uvs: number[] = [];
  let travelled = 0;
  let last: Vector3 | null = null;
  for (let i = 0; i <= steps; i++) {
    const t = i / steps;
    const x = top.x + dx * t;
    const z = top.z + dz * t;
    const y = Math.max(LAKE_LEVEL + 0.02, terrainHeight(x, z) + 0.18);
    const at = new Vector3(x, y, z);
    if (last) travelled += at.distanceTo(last);
    last = at;
    // Se abre un poco al caer.
    const half = 1.1 + t * 0.9;
    positions.push(x + sx * half, y, z + sz * half, x - sx * half, y, z - sz * half);
    uvs.push(0, travelled, 1, travelled);
  }
  const index: number[] = [];
  for (let i = 0; i < steps; i++) {
    const a = i * 2;
    index.push(a, a + 2, a + 1, a + 1, a + 2, a + 3);
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new Float32BufferAttribute(uvs, 2));
  geometry.setIndex(index);
  geometry.computeBoundingSphere();
  return geometry;
}

/** La cueva: una cúpula de roca con la entrada hacia el sendero, y por dentro oscura. El techo, aparte. */
function caveGeometry() {
  const random = createRandom('cueva');
  const radius = CAVE.r + 1;
  const dome = new IcosahedronGeometry(radius, 2).toNonIndexed();
  const position = dome.getAttribute('position');
  // Rugosa, achatada y hundida un poco en el piso.
  const bumps = new Map<string, number>();
  for (let i = 0; i < position.count; i++) {
    const key = `${position.getX(i).toFixed(2)},${position.getY(i).toFixed(2)},${position.getZ(i).toFixed(2)}`;
    let k = bumps.get(key);
    if (k === undefined) bumps.set(key, (k = 0.88 + random() * 0.24));
    position.setXYZ(i, position.getX(i) * k, position.getY(i) * k * 0.62 - 0.4, position.getZ(i) * k);
  }
  // Se quitan los triángulos bajo el piso y los de la entrada (un arco hacia la puerta).
  const keep = (a: Vector3, b: Vector3, c: Vector3, roof: boolean) => {
    const center = a.clone().add(b).add(c).divideScalar(3);
    if (center.y < -0.2) return false;
    const angle = Math.atan2(center.x, center.z) - CAVE_DOOR_YAW;
    const off = Math.abs(Math.atan2(Math.sin(angle), Math.cos(angle)));
    if (off < CAVE.door * 0.8 && center.y < 2.3) return false;
    return roof ? center.y > 1.6 : center.y <= 1.6;
  };
  const split = (roof: boolean) => {
    const out: number[] = [];
    const a = new Vector3();
    const b = new Vector3();
    const c = new Vector3();
    for (let i = 0; i < position.count; i += 3) {
      a.fromBufferAttribute(position, i);
      b.fromBufferAttribute(position, i + 1);
      c.fromBufferAttribute(position, i + 2);
      if (keep(a, b, c, roof)) out.push(a.x, a.y, a.z, b.x, b.y, b.z, c.x, c.y, c.z);
    }
    const g = new BufferGeometry();
    g.setAttribute('position', new BufferAttribute(new Float32Array(out), 3));
    return g;
  };
  const tint = (g: BufferGeometry, hex: string, vary: number) => piece(g, hex, random, { vary });
  const walls = split(false);
  const roof = split(true);
  return {
    outside: bake([tint(walls.clone(), '#837b74', 0.1)]),
    roof: bake([tint(roof.clone(), '#8a827a', 0.1)]),
    inside: bake([tint(walls, '#2c2630', 0.08)]),
    insideRoof: bake([tint(roof, '#251f2a', 0.08)]),
    floor: bake([tint(new CircleGeometry(CAVE.r + 0.2, 14).rotateX(-Math.PI / 2).translate(0, 0.03, 0), '#3a3236', 0.08)]),
  };
}

/** El montoncito de piedras de la cumbre, con una banderita. */
function cairnGeometry() {
  const random = createRandom('cumbre');
  const stones: BufferGeometry[] = [];
  const sizes = [0.42, 0.36, 0.3, 0.24, 0.18];
  let y = 0;
  sizes.forEach((size, i) => {
    stones.push(place(piece(new DodecahedronGeometry(size, 0), i % 2 ? '#9a938c' : '#857e78', random, { jitter: 0.05 }), (random() - 0.5) * 0.1, y + size * 0.7, (random() - 0.5) * 0.1));
    y += size * 1.2;
  });
  stones.push(place(piece(new ConeGeometry(0.02, 1.0, 4), '#6b4e3a', random), 0, y + 0.45, 0));
  const flag = new BufferGeometry();
  flag.setAttribute('position', new Float32BufferAttribute([0, y + 0.95, 0, 0.42, y + 0.82, 0, 0, y + 0.68, 0], 3));
  flag.setAttribute('color', new Float32BufferAttribute([...new Color('#e58fae').toArray(), ...new Color('#f2b6c9').toArray(), ...new Color('#e58fae').toArray()], 3));
  stones.push(flag);
  return bake(stones);
}

export function North() {
  const parts = useMemo(() => {
    const group = new Group();
    // El lago: un disco un poco más grande que su cuenco (el borde queda bajo la orilla).
    const lake = new Mesh(markRim(new CircleGeometry(1.06, 40).rotateX(-Math.PI / 2)), pondWater);
    lake.scale.set(LAKE.rx, 1, LAKE.rz);
    lake.position.set(LAKE.x, LAKE_LEVEL, LAKE.z);
    group.add(lake);
    const falls = new Mesh(fallsGeometry(), fallsMaterial);
    group.add(falls);
    const splash = new Mesh(new CircleGeometry(2.6, 20).rotateX(-Math.PI / 2), splashMaterial);
    splash.position.set(FALLS.bottom.x, LAKE_LEVEL + 0.04, FALLS.bottom.z);
    group.add(splash);
    const cave = caveGeometry();
    const caveGroup = new Group();
    caveGroup.position.set(CAVE.x, CAVE_FLOOR, CAVE.z);
    const roof = new Group();
    roof.add(new Mesh(cave.roof, rockMaterial), new Mesh(cave.insideRoof, caveInside));
    caveGroup.add(new Mesh(cave.outside, rockMaterial), new Mesh(cave.inside, caveInside), new Mesh(cave.floor, rockMaterial), roof);
    group.add(caveGroup);
    const cairn = new Mesh(cairnGeometry(), rockMaterial);
    cairn.position.set(SUMMIT.x - 3, SUMMIT_HEIGHT, SUMMIT.z - 3);
    group.add(cairn);
    group.traverse((o) => (o.raycast = () => {}));
    return { group, roof };
  }, []);
  useEffect(
    () => () =>
      parts.group.traverse((o) => {
        if (o instanceof Mesh) o.geometry.dispose();
      }),
    [parts],
  );
  useFrame(({ clock }) => {
    fallsMaterial.uniforms.time.value = clock.elapsedTime;
    splashMaterial.uniforms.time.value = clock.elapsedTime;
    const night = pondWater.uniforms.night.value as number;
    fallsMaterial.uniforms.night.value = night;
    splashMaterial.uniforms.night.value = night;
    // Con alguien adentro de la cueva, su techo no tapa.
    const who = occluderFade.to.value;
    parts.roof.visible = Math.hypot(who.x - CAVE.x, who.z - CAVE.z) > CAVE.r + 0.6;
  });
  return <primitive object={parts.group} />;
}
