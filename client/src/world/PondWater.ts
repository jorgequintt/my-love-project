import { BufferAttribute, Color, DoubleSide, ShaderMaterial, UniformsLib, UniformsUtils, type BufferGeometry } from 'three';
import type { LiveAtmosphere } from './atmosphere';
import { dayClock } from './dayClock';

/**
 * El agua de los estanques y del arroyo, viva (Jorge, 27 nov: «trabaja el agua para que se vea bonita y con movimiento,
 * no algo estático y feo»): ondas suaves que se mueven, el cielo reflejado (más mirándola de costado), destellos en las
 * crestas, una línea de espuma clara en la orilla, y de noche un brillo azulado. Sin texturas: todo sale de la cuenta.
 */
type WaterLook = { deep: string; shallow: string; speed: number; scale: number };
const POND: WaterLook = { deep: '#24405f', shallow: '#4f86a6', speed: 0.6, scale: 1 };
const CREEK: WaterLook = { deep: '#3a6688', shallow: '#86c0d6', speed: 1.4, scale: 1.6 };

function waterMaterial(look: WaterLook) {
  return new ShaderMaterial({
    fog: true,
    polygonOffset: true,
    polygonOffsetFactor: -4,
    polygonOffsetUnits: -4,
    uniforms: UniformsUtils.merge([
      UniformsLib.fog,
      {
        time: { value: 0 },
        skyTop: { value: new Color() },
        skyHorizon: { value: new Color() },
        glow: { value: new Color() },
        night: { value: 0 },
        deep: { value: new Color(look.deep) },
        shallow: { value: new Color(look.shallow) },
        speed: { value: look.speed },
        waveScale: { value: look.scale },
      },
    ]),
    vertexShader: /* glsl */ `
      attribute float rim;
      varying float vRim;
      varying vec3 vWorld;
      #include <fog_pars_vertex>
      void main() {
        vRim = rim;
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        vec4 mvPosition = viewMatrix * world;
        gl_Position = projectionMatrix * mvPosition;
        #include <fog_vertex>
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 skyTop;
      uniform vec3 skyHorizon;
      uniform vec3 glow;
      uniform float night;
      uniform vec3 deep;
      uniform vec3 shallow;
      uniform float speed;
      uniform float waveScale;
      varying float vRim;
      varying vec3 vWorld;
      #include <fog_pars_fragment>
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      // Ondas: unas cuantas senoidales que van en direcciones distintas; su «pendiente» hace de normal.
      vec2 waves(vec2 p, float t) {
        vec2 g = vec2(0.0);
        vec2 dirs[4];
        dirs[0] = vec2(1.0, 0.3); dirs[1] = vec2(-0.4, 1.0); dirs[2] = vec2(0.7, -0.8); dirs[3] = vec2(-1.0, -0.2);
        float freq[4];
        freq[0] = 1.3; freq[1] = 2.1; freq[2] = 3.4; freq[3] = 5.3;
        for (int i = 0; i < 4; i++) {
          vec2 d = normalize(dirs[i]);
          float f = freq[i] * waveScale;
          float phase = dot(p, d) * f + t * speed * (1.0 + float(i) * 0.35);
          g += d * cos(phase) * f / (1.0 + float(i));
        }
        return g * 0.06;
      }
      void main() {
        vec2 slope = waves(vWorld.xz, time);
        vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
        vec3 view = normalize(cameraPosition - vWorld);
        // Mirando de costado se refleja más el cielo (Fresnel).
        float fresnel = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
        vec3 reflected = reflect(-view, normal);
        vec3 sky = mix(skyHorizon, skyTop, clamp(reflected.y * 1.4, 0.0, 1.0));
        vec3 body = mix(deep, shallow, smoothstep(0.15, 1.0, vRim));
        vec3 color = mix(body, sky, 0.18 + 0.5 * fresnel);
        // Destellos: donde la onda mira justo hacia el resplandor del cielo, y unas chispitas que titilan.
        float crest = pow(max(dot(reflected, normalize(vec3(0.3, 0.6, -0.7))), 0.0), 40.0);
        vec2 cell = floor(vWorld.xz * 6.0);
        float twinkle = step(0.96, hash(cell)) * pow(0.5 + 0.5 * sin(time * (2.0 + 3.0 * hash(cell + 3.0)) + hash(cell) * 30.0), 8.0);
        color += mix(glow, vec3(1.0), 0.5) * (crest * 0.8 + twinkle * 0.45);
        // La orilla: una línea de espuma clara que va y viene.
        float foam = smoothstep(0.86, 0.98, vRim) * (0.55 + 0.45 * sin(time * 1.3 + vWorld.x * 3.0 + vWorld.z * 2.0));
        color = mix(color, vec3(0.92, 0.95, 1.0), foam * 0.45);
        // De noche, un brillo azulado (la luna).
        color = mix(color, color * vec3(0.55, 0.65, 1.0) + vec3(0.03, 0.05, 0.12), night * 0.6);
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
        #include <fog_fragment>
      }
    `,
  });
}

export const pondWater = waterMaterial(POND);
export const creekWaterMaterial = waterMaterial(CREEK);

