import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BackSide, Color, CustomToneMapping, Fog, PolarGridHelper, ShaderChunk, ShaderMaterial, type DirectionalLight, type HemisphereLight } from 'three';
import { DEFAULT_ATMOSPHERE } from '@shared/world/world.ts';
import { LiveAtmosphere } from '../world/atmosphere';
import { BASE_MAP } from '@shared/maps.ts';
import { PALETTE } from '../ui/theme';

// Rejilla apenas más clara que el suelo, para percibir el avance al caminar.
const GRID_MAJOR = '#51405f';
const GRID_MINOR = '#44354f';
const SKY_RADIUS = 300;

/**
 * Ajustes de color, iguales en todas las vistas.
 *
 * `flat` apaga el mapeo de tonos ACES que react-three-fiber aplica por omisión. Está pensado para
 * render fotográfico y aquí solo apagaba la paleta: el rosa #d9a9c8 del editor llegaba a la pantalla
 * como #ba96ad, y el violeta #45345c como #23163a. En su lugar va el realce de abajo.
 */
export const CANVAS_COLOR = { flat: true } as const;

/**
 * Realce de color. Es el único retoque de color de todo el motor, y tiene una sola perilla.
 *
 * Con la paleta llegando entera, en un teléfono —pantalla chica y casi siempre con luz alrededor—
 * la escena se lee lavada. Esto sube la saturación alrededor del gris de cada píxel, sin tocar su
 * claridad: los violetas y el vino ganan cuerpo y el rosa del horizonte no se aclara.
 *
 * 1 = el color exacto de la paleta. Subirlo tiñe más; bajarlo apaga.
 */
export const COLOR_BOOST = 1.25;

// Va en el último paso del render, por donde ya pasan todos los materiales y el cielo: no cuesta un
// render extra, son tres operaciones por píxel. Se aplica antes del paso a sRGB, en luz lineal.
ShaderChunk.tonemapping_pars_fragment = ShaderChunk.tonemapping_pars_fragment.replace(
  'vec3 CustomToneMapping( vec3 color ) { return color; }',
  /* glsl */ `
    vec3 CustomToneMapping( vec3 color ) {
      color *= toneMappingExposure;
      float grey = dot( color, vec3( 0.2126, 0.7152, 0.0722 ) );
      return max( mix( vec3( grey ), color, ${COLOR_BOOST.toFixed(4)} ), 0.0 );
    }
  `,
);

