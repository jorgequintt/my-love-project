// Pruebas de «lo que queda» (SC-42): node --test shared/src/keep.test.ts
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { KEEP_VERSION, foldKeep, isKeepChange, type KeepChange, type KeepOp } from './keep.ts';

let n = 0;
const change = (by: 0 | 1, at: number, op: KeepOp): KeepChange => ({ ...op, id: `c${n++}`, by, at, v: KEEP_VERSION }) as KeepChange;
const set = (by: 0 | 1, at: number, kind: string, key: string, fields: Record<string, string | number>) => change(by, at, { op: 'set', kind, key, fields });
const shuffle = <T>(list: T[], seed: number) => {
  const out = [...list];
  for (let i = out.length - 1; i > 0; i--) {
    seed = (seed * 9301 + 49297) % 233280;
    const j = Math.floor((seed / 233280) * (i + 1));
    [out[i], out[j]] = [out[j], out[i]];
  }
  return out;
};

test('dos teléfonos sin conexión: lo que agregan se suma, y el orden de llegada no importa', () => {
  // Ella (1) decora sin conexión; él (0) también, en su computadora.
  const hers = [set(1, 100, 'mueble', 'a', { item: 'cama', x: 1 }), set(1, 200, 'pintura', 'pared-norte', { color: 'rosa' }), change(1, 250, { op: 'add', counter: 'petalos', amount: 5 })];
  const his = [set(0, 150, 'mueble', 'b', { item: 'sillon', x: 2 }), set(0, 220, 'pintura', 'pared-norte', { color: 'lila' }), change(0, 260, { op: 'add', counter: 'petalos', amount: 2 })];
  const all = [...hers, ...his];
  const expected = foldKeep(all);
  for (let seed = 1; seed < 20; seed++) assert.deepEqual(foldKeep(shuffle(all, seed)), expected);
  assert.deepEqual(Object.keys(expected.things.mueble).sort(), ['a', 'b']);
  // Los dos pintaron la misma pared: gana el más reciente (él, a los 220).
  assert.equal(expected.things.pintura['pared-norte'].fields.color, 'lila');
  // Los materiales se suman.
  assert.equal(expected.counters.petalos, 7);
});

test('cada campo gana por separado: mover y cambiar el color de la misma cosa no se pisan', () => {
  const state = foldKeep([set(1, 100, 'mueble', 'a', { item: 'cama', x: 1, color: 'crema' }), set(1, 300, 'mueble', 'a', { x: 5 }), set(0, 200, 'mueble', 'a', { color: 'rosa' })]);
  assert.deepEqual(state.things.mueble.a.fields, { item: 'cama', x: 5, color: 'rosa' });
});

test('quitar gana sobre lo anterior; un cambio posterior la devuelve entera', () => {
  const put = set(0, 100, 'mueble', 'a', { item: 'silla', x: 1 });
  const removed = change(0, 200, { op: 'remove', kind: 'mueble', key: 'a' });
  assert.equal(foldKeep([put, removed]).things.mueble.a, undefined);
  // Ella la movió a los 300 sin saber que él la había quitado: vuelve, con su tipo y la posición nueva.
  const moved = set(1, 300, 'mueble', 'a', { x: 9 });
  assert.deepEqual(foldKeep([moved, removed, put]).things.mueble.a.fields, { item: 'silla', x: 9 });
  // Si la movió antes de que él la quitara, queda quitada.
  const early = set(1, 150, 'mueble', 'a', { x: 9 });
  assert.equal(foldKeep([removed, early, put]).things.mueble.a, undefined);
});

test('empates de hora: el mismo resultado en todos lados', () => {
  const a = set(0, 100, 'pintura', 'piso', { color: 'crema' });
  const b = set(1, 100, 'pintura', 'piso', { color: 'rosa' });
  assert.equal(foldKeep([a, b]).things.pintura.piso.fields.color, foldKeep([b, a]).things.pintura.piso.fields.color);
});

test('cambios de una versión más nueva del juego se aceptan y no rompen nada (SC-43)', () => {
  const future = { id: 'x', by: 1, at: 100, v: KEEP_VERSION + 1, op: 'plantarConRiego', kind: 'flor', key: 'f' };
  assert.equal(isKeepChange(future), true);
  const state = foldKeep([future as unknown as KeepChange, set(1, 200, 'flor', 'g', { tipo: 'rosa' })]);
  assert.deepEqual(Object.keys(state.things.flor), ['g']);
  // Lo mal formado no pasa.
  assert.equal(isKeepChange({ id: 'y', by: 3, at: 1, v: 1, op: 'set', kind: 'a', key: 'b', fields: {} }), false);
  assert.equal(isKeepChange({ id: 'y', by: 0, at: 1, v: 1, op: 'set', kind: 'a', key: 'b', fields: [] }), false);
});
