import { BED_EXIT_SECONDS } from '../../shared/src/bedMotion.ts';
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './Room.ts';
import { BED_AT, bedExit, jukeboxSpot } from '../../shared/src/world/cottage.ts';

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
  // Walking comes first; pose changes become available after arrival.
  room.handle(clients[1], { type: 'togetherVariant', variant: 2 });
  assert.equal(room.state.together.variant, 0);
  room.state.together.startedAt = performance.now() - 5000;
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


test('automatic approach waits for acceptance, broadcasts both routes, and can cancel without moving to bed exits', () => {
  const { room, clients, sent } = fixture();
  const positions = room.state.bodies.map(b => structuredClone(b.pos));
  room.handle(clients[0], { type: 'propose', kind: 'cama' }); assert.equal(room.state.together, null);
  room.handle(clients[1], { type: 'respond', accept: true });
  const t = room.state.together; assert(t.approach.paths.every(path => path.length >= 2)); assert(t.startedAt > performance.now());
  assert.deepEqual(sent[0].at(-1), sent[1].at(-1));
  room.handle(clients[1], { type: 'togetherEnd' }); assert.equal(room.state.together, null);
  assert.deepEqual(room.state.bodies.map(b => b.pos), positions);
});

test('rocola play/pause is shared and malformed commands do not change it', () => {
  const { room, clients, sent } = fixture();
  const house = { id: 'house', x: 10, z: 5, r: Math.PI / 2, s: 1 };
  room.doc.objects.cottage = [house];
  room.state.bodies.forEach(body => { body.pos = { ...jukeboxSpot(house) }; });
  room.handle(clients[0], { type: 'jukebox', command: 'play' }); assert(room.jukebox.playing);
  assert.deepEqual(sent[0].at(-1), sent[1].at(-1));
  room.jukebox.updatedAt = performance.now() - 15000;
  room.handle(clients[1], { type: 'jukebox', command: 'pause' }); assert(!room.jukebox.playing); assert(room.jukebox.offset >= 15);
  const previous = structuredClone(room.jukebox); room.handle(clients[0], { type: 'jukebox', command: 'unknown' }); assert.deepEqual(room.jukebox, previous);
  room.handle(clients[0], { type: 'jukebox', command: 'restart' }); assert.equal(room.jukebox.offset, 0); assert(room.jukebox.playing);
});

test('either person can cancel walking to a kiss before its timed animation begins', () => {
  const { room, clients } = fixture();
  room.state.bodies[0].pos = { x: 0, z: 0 }; room.state.bodies[1].pos = { x: 1, z: 0 };
  room.handle(clients[0], { type: 'propose', kind: 'beso' }); room.handle(clients[1], { type: 'respond', accept: true });
  assert(room.state.together.approach); room.handle(clients[1], { type: 'togetherEnd' }); assert.equal(room.state.together, null);
});

test('rocola rejects remote controls and needs a physical rocola', () => {
  const { room, clients, sent } = fixture();
  room.handle(clients[0], { type: 'jukebox', command: 'play' });
  assert.equal(sent[0].length, 0);
  room.doc.objects.cottage = [{ id: 'house', x: 0, z: 0, r: 0, s: 1 }];
  room.state.bodies[0].pos = { x: 50, z: 50 };
  for (const command of ['play', 'restart', 'pause']) room.handle(clients[0], { type: 'jukebox', command });
  assert.equal(sent[0].length, 0);
  room.state.bodies[0].pos = jukeboxSpot(room.doc.objects.cottage[0]);
  room.handle(clients[0], { type: 'jukebox', command: 'play' });
  assert(room.jukebox.playing);
  room.state.bodies[0].pos = { x: 50, z: 50 };
  const playing = room.jukebox;
  room.handle(clients[0], { type: 'jukebox', command: 'restart' });
  assert.equal(room.jukebox, playing);
});

test('rocola broadcasts its natural end once to both partners without restarting', () => {
  const { room, sent } = fixture();
  room.jukebox = { playing: true, offset: 0, updatedAt: performance.now() - 150000 };
  room.updateJukebox();
  assert.equal(room.jukebox.playing, false);
  assert.equal(room.jukebox.offset, 149);
  assert.deepEqual(sent[0], sent[1]);
  assert.equal(sent[0].length, 1);
  room.updateJukebox();
  assert.equal(sent[0].length, 1);
});
