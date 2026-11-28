// El mapa grande (JU-50 a JU-52): node --test shared/src/world/terrain.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { CAVE, CAVE_FLOOR, LAKE, LAKE_LEVEL, SUMMIT, SUMMIT_HEIGHT, ZIGZAG, northObstacles, terrainHeight } from './terrain.ts';
import { clampToBounds, insideBounds, type World } from '../simulation.ts';
import { worldCollision } from './world.ts';
import type { WorldDoc } from './types.ts';

const big = worldCollision({ objects: {}, ponds: [], walkRadius: 110 } as unknown as WorldDoc);

test('el bosque de hoy sigue plano: todo lo que ya estaba queda a la misma altura', () => {
  for (let x = -110; x <= 110; x += 3) for (let z = -88; z <= 110; z += 3) if (Math.hypot(x, z) < 110) assert.equal(terrainHeight(x, z), 0);
});

test('la montaña se sube: la cumbre alta y plana, el sendero en zigzag sin tramos empinados', () => {
  assert.ok(SUMMIT_HEIGHT > 30);
  assert.ok(Math.abs(terrainHeight(SUMMIT.x + 3, SUMMIT.z + 2) - SUMMIT_HEIGHT) < 0.3);
  let steepest = 0;
  for (let i = 0; i < ZIGZAG.length - 1; i++) {
    const a = ZIGZAG[i];
    const b = ZIGZAG[i + 1];
    const length = Math.hypot(b.x - a.x, b.z - a.z);
    for (let s = 0; s + 1 < length; s += 0.5) {
      const x = a.x + ((b.x - a.x) * s) / length;
      const z = a.z + ((b.z - a.z) * s) / length;
      steepest = Math.max(steepest, Math.abs(terrainHeight(x + (b.x - a.x) / length, z + (b.z - a.z) / length) - terrainHeight(x, z)));
    }
  }
  assert.ok(steepest < 0.35, `el tramo más empinado sube ${steepest} por metro`);
  // Y termina en la cumbre.
  const last = ZIGZAG[ZIGZAG.length - 1];
  assert.ok(Math.hypot(last.x - SUMMIT.x, last.z - SUMMIT.z) < SUMMIT.r);
});

test('se camina del bosque a la cumbre y a la cueva; no más allá de las lomas ni por el agua del lago', () => {
  for (const p of [...ZIGZAG, { x: CAVE.x, z: CAVE.z }]) assert.ok(insideBounds(big, p.x, p.z), `${p.x}, ${p.z}`);
  assert.equal(insideBounds(big, 160, -200), false);
  assert.equal(insideBounds(big, 0, -360), false);
  const back = clampToBounds(big, { x: 160, z: -200 });
  assert.ok(insideBounds(big, back.x, back.z, -0.01));
  const lake = northObstacles().filter((o) => o.kind === 'circle' && Math.hypot(o.x - LAKE.x, o.z - LAKE.z) < LAKE.rx);
  assert.ok(lake.some((o) => o.kind === 'circle' && Math.hypot(o.x - LAKE.x, o.z - LAKE.z) < o.radius));
  assert.ok(big.obstacles.length >= lake.length);
  // El piso de la cueva, plano.
  assert.ok(Math.abs(terrainHeight(CAVE.x + 2, CAVE.z - 1) - CAVE_FLOOR) < 0.3);
  assert.ok(LAKE_LEVEL > 1);
});

test('los mundos chicos (vistas previas, pruebas) no tienen el norte', () => {
  const small: World = worldCollision({ objects: {}, ponds: [], walkRadius: 40 } as unknown as WorldDoc);
  assert.equal(small.extraBounds, undefined);
  assert.equal(insideBounds(small, 0, -150), false);
});
