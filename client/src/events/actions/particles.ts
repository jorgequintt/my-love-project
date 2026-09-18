import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  CanvasTexture,
  Color,
  DoubleSide,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  Vector3,
} from 'three';
import { createRandom } from '@shared/random.ts';
import { PALETTE } from '../../ui/theme';
import type { ActionDefinition, EventContext } from '../types';

const FADE_SECONDS = 2;

// Pétalos que caen girando sobre la zona.
export const petalsAction: ActionDefinition<{ color: string; amount: number; radius: number; seconds: number }> = {
  type: 'petals',
  label: 'Pétalos',
  description: 'Pétalos que caen girando alrededor de ustedes.',
  fields: [
    { key: 'color', label: 'Color', kind: 'color' },
    { key: 'amount', label: 'Cantidad', kind: 'number', min: 10, max: 600, step: 10 },
    { key: 'radius', label: 'Radio', kind: 'number', min: 1, max: 30, step: 0.5, unit: 'm' },
    { key: 'seconds', label: 'Duración (0: para siempre)', kind: 'number', min: 0, max: 600, step: 1, unit: 's' },
  ],
  defaults: { color: PALETTE.rose, amount: 160, radius: 6, seconds: 20 },
  duration: (p) => (p.seconds > 0 ? p.seconds + FADE_SECONDS * 3 : Infinity),
  run(context, p) {
    const random = createRandom(`petalos:${context.zone.id}:${Date.now()}`);
    const count = Math.round(p.amount);
    const geometry = new PlaneGeometry(0.07, 0.05);
    const material = new MeshLambertMaterial({ color: p.color, side: DoubleSide, transparent: true, opacity: 0 });
    const mesh = new InstancedMesh(geometry, material, count);
    mesh.frustumCulled = false;
    const petals = Array.from({ length: count }, () => spawnPetal(random, context, p.radius, true));
    const matrix = new Matrix4();
    const rotation = new Quaternion();
    const axis = new Vector3();
    const one = new Vector3(1, 1, 1);
    const at = new Vector3();
    let stopping = p.seconds > 0 ? p.seconds : Infinity;

    const stop = context.effects.add({
      object: mesh,
      update(dt, elapsed) {
        material.opacity = Math.min(1, elapsed / FADE_SECONDS) * Math.min(1, Math.max(0, (stopping + FADE_SECONDS * 3 - elapsed) / FADE_SECONDS));
        petals.forEach((petal, i) => {
          petal.y -= petal.fall * dt;
          petal.phase += dt * petal.wobble;
          petal.spin += dt * petal.spinSpeed;
          // Al tocar el suelo, vuelven a empezar arriba mientras el efecto siga.
          if (petal.y < 0.02) {
            if (elapsed < stopping) Object.assign(petal, spawnPetal(random, context, p.radius, false));
            else petal.y = 0.02;
          }
          at.set(petal.x + Math.sin(petal.phase) * 0.35, petal.y, petal.z + Math.cos(petal.phase * 0.8) * 0.35);
          rotation.setFromAxisAngle(axis.set(petal.ax, 1, petal.az).normalize(), petal.spin);
          mesh.setMatrixAt(i, matrix.compose(at, rotation, one));
        });
        mesh.instanceMatrix.needsUpdate = true;
        return elapsed < stopping + FADE_SECONDS * 3;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
        mesh.dispose();
      },
    });
    return () => {
      stopping = 0;
      stop();
    };
  },
};

function spawnPetal(random: () => number, context: EventContext, radius: number, anywhere: boolean) {
  const angle = random() * Math.PI * 2;
  const r = Math.sqrt(random()) * radius;
  return {
    x: context.zone.x + Math.cos(angle) * r,
    z: context.zone.z + Math.sin(angle) * r,
    y: anywhere ? random() * 6 : 5 + random() * 2,
    fall: 0.35 + random() * 0.35,
    phase: random() * Math.PI * 2,
    wobble: 0.8 + random() * 1.2,
    spin: random() * Math.PI * 2,
    spinSpeed: 1 + random() * 3,
    ax: random() * 2 - 1,
    az: random() * 2 - 1,
  };
}

