import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { AdditiveBlending, BufferGeometry, Color, Float32BufferAttribute, ShaderMaterial } from 'three';
import { PALETTE } from './palette';

const DROPS = 1800;
const AREA = 40;
const HEIGHT = 24;
const OPACITY = 0.5;
// Llueve siempre; solo aparece gradualmente al cargar la escena.
const FADE_RATE = 0.8;

// Cada gota es un segmento; el shader la hace caer y la mantiene siempre alrededor de la cámara.
function createRain() {
  const drop: number[] = [];
  const tail: number[] = [];
  for (let i = 0; i < DROPS; i++) {
    const x = Math.random() * AREA;
    const z = Math.random() * AREA;
    const phase = Math.random();
    const speed = 0.8 + Math.random() * 0.4;
    for (const end of [0, 1]) {
      drop.push(x, z, phase, speed);
      tail.push(end);
    }
  }
  const geometry = new BufferGeometry();
  // La posición real se calcula en el shader; este atributo solo existe porque three.js lo exige.
  geometry.setAttribute('position', new Float32BufferAttribute(new Float32Array(DROPS * 6), 3));
  geometry.setAttribute('drop', new Float32BufferAttribute(drop, 4));
  geometry.setAttribute('tail', new Float32BufferAttribute(tail, 1));

  const material = new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      opacity: { value: 0 },
      color: { value: new Color(PALETTE.pale) },
    },
    vertexShader: /* glsl */ `
      attribute vec4 drop;
      attribute float tail;
      uniform float time;
      varying float vTail;

      void main() {
        float area = ${AREA.toFixed(1)};
        float height = ${HEIGHT.toFixed(1)};
        vec3 p;
        p.x = cameraPosition.x + mod(drop.x - cameraPosition.x, area) - area * 0.5;
        p.z = cameraPosition.z + mod(drop.y - cameraPosition.z, area) - area * 0.5;
        p.y = mod(drop.z * height - time * 16.0 * drop.w, height) + tail * 0.55;
        p.x += tail * 0.06;
        vTail = tail;
        gl_Position = projectionMatrix * viewMatrix * vec4(p, 1.0);
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color;
      uniform float opacity;
      varying float vTail;

      void main() {
        gl_FragColor = vec4(color, opacity * (0.25 + 0.75 * vTail));
      }`,
    transparent: true,
    depthWrite: false,
    blending: AdditiveBlending,
  });

  return { geometry, material };
}

export function Rain() {
  const { geometry, material } = useMemo(createRain, []);

  useEffect(
    () => () => {
      geometry.dispose();
      material.dispose();
    },
    [geometry, material],
  );

  useFrame((state, dt) => {
    material.uniforms.time.value = state.clock.elapsedTime;
    const opacity = material.uniforms.opacity;
    opacity.value += (OPACITY - opacity.value) * (1 - Math.exp(-FADE_RATE * dt));
  });

  return <lineSegments geometry={geometry} material={material} frustumCulled={false} />;
}
