import { useEffect, useMemo, useRef } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  CircleGeometry,
  Color,
  CylinderGeometry,
  DoubleSide,
  PointLight,
  Points,
  PointsMaterial,
  ShaderMaterial,
} from 'three';
import type { Item } from '@shared/world/types.ts';
import { GRAND_FOUNTAIN } from '../garden/park';
import type { LiveAtmosphere } from './atmosphere';

/**
 * El agua viva de las fuentes grandes: los espejos de agua de los tres pisos, con ondas que salen de donde cae el
 * agua y destellos que titilan; las cortinas que rebalsan de un plato al de abajo; y el chorro de arriba, de gotas
 * que suben y caen. Refleja los colores del cielo de cada momento, y de noche la fuente se enciende con una luz suave.
 */
type Props = { items: Item[]; atmosphere: LiveAtmosphere };

// Agua profunda (violeta azulado, como el agua del mundo) y cuánto refleja del cielo.
const DEEP = new Color('#2c3463');
const JET_DROPS = 70;
const JET_SPEED = 2.1;
const GRAVITY = 4.6;
// La luz de la fuente de noche.
const NIGHT_LIGHT = 4;

export function FountainWater({ items, atmosphere }: Props) {
  return (
    <>
      {items.map((item) => (
        <Fountain key={item.id} item={item} atmosphere={atmosphere} />
      ))}
    </>
  );
}

function Fountain({ item, atmosphere }: { item: Item; atmosphere: LiveAtmosphere }) {
  const pools = useMemo(() => GRAND_FOUNTAIN.pools.map((pool, i) => ({ ...pool, geometry: new CircleGeometry(pool.radius, pool.sides).rotateX(-Math.PI / 2), material: poolMaterial(i) })), []);
  const falls = useMemo(
    () =>
      GRAND_FOUNTAIN.falls.map((fall) => {
        const height = fall.from[1] - fall.to[1];
        return { y: fall.to[1] + height / 2, geometry: new CylinderGeometry(fall.from[0], fall.to[0], height, 40, 1, true), material: fallMaterial() };
      }),
    [],
  );
  const jet = useMemo(() => makeJet(), []);
  const light = useRef<PointLight>(null);

  useEffect(
    () => () => {
      pools.forEach((pool) => {
        pool.geometry.dispose();
        pool.material.dispose();
      });
      falls.forEach((fall) => {
        fall.geometry.dispose();
        fall.material.dispose();
      });
      jet.points.geometry.dispose();
    },
    [pools, falls, jet],
  );

  useFrame(({ clock }) => {
    const t = clock.elapsedTime;
    const a = atmosphere.current;
    const night = atmosphere.nightAmount;
    for (const { material } of [...pools, ...falls]) {
      material.uniforms.time.value = t;
      material.uniforms.sky.value.copy(a.skyHorizon);
      material.uniforms.glow.value.copy(a.skyGlow);
      material.uniforms.night.value = night;
    }
    jet.update(t);
    // Siempre encendida (en 0 de día): prender o apagar una luz hace que el teléfono recompile los materiales.
    if (light.current) light.current.intensity = NIGHT_LIGHT * night;
  });

  return (
    <group position={[item.x, 0, item.z]} rotation-y={item.r} scale={item.s}>
      {pools.map((pool) => (
        <mesh key={pool.y} geometry={pool.geometry} material={pool.material} position-y={pool.y} />
      ))}
      {falls.map((fall) => (
        <mesh key={fall.y} geometry={fall.geometry} material={fall.material} position-y={fall.y} renderOrder={2} />
      ))}
      <primitive object={jet.points} />
      <pointLight ref={light} color="#cfd9ff" intensity={0} distance={18} decay={1.4} position={[0, 1.7, 0]} />
    </group>
  );
}

