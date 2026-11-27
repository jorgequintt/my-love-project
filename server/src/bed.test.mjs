import { BED_EXIT_SECONDS } from '../../shared/src/bedMotion.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './Room.ts';
import { BED_AT, bedExit } from '../../shared/src/world/cottage.ts';

// Exercise the actual room message handler without sockets, timers or saved player data.
function fixture() {
  const room = Object.create(Room.prototype);
  const sent = [[], []];
  const clients = [0, 1].map(seat => ({ seat, send: message => sent[seat].push(message) }));
  const bed = { id: 'bed', ...BED_AT, r: 0, s: 1, v: 0 };
  Object.assign(room, { id: 'bed-test', seats: clients, phase: 'experience', minigame: null, dance: null, proposal: null,
    doc: { objects: { bed: [bed] } }, state: { together: null, bodies: [0, 1].map(i => ({ pos: bedExit(bed, i), vel: { x: 0, z: 0 }, speed: 0, seat: null })) }, leaveHeld: [0, 0] });
  return { room, clients, sent, bed };
}

test('bedside invitation requires the other partner to accept and broadcasts the same bed anchor', () => {
  const { room, clients, sent, bed } = fixture();
  room.handle(clients[0], { type: 'propose', kind: 'cama' });
  assert.equal(room.state.together, null);
  room.handle(clients[0], { type: 'respond', accept: true });
  assert.equal(room.state.together, null);
  room.handle(clients[0], { type: 'propose', kind: 'cama' });
  room.handle(clients[1], { type: 'respond', accept: true });
  assert.equal(room.state.together.kind, 'cama');
  assert.equal(room.state.together.x, bed.x);
  assert.deepEqual(sent[0].at(-1), sent[1].at(-1));
});

test('either partner can change pose; unknown poses are rejected; getting up clears the mattress', () => {
  const { room, clients, bed } = fixture();
  room.handle(clients[0], { type: 'propose', kind: 'cama' });
  room.handle(clients[1], { type: 'respond', accept: true });
  room.handle(clients[1], { type: 'togetherVariant', variant: 2 });
  assert.equal(room.state.together.variant, 2);
  room.handle(clients[0], { type: 'togetherVariant', variant: 7 });
  assert.equal(room.state.together.variant, 2);
  room.handle(clients[1], { type: 'togetherEnd' });
  const gettingUpAt = room.state.together.gettingUpAt;
  assert.equal(typeof gettingUpAt, 'number');
  room.handle(clients[0], { type: 'togetherEnd' });
  assert.equal(room.state.together.gettingUpAt, gettingUpAt);
  room.handle(clients[0], { type: 'togetherVariant', variant: 0 });
  assert.equal(room.state.together.variant, 2);
  room.updateTogether(0);
  assert.equal(room.state.together.kind, 'cama');
  room.state.together.gettingUpAt = performance.now() - BED_EXIT_SECONDS * 1000 - 1;
  room.updateTogether(0);
  assert.equal(room.state.together, null);
  room.state.bodies.forEach((body, i) => {
    assert.deepEqual(body.pos, bedExit(bed, i));
    assert.equal(body.yaw, (i === 0 ? -1 : 1) * Math.PI / 2);
  });
});

test('walking away before accepting invalidates the bedside invitation', () => {
  const { room, clients } = fixture();
  room.handle(clients[0], { type: 'propose', kind: 'cama' });
  room.state.bodies[1].pos = { x: 50, z: 50 };
  room.handle(clients[1], { type: 'respond', accept: true });
  assert.equal(room.state.together, null);
});

test('two-hand holding requires acceptance, and either partner can release it', () => {
  const { room, clients } = fixture();
  room.state.bodies[0].pos = { x: 0, z: 0 };
  room.state.bodies[1].pos = { x: .6, z: 0 };
  room.handle(clients[1], { type: 'propose', kind: 'manos' });
  assert.equal(room.state.together, null);
  room.handle(clients[0], { type: 'respond', accept: true });
  assert.equal(room.state.together.kind, 'manos');
  room.handle(clients[1], { type: 'togetherEnd' });
  assert.equal(room.state.together, null);
});

test('the server rejects disabled lantern invitations', () => {
  const { room, clients } = fixture();
  room.handle(clients[0], { type: 'propose', kind: 'farolitos' });
  assert.equal(room.proposal, null);
  assert.equal(room.state.together, null);
});