/**
 * El río (JU-88): corre a lo largo de su cauce. `uv.x` va de orilla a orilla y `uv.y` es el largo (m): vetas claras que
 * bajan con la corriente, ondas que se cruzan, más hondo (oscuro) al medio y espuma junto a las orillas.
 */
export const riverWater = new ShaderMaterial({
  fog: true,
  side: DoubleSide,
  uniforms: UniformsUtils.merge([
    UniformsLib.fog,
    {
      time: { value: 0 },
      skyTop: { value: new Color() },
      skyHorizon: { value: new Color() },
      glow: { value: new Color() },
      night: { value: 0 },
      deep: { value: new Color('#2b5576') },
      shallow: { value: new Color('#6fb0c8') },
    },
  ]),
  vertexShader: /* glsl */ `
    varying vec2 vUv;
    varying vec3 vWorld;
    #include <fog_pars_vertex>
    void main() {
      vUv = uv;
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vec4 mvPosition = viewMatrix * world;
      gl_Position = projectionMatrix * mvPosition;
      #include <fog_vertex>
    }
  `,
  fragmentShader: /* glsl */ `
    uniform float time;
    uniform vec3 skyTop;
    uniform vec3 skyHorizon;
    uniform vec3 glow;
    uniform float night;
    uniform vec3 deep;
    uniform vec3 shallow;
    varying vec2 vUv;
    varying vec3 vWorld;
    #include <fog_pars_fragment>
    float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
    float noise(vec2 p) {
      vec2 i = floor(p); vec2 f = fract(p);
      f = f * f * (3.0 - 2.0 * f);
      return mix(mix(hash(i), hash(i + vec2(1.0, 0.0)), f.x), mix(hash(i + vec2(0.0, 1.0)), hash(i + vec2(1.0, 1.0)), f.x), f.y);
    }
    void main() {
      float across = abs(vUv.x - 0.5) * 2.0;
      // La corriente: vetas que bajan (a lo largo) y se deforman un poco de lado a lado.
      float flow = vUv.y * 0.9 - time * 0.9;
      float streak = noise(vec2(vUv.x * 7.0 + sin(flow * 0.7) * 0.4, flow * 1.6));
      float streak2 = noise(vec2(vUv.x * 13.0, flow * 3.1 + 7.0));
      float lines = smoothstep(0.62, 0.9, streak) * 0.6 + smoothstep(0.7, 0.95, streak2) * 0.4;
      // Ondas para el brillo.
      vec2 slope = vec2(sin(vWorld.x * 2.3 + time * 1.7) + sin(vWorld.z * 1.9 - time * 2.1), cos(vWorld.z * 2.7 + time * 1.4) + cos(vWorld.x * 3.1 - time * 1.2)) * 0.05;
      vec3 normal = normalize(vec3(-slope.x, 1.0, -slope.y));
      vec3 view = normalize(cameraPosition - vWorld);
      float fresnel = pow(1.0 - max(dot(normal, view), 0.0), 3.0);
      vec3 reflected = reflect(-view, normal);
      vec3 sky = mix(skyHorizon, skyTop, clamp(reflected.y * 1.4, 0.0, 1.0));
      vec3 body = mix(deep, shallow, smoothstep(0.1, 1.0, across));
      vec3 color = mix(body, sky, 0.15 + 0.45 * fresnel);
      color += vec3(0.85, 0.92, 1.0) * lines * 0.22;
      float crest = pow(max(dot(reflected, normalize(vec3(0.3, 0.6, -0.7))), 0.0), 50.0);
      color += mix(glow, vec3(1.0), 0.5) * crest * 0.7;
      // Espuma junto a las orillas, que también corre.
      float foam = smoothstep(0.78, 0.97, across) * (0.5 + 0.5 * noise(vec2(vUv.x * 20.0, flow * 4.0)));
      color = mix(color, vec3(0.93, 0.96, 1.0), foam * 0.55);
      color = mix(color, color * vec3(0.55, 0.65, 1.0) + vec3(0.03, 0.05, 0.12), night * 0.6);
      gl_FragColor = vec4(color, 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }
  `,
});

/** Marca el borde de un disco de agua (el centro 0, el borde 1), para la espuma y lo menos hondo. */
export function markRim(geometry: BufferGeometry) {
  const count = geometry.getAttribute('position').count;
  const rim = new Float32Array(count);
  // CircleGeometry: el vértice 0 es el centro, los demás el borde.
  for (let i = 1; i < count; i++) rim[i] = 1;
  geometry.setAttribute('rim', new BufferAttribute(rim, 1));
  return geometry;
}

/** Cada cuadro: el tiempo y los colores del cielo de ahora. */
export function updateWater(atmosphere: LiveAtmosphere, time: number) {
  for (const material of [pondWater, creekWaterMaterial, riverWater]) {
    const u = material.uniforms;
    u.time.value = time;
    u.skyTop.value.copy(atmosphere.current.skyTop);
    u.skyHorizon.value.copy(atmosphere.current.skyHorizon);
    u.glow.value.copy(atmosphere.current.skyGlow);
    u.night.value = Math.max(atmosphere.nightAmount, dayClock().weights.noche);
  }
}