// Espejo de agua: el fondo oscuro con algo del cielo, ondas en anillos (desde el centro, y en los de abajo también
// desde donde cae la cortina), destellos del color del resplandor que titilan, y de noche un brillo azulado.
function poolMaterial(level: number) {
  // Dónde cae la cortina sobre este piso (el de abajo recibe la del medio, el del medio la de arriba).
  const landing = level === 0 ? GRAND_FOUNTAIN.falls[1].to[0] : level === 1 ? GRAND_FOUNTAIN.falls[0].to[0] : 0;
  return new ShaderMaterial({
    uniforms: {
      time: { value: 0 },
      sky: { value: new Color() },
      glow: { value: new Color() },
      night: { value: 0 },
      deep: { value: DEEP.clone() },
    },
    vertexShader: /* glsl */ `
      varying vec2 vPlane;
      void main() {
        vPlane = position.xz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 sky;
      uniform vec3 glow;
      uniform float night;
      uniform vec3 deep;
      varying vec2 vPlane;
      float hash(vec2 p) { return fract(sin(dot(p, vec2(41.3, 289.1))) * 43758.5453); }
      void main() {
        float d = length(vPlane);
        float ripple = 0.5 + 0.5 * sin(d * 16.0 - time * 2.4);
        ${landing > 0 ? `ripple = max(ripple * 0.6, 0.5 + 0.5 * sin(abs(d - ${landing.toFixed(3)}) * 26.0 - time * 3.4));` : ''}
        vec3 color = mix(deep, sky, 0.32 + 0.12 * ripple);
        color = mix(color, vec3(0.45, 0.55, 0.95), 0.35 * night);
        // Destellos: celdas al azar que se encienden y apagan.
        vec2 cell = floor(vPlane * 22.0);
        float sparkle = step(0.93, hash(cell)) * pow(0.5 + 0.5 * sin(time * (2.0 + 3.0 * hash(cell + 7.0)) + hash(cell) * 40.0), 6.0);
        color += mix(glow, vec3(1.0), 0.5) * sparkle * (0.35 + 0.4 * night);
        color += vec3(0.08, 0.1, 0.2) * ripple * night;
        gl_FragColor = vec4(color, 1.0);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// Cortina de agua: hilos verticales que bajan, más transparente arriba (donde recién rebalsa) y abajo (donde se rompe).
function fallMaterial() {
  return new ShaderMaterial({
    side: DoubleSide,
    transparent: true,
    depthWrite: false,
    uniforms: { time: { value: 0 }, sky: { value: new Color() }, glow: { value: new Color() }, night: { value: 0 } },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float time;
      uniform vec3 sky;
      uniform vec3 glow;
      uniform float night;
      varying vec2 vUv;
      void main() {
        // Hilos finos y verticales que bajan, de grosor desparejo; casi transparente entre hilo e hilo.
        float strands = pow(0.5 + 0.5 * sin(vUv.x * 260.0 + sin(vUv.x * 31.0) * 5.0), 3.0);
        float flow = 0.6 + 0.4 * sin((vUv.y + time * 1.6) * 34.0 + vUv.x * 90.0);
        float edges = smoothstep(0.0, 0.25, vUv.y) * smoothstep(1.0, 0.9, vUv.y);
        float alpha = (0.07 + 0.45 * strands * flow) * edges;
        vec3 color = mix(mix(sky, vec3(0.85, 0.9, 1.0), 0.55), glow, 0.12);
        color = mix(color, vec3(0.7, 0.8, 1.0), 0.4 * night);
        gl_FragColor = vec4(color, alpha);
        #include <tonemapping_fragment>
        #include <colorspace_fragment>
      }
    `,
  });
}

// El chorro: gotas que salen de la aguja, suben, se abren un poco y caen en el plato de arriba.
function makeJet() {
  const positions = new Float32Array(JET_DROPS * 3);
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new BufferAttribute(positions, 3));
  const material = new PointsMaterial({ size: 0.055, map: dropTexture(), color: '#e6eeff', transparent: true, depthWrite: false, blending: AdditiveBlending, opacity: 0.85 });
  const points = new Points(geometry, material);
  points.frustumCulled = false;
  const drops = Array.from({ length: JET_DROPS }, (_, i) => ({ phase: i / JET_DROPS, angle: (i * 2.399) % (Math.PI * 2), spread: 0.12 + ((i * 37) % 10) / 40 }));
  // Cuánto dura cada gota en el aire: hasta volver a la altura del plato de arriba.
  const flight = (2 * JET_SPEED) / GRAVITY + 0.12;
  const update = (time: number) => {
    drops.forEach((drop, i) => {
      const t = ((time / flight + drop.phase) % 1) * flight;
      const radial = drop.spread * t;
      positions[i * 3] = Math.sin(drop.angle) * radial;
      positions[i * 3 + 1] = GRAND_FOUNTAIN.jet + JET_SPEED * t - (GRAVITY / 2) * t * t;
      positions[i * 3 + 2] = Math.cos(drop.angle) * radial;
    });
    geometry.getAttribute('position').needsUpdate = true;
  };
  return { points, update };
}

function dropTexture() {
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.5, 'rgba(255,255,255,0.4)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 32, 32);
  return new CanvasTexture(canvas);
}