let glowTexture: CanvasTexture | null = null;
function softDot() {
  if (glowTexture) return glowTexture;
  const canvas = document.createElement('canvas');
  canvas.width = canvas.height = 32;
  const context = canvas.getContext('2d')!;
  const gradient = context.createRadialGradient(16, 16, 0, 16, 16, 16);
  gradient.addColorStop(0, 'rgba(255,255,255,1)');
  gradient.addColorStop(0.3, 'rgba(255,255,255,0.6)');
  gradient.addColorStop(1, 'rgba(255,255,255,0)');
  context.fillStyle = gradient;
  context.fillRect(0, 0, 32, 32);
  glowTexture = new CanvasTexture(canvas);
  return glowTexture;
}

// Luciérnagas que flotan y titilan alrededor de la zona.
export const firefliesAction: ActionDefinition<{ color: string; amount: number; radius: number; seconds: number }> = {
  type: 'fireflies',
  label: 'Luciérnagas',
  description: 'Lucecitas que flotan y titilan alrededor.',
  fields: [
    { key: 'color', label: 'Color', kind: 'color' },
    { key: 'amount', label: 'Cantidad', kind: 'number', min: 5, max: 300, step: 5 },
    { key: 'radius', label: 'Radio', kind: 'number', min: 1, max: 30, step: 0.5, unit: 'm' },
    { key: 'seconds', label: 'Duración (0: para siempre)', kind: 'number', min: 0, max: 600, step: 1, unit: 's' },
  ],
  defaults: { color: PALETTE.candle, amount: 60, radius: 7, seconds: 0 },
  duration: (p) => (p.seconds > 0 ? p.seconds + FADE_SECONDS : Infinity),
  run(context, p) {
    const random = createRandom(`luciernagas:${context.zone.id}:${Date.now()}`);
    const count = Math.round(p.amount);
    const base = Array.from({ length: count }, () => {
      const angle = random() * Math.PI * 2;
      const r = Math.sqrt(random()) * p.radius;
      return {
        x: context.zone.x + Math.cos(angle) * r,
        z: context.zone.z + Math.sin(angle) * r,
        y: 0.4 + random() * 2.2,
        phase: random() * 100,
        speed: 0.2 + random() * 0.4,
      };
    });
    const positions = new Float32Array(count * 3);
    const colors = new Float32Array(count * 3);
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(positions, 3));
    geometry.setAttribute('color', new BufferAttribute(colors, 3));
    const material = new PointsMaterial({
      size: 0.35,
      map: softDot(),
      vertexColors: true,
      transparent: true,
      opacity: 0,
      depthWrite: false,
      blending: AdditiveBlending,
      // Las luciérnagas brillan: la niebla no las apaga tanto.
      fog: false,
    });
    const points = new Points(geometry, material);
    points.frustumCulled = false;
    const tint = new Color(p.color);
    let stopping = p.seconds > 0 ? p.seconds : Infinity;

    const stop = context.effects.add({
      object: points,
      update(_, elapsed) {
        material.opacity = Math.min(1, elapsed / FADE_SECONDS) * Math.min(1, Math.max(0, (stopping + FADE_SECONDS - elapsed) / FADE_SECONDS));
        base.forEach((fly, i) => {
          const t = elapsed * fly.speed + fly.phase;
          positions[i * 3] = fly.x + Math.sin(t * 0.9) * 0.8 + Math.sin(t * 2.3) * 0.15;
          positions[i * 3 + 1] = fly.y + Math.sin(t * 1.3) * 0.35;
          positions[i * 3 + 2] = fly.z + Math.cos(t * 0.7) * 0.8;
          // Titilan: cada una a su ritmo.
          const blink = 0.35 + 0.65 * Math.max(0, Math.sin(t * 3.1 + fly.phase));
          colors[i * 3] = tint.r * blink;
          colors[i * 3 + 1] = tint.g * blink;
          colors[i * 3 + 2] = tint.b * blink;
        });
        geometry.attributes.position.needsUpdate = true;
        geometry.attributes.color.needsUpdate = true;
        return elapsed < stopping + FADE_SECONDS;
      },
      dispose() {
        geometry.dispose();
        material.dispose();
      },
    });
    return () => {
      stopping = 0;
      stop();
    };
  },
};