// Cielo de crepúsculo: violeta arriba, rosa en el horizonte con un resplandor de vela justo encima.
// La niebla tiene el mismo rosa, así el suelo lejano se funde con el horizonte.
//
// El color sale por los mismos dos pasos finales que cualquier material de three — el mapeo de tonos y
// el paso a sRGB — porque si no, el mismo rosa se ve de un color en el cielo y de otro en la niebla.
function createSkyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new Color() },
      horizon: { value: new Color() },
      glow: { value: new Color() },
      stars: { value: 0 },
      time: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec3 vWorld;
      void main() {
        vec4 world = modelMatrix * vec4(position, 1.0);
        vWorld = world.xyz;
        gl_Position = projectionMatrix * viewMatrix * world;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform vec3 top;
      uniform vec3 horizon;
      uniform vec3 glow;
      uniform float stars;
      uniform float time;
      varying vec3 vWorld;
      float hash(vec3 p) { return fract(sin(dot(p, vec3(127.1, 311.7, 74.7))) * 43758.5453); }
      // Estrellas: el cielo partido en celdas; en algunas hay una, en un punto al azar de la celda, que titila.
      float starField(vec3 direction, float scale, float density) {
        vec3 p = direction * scale;
        vec3 cell = floor(p);
        float h = hash(cell);
        if (h > density) return 0.0;
        vec3 center = cell + vec3(hash(cell + 1.3), hash(cell + 2.7), hash(cell + 4.1));
        float d = length(p - center);
        float twinkle = 0.65 + 0.35 * sin(time * (1.0 + 2.5 * hash(cell + 9.1)) + h * 60.0);
        return smoothstep(0.16, 0.0, d) * twinkle * (0.5 + 0.5 * hash(cell + 5.5));
      }
      void main() {
        vec3 direction = normalize(vWorld - cameraPosition);
        float y = direction.y;
        vec3 color = mix(horizon, top, smoothstep(0.0, 0.45, y));
        // Con el cielo más oscuro (19 sep), este resplandor cálido pesa más para que siga leyéndose
        // como el último brillo del atardecer y no se apague junto con el resto del cielo.
        color = mix(color, glow, 0.4 * (1.0 - smoothstep(0.0, 0.12, abs(y - 0.02))));
        // De noche, estrellas: muchas chiquitas y unas pocas más grandes, que se apagan cerca del horizonte.
        if (stars > 0.001) {
          float field = starField(direction, 170.0, 0.22) * 0.85 + starField(direction, 90.0, 0.1) * 1.1 + starField(direction, 45.0, 0.05) * 1.5;
          color += vec3(0.92, 0.94, 1.0) * field * stars * smoothstep(0.04, 0.3, y);
        }
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// Cielo, niebla y luces: comunes a la experiencia, el editor y los visores. Se leen cada cuadro de `atmosphere`,
// así un evento puede cambiar el cielo sin volver a montar nada.
export function SkyAndLights({ atmosphere }: { atmosphere?: LiveAtmosphere }) {
  const live = useMemo(() => atmosphere ?? new LiveAtmosphere(DEFAULT_ATMOSPHERE), [atmosphere]);
  const sky = useMemo(createSkyMaterial, []);
  const scene = useThree((state) => state.scene);
  const gl = useThree((state) => state.gl);
  // react-three-fiber fija el mapeo de tonos al crear el lienzo; el realce se pone después.
  useEffect(() => {
    gl.toneMapping = CustomToneMapping;
  }, [gl]);
  const hemisphere = useRef<HemisphereLight>(null);
  const sun = useRef<DirectionalLight>(null);

  useFrame(() => {
    live.update();
    const a = live.current;
    sky.uniforms.top.value.copy(a.skyTop);
    sky.uniforms.horizon.value.copy(a.skyHorizon);
    sky.uniforms.glow.value.copy(a.skyGlow);
    sky.uniforms.stars.value = live.stars;
    sky.uniforms.time.value = performance.now() / 1000;
    if (scene.fog instanceof Fog) {
      scene.fog.color.copy(a.skyHorizon);
      scene.fog.near = a.fogNear;
      scene.fog.far = a.fogFar;
    }
    if (scene.background instanceof Color) scene.background.copy(a.skyHorizon);
    if (hemisphere.current) {
      hemisphere.current.color.copy(a.ambientColor);
      hemisphere.current.intensity = a.ambientIntensity;
    }
    if (sun.current) {
      sun.current.color.copy(a.sunColor);
      sun.current.intensity = a.sunIntensity;
    }
  });

  return (
    <>
      <color attach="background" args={[PALETTE.rose]} />
      <fog attach="fog" args={[PALETTE.rose, DEFAULT_ATMOSPHERE.fogNear, DEFAULT_ATMOSPHERE.fogFar]} />
      <mesh material={sky} renderOrder={-1} frustumCulled={false}>
        <sphereGeometry args={[SKY_RADIUS, 32, 16]} />
      </mesh>
      <hemisphereLight ref={hemisphere} args={['#f2c9dc', PALETTE.ground, 1.4]} />
      <directionalLight ref={sun} position={[6, 10, 4]} intensity={1.6} color="#f3c29a" />
    </>
  );
}

// Explanada lisa con rejilla, para los visores de modelos.
export function BaseScene() {
  const grid = useMemo(() => new PolarGridHelper(BASE_MAP.radius, 16, 8, 96, GRID_MAJOR, GRID_MINOR), []);

  return (
    <>
      <SkyAndLights />
      <mesh rotation-x={-Math.PI / 2}>
        <circleGeometry args={[BASE_MAP.radius + 60, 96]} />
        <meshLambertMaterial color={PALETTE.ground} />
      </mesh>
      <primitive object={grid} position-y={0.01} />
    </>
  );
}
