import { useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { BackSide, Color, Fog, PolarGridHelper, ShaderMaterial, type DirectionalLight, type HemisphereLight } from 'three';
import { DEFAULT_ATMOSPHERE } from '@shared/world/world.ts';
import { LiveAtmosphere } from '../world/atmosphere';
import { BASE_MAP } from '@shared/maps.ts';
import { PALETTE } from '../ui/theme';

// Rejilla apenas más clara que el suelo, para percibir el avance al caminar.
const GRID_MAJOR = '#51405f';
const GRID_MINOR = '#44354f';
const SKY_RADIUS = 300;

// Cielo de crepúsculo: violeta arriba, rosa en el horizonte con un resplandor de vela justo encima.
// La niebla tiene el mismo rosa, así el suelo lejano se funde con el horizonte.
function createSkyMaterial() {
  return new ShaderMaterial({
    side: BackSide,
    depthWrite: false,
    uniforms: {
      top: { value: new Color() },
      horizon: { value: new Color() },
      glow: { value: new Color() },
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
      varying vec3 vWorld;
      void main() {
        float y = normalize(vWorld - cameraPosition).y;
        vec3 color = mix(horizon, top, smoothstep(0.0, 0.45, y));
        color = mix(color, glow, 0.28 * (1.0 - smoothstep(0.0, 0.12, abs(y - 0.02))));
        gl_FragColor = vec4(color, 1.0);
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
  const hemisphere = useRef<HemisphereLight>(null);
  const sun = useRef<DirectionalLight>(null);

  useFrame(() => {
    live.update();
    const a = live.current;
    sky.uniforms.top.value.copy(a.skyTop);
    sky.uniforms.horizon.value.copy(a.skyHorizon);
    sky.uniforms.glow.value.copy(a.skyGlow);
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
