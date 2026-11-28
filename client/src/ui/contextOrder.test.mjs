import { test } from 'node:test';
import assert from 'node:assert/strict';
import { orderContextActions } from './contextOrder.ts';

const ids = (actions) => orderContextActions(actions).map(action => action.id);
test('the closest object wins regardless of its old priority, including all alternatives', () => {
  assert.deepEqual(ids([
    { id: 'bed', priority: 8, distance: () => 4 },
    { id: 'seat', priority: 2, distance: () => .8 },
    { id: 'letter', priority: 4, distance: () => 1.1 },
    { id: 'gift', priority: 5, distance: () => .5 },
  ]), ['gift', 'seat', 'letter', 'bed']);
});
test('walking changes the order using current positions without registering actions again', () => {
  let x = .3;
  const actions = [
    { id: 'bed', priority: 8, distance: () => Math.abs(x) },
    { id: 'seat', priority: 6, distance: () => Math.abs(x - 2) },
  ];
  assert.deepEqual(ids(actions), ['bed', 'seat']);
  x = 1.8;
  assert.deepEqual(ids(actions), ['seat', 'bed']);
  assert.deepEqual(actions.map(action => action.id), ['bed', 'seat']);
});
test('only equal distances use action type, so sitting together precedes sitting alone on the same seat', () => {
  assert.deepEqual(ids([
    { id: 'sit-alone', priority: 2, distance: () => 1 },
    { id: 'sit-together', priority: 6, distance: () => 1 },
    { id: 'bed', priority: 8, distance: () => 1.001 },
  ]), ['sit-together', 'sit-alone', 'bed']);
});
test('general actions and unavailable distances cannot displace a nearby object', () => {
  assert.deepEqual(ids([
    { id: 'plant', priority: 20 },
    { id: 'unavailable', priority: 10, distance: () => NaN },
    { id: 'invalid', priority: 3, distance: () => -1 },
    { id: 'seat', priority: 2, distance: () => 1.8 },
  ]), ['seat', 'plant', 'unavailable', 'invalid']);
});
