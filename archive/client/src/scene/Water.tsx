import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { Color, PlaneGeometry, UniformsLib, type ShaderMaterial } from 'three';
import { Reflector } from 'three/examples/jsm/objects/Reflector.js';
import { PALETTE } from './palette';

const SIZE = 12000;
const TEXTURE_SIZE = 768;

// Reflejo planar con ondas horizontales: rompen la imagen reflejada en franjas, como en la ilustración.
const WATER_SHADER = {
  name: 'FloodedPlaza',
  uniforms: {
    color: { value: null },
    tDiffuse: { value: null },
    textureMatrix: { value: null },
    time: { value: 0 },
    // La lluvia agita el agua todo el tiempo.
    ripple: { value: 2.2 },
    ...UniformsLib.fog,
  },
  vertexShader: /* glsl */ `
    uniform mat4 textureMatrix;
    varying vec4 vUv;
    varying vec3 vWorld;

    #include <common>
    #include <fog_pars_vertex>
    #include <logdepthbuf_pars_vertex>

    void main() {
      vUv = textureMatrix * vec4(position, 1.0);
      vec4 world = modelMatrix * vec4(position, 1.0);
      vWorld = world.xyz;
      vec4 mvPosition = viewMatrix * world;
      gl_Position = projectionMatrix * mvPosition;
      #include <logdepthbuf_vertex>
      #include <fog_vertex>
    }`,
  fragmentShader: /* glsl */ `
    uniform vec3 color;
    uniform sampler2D tDiffuse;
    uniform float time;
    uniform float ripple;
    varying vec4 vUv;
    varying vec3 vWorld;

    #include <common>
    #include <fog_pars_fragment>
    #include <logdepthbuf_pars_fragment>

    void main() {
      #include <logdepthbuf_fragment>
      float wave = sin(vWorld.z * 2.3 + sin(vWorld.x * 0.37) * 2.0 + time * 1.3) * 0.6
        + sin(vWorld.z * 5.1 + vWorld.x * 0.9 - time * 0.7) * 0.4;
      vec4 uv = vUv;
      uv.x += wave * 0.006 * ripple * uv.w;
      vec3 reflected = texture2DProj(tDiffuse, uv).rgb;
      gl_FragColor = vec4(mix(reflected, color, 0.35), 1.0);
      #include <tonemapping_fragment>
      #include <colorspace_fragment>
      #include <fog_fragment>
    }`,
};

export function Water() {
  const reflector = useMemo(() => {
    const water = new Reflector(new PlaneGeometry(SIZE, SIZE), {
      color: new Color(PALETTE.water),
      textureWidth: TEXTURE_SIZE,
      textureHeight: TEXTURE_SIZE,
      clipBias: 0.003,
      multisample: 0,
      shader: WATER_SHADER,
    });
    water.rotation.x = -Math.PI / 2;
    (water.material as ShaderMaterial).fog = true;
    return water;
  }, []);

  useEffect(() => () => reflector.dispose(), [reflector]);

  useFrame((state) => {
    (reflector.material as ShaderMaterial).uniforms.time.value = state.clock.elapsedTime;
  });

  return <primitive object={reflector} />;
}
