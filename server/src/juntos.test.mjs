import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './Room.ts';
import { CARRY_DROP_AHEAD, tackleExit } from '../../shared/src/together.ts';
import { worldCollision } from '../../shared/src/world/world.ts';
import { IDLE_INPUT } from '../../shared/src/protocol.ts';
import { GOLDEN_BOOST } from '../../shared/src/critters.ts';
import { stepCouple } from '../../shared/src/simulation.ts';
import { DEFAULT_BODY_PARAMS } from '../../shared/src/protocol.ts';

// Las correcciones de Jorge del 27 nov, sobre el mismo manejador de mensajes de la sala (sin sockets ni datos guardados).
const HOUSE = { id: 'casa', x: 0, z: 0, r: Math.PI / 2, s: 1, v: 0 };
function fixture(positions = [{ x: 0, z: 0 }, { x: 0.8, z: 0 }]) {
  const room = Object.create(Room.prototype);
  const clients = [0, 1].map(seat => ({ seat, send: () => {} }));
  Object.assign(room, { id: 'juntos-test', seats: clients, phase: 'experience', minigame: null, dance: null, proposal: null,
    doc: { objects: { cottage: [HOUSE] } }, critters: [],
    state: { together: null, bodies: positions.map(pos => ({ pos: { ...pos }, vel: { x: 0, z: 0 }, yaw: 0, speed: 0, seat: null })) }, leaveHeld: [0, 0] });
  return { room, clients };
}
const start = (room, clients, kind) => {
  room.handle(clients[0], { type: 'propose', kind });
  room.handle(clients[1], { type: 'respond', accept: true });
};

test('al bajarla queda de pie delante de él, y ahí se queda', () => {
  const { room, clients } = fixture([{ x: 0, z: 0 }, { x: 0.5, z: 0 }]);
  room.handle(clients[0], { type: 'together', kind: 'cargar' });
  assert.equal(room.state.together.kind, 'cargar');
  const el = room.state.bodies[0];
  el.pos = { x: 3, z: 2 };
  el.yaw = Math.PI / 2;
  room.handle(clients[1], { type: 'togetherEnd' });
  assert.equal(room.state.together.kind, 'cargar', 'ella no se suelta');
  room.handle(clients[0], { type: 'togetherEnd' });
  assert.equal(room.state.together, null);
  const ella = room.state.bodies[1];
  assert.ok(Math.abs(ella.pos.x - (3 + CARRY_DROP_AHEAD)) < 1e-9 && Math.abs(ella.pos.z - 2) < 1e-9);
  assert.ok(Math.abs(ella.yaw - (Math.PI / 2 + Math.PI)) < 1e-9, 'lo mira a él');
  assert.deepEqual(ella.vel, { x: 0, z: 0 });
});

test('del beso quedan de las manos, en el mismo lugar; de las manos se pasa al abrazo y al beso', () => {
  const { room, clients } = fixture();
  start(room, clients, 'beso');
  const kiss = room.state.together;
  assert.equal(kiss.kind, 'beso');
  room.state.together.startedAt = performance.now() - 60_000;
  room.updateTogether(0);
  assert.equal(room.state.together.kind, 'manos');
  assert.deepEqual([room.state.together.x, room.state.together.z, room.state.together.yaw], [kiss.x, kiss.z, kiss.yaw]);
  start(room, clients, 'abrazo');
  assert.equal(room.state.together.kind, 'abrazo');
  assert.equal(room.state.together.yaw, kiss.yaw);
  start(room, clients, 'beso');
  assert.equal(room.state.together.kind, 'beso');
  // Lo que no es de pie, no se encadena.
  room.state.together = { ...room.state.together, kind: 'manos' };
  start(room, clients, 'picnic');
  assert.equal(room.state.together.kind, 'manos');
});

test('sentarnos juntos: invitation, walk, sit, lap, and return to the same seat', () => {
  const { room, clients } = fixture();
  room.world = worldCollision({ objects: { cottage: [HOUSE] }, ponds: [], walkRadius: 40 });
  room.inputs = [IDLE_INPUT, IDLE_INPUT];
  room.state.bodies.forEach((body, i) => { const spot = room.world.seats[i]; body.pos = { x: spot.x + Math.sin(spot.yaw) * 1.6, z: spot.z + Math.cos(spot.yaw) * 1.6 }; });
  start(room, clients, 'regazo'); assert.equal(room.state.together, null, 'standing together is not enough');
  room.handle(clients[1], { type: 'propose', kind: 'sentados', bench: 0 });
  assert.equal(room.state.together, null, 'must accept first');
  room.handle(clients[0], { type: 'respond', accept: true });
  const sitting = room.state.together;
  assert.equal(sitting.kind, 'sentados'); assert(sitting.approach); assert(sitting.seating);
  start(room, clients, 'regazo'); assert.equal(room.state.together, sitting, 'must finish walking and sitting');
  sitting.startedAt = performance.now() - 1100;
  start(room, clients, 'regazo'); assert.equal(room.state.together, sitting, 'must finish the seated entry');
  sitting.startedAt = performance.now() - 5000;
  start(room, clients, 'regazo');
  const lap = room.state.together;
  assert.equal(lap.kind, 'regazo'); assert.equal(lap.approach, undefined);
  assert.deepEqual(lap.seating, sitting.seating);
  assert.deepEqual([lap.x, lap.z, lap.yaw], [sitting.seating.spots[0].x, sitting.seating.spots[0].z, sitting.seating.spots[0].yaw]);
  lap.startedAt = performance.now() - 5000;
  const sent = [];
  clients[0].send = message => sent.push(message);
  start(room, clients, 'sentados'); assert.equal(room.state.together, null);
  assert.deepEqual(room.state.bodies.map(b => b.seat), sitting.seating.indices);
  assert.deepEqual(room.inputs.map(input => input.seat), sitting.seating.indices);
  assert.deepEqual(sent.findLast(m => m.type === 'together'), { type: 'together', together: null, seated: sitting.seating.indices });
  room.state.bodies.forEach((body, i) => assert.deepEqual(body.pos, { x: sitting.seating.spots[i].x, z: sitting.seating.spots[i].z }));
});

test('lap also works after sitting separately on any bench; mismatched seats and moving away reject it', () => {
  const { room, clients } = fixture();
  room.world = worldCollision({ objects: { bench: [{ id: 'bench', x: 2, z: 3, r: .9, s: 1, v: 0 }] }, ponds: [], walkRadius: 40 });
  room.state.bodies.forEach((body, i) => { body.seat = 1 - i; body.pos = { ...room.world.seats[1 - i] }; });
  room.inputs = [{ ...IDLE_INPUT, seat: 1 }, { ...IDLE_INPUT, seat: 0 }];
  room.handle(clients[1], { type: 'propose', kind: 'regazo' });
  room.state.bodies[0].seat = null;
  room.handle(clients[0], { type: 'respond', accept: true });
  assert.equal(room.state.together, null);
  room.state.bodies[0].seat = 1;
  start(room, clients, 'regazo');
  assert.equal(room.state.together.kind, 'regazo');
  assert.equal(room.state.together.x, room.world.seats[1].x, 'anchor stays at his existing side');
  assert.deepEqual(room.inputs.map(input => input.seat), [null, null], 'old seat inputs cannot reseat them after leaving');
});

test('an accepted invitation keeps its chosen seat and cannot silently switch destinations', () => {
  const { room, clients } = fixture();
  room.world = worldCollision({ objects: { bench: [{ id: 'one', x: 0, z: 2, r: 0, s: 1 }, { id: 'two', x: 4, z: 2, r: 0, s: 1 }] }, ponds: [], walkRadius: 40 });
  room.state.bodies[0].pos = { x: 3.6, z: 1 };
  room.handle(clients[0], { type: 'propose', kind: 'sentados', bench: 1 });
  assert.equal(room.proposal.bench, 1);
  room.state.bodies[0].pos = { x: 4, z: 1 };
  room.handle(clients[1], { type: 'respond', accept: true });
  assert.equal(room.state.together.seating.spots[0].bench, 1);
  const t = room.state.together;
  room.handle(clients[1], { type: 'togetherEnd' }); assert.equal(room.state.together, null);
  assert.deepEqual(room.state.bodies[0].pos, { x: 4, z: 1 }, 'cancelling the walk never teleports to the seat');
});

test('con el conejito dorado en brazos se corre más rápido', () => {
  const run = (boost) => {
    const body = () => ({ pos: { x: 0, z: 0 }, vel: { x: 0, z: 0 }, yaw: 0, speed: 0, offering: false, handSide: 'right', seat: null, cuddling: false });
    const state = { bodies: [body(), body()], holding: false, together: null, boost };
    state.bodies[1].pos = { x: 50, z: 0 };
    const input = { move: { x: 0, z: 1 }, offerHand: false };
    for (let i = 0; i < 120; i++) stepCouple(state, DEFAULT_BODY_PARAMS, [input, { move: { x: 0, z: 0 }, offerHand: false }], 1 / 60);
    return state.bodies[0].pos.z;
  };
  assert.ok(Math.abs(run([GOLDEN_BOOST, 1]) / run([1, 1]) - GOLDEN_BOOST) < 0.05);
});

test('él le puede pedir que lo tumbe; empieza cuando ella acepta', () => {
  const { room, clients } = fixture();
  room.handle(clients[0], { type: 'together', kind: 'tumbar' });
  assert.equal(room.state.together, null, 'él no lo hace directo');
  room.handle(clients[0], { type: 'propose', kind: 'tumbar' });
  assert.equal(room.state.together, null);
  room.handle(clients[1], { type: 'respond', accept: true });
  assert.equal(room.state.together.kind, 'tumbar');
});

test('al levantarse de tumbado, él queda donde tenía la cadera y ella a su lado, mirándolo', () => {
  const { room, clients } = fixture();
  room.handle(clients[1], { type: 'together', kind: 'tumbar' });
  const t = room.state.together;
  assert.equal(t.kind, 'tumbar');
  room.state.together.startedAt = performance.now() - 10_000;
  room.handle(clients[0], { type: 'togetherEnd' });
  assert.equal(room.state.together, null);
  room.state.bodies.forEach((body, i) => assert.deepEqual(body.pos, tackleExit(t, i).pos));
});

test('de picnic, cada mordisco se le cuenta solo al otro; fuera del picnic, nada', () => {
  const sent = [[], []];
  const { room, clients } = fixture();
  clients.forEach((client, i) => { client.send = (message) => sent[i].push(message); });
  room.handle(clients[0], { type: 'picnicBite', bites: 1 });
  assert.equal(sent[1].length, 0);
  start(room, clients, 'picnic');
  sent[0].length = sent[1].length = 0;
  room.handle(clients[0], { type: 'picnicBite', bites: 2 });
  assert.deepEqual(sent[1], [{ type: 'picnicBite', seat: 0, bites: 2 }]);
  assert.equal(sent[0].length, 0);
});

test('de picnic quedan sentados; de ahí se acuestan, comen o vuelven a sentarse (cualquiera de los dos)', () => {
  const { room, clients } = fixture();
  start(room, clients, 'picnic');
  assert.equal(room.state.together.variant, 0);
  room.state.together.startedAt = performance.now() - 5000;
  room.handle(clients[1], { type: 'togetherVariant', variant: 2 });
  assert.equal(room.state.together.variant, 2);
  room.handle(clients[0], { type: 'togetherVariant', variant: 0 });
  assert.equal(room.state.together.variant, 0);
  room.handle(clients[0], { type: 'togetherVariant', variant: 1 });
  assert.equal(room.state.together.variant, 1);
  room.handle(clients[0], { type: 'togetherVariant', variant: 7 });
  assert.equal(room.state.together.variant, 1);
});

test('the campfire log also offers lap after sitting and keeps its original direction', () => {
  const { room, clients } = fixture();
  room.state.together = { kind: 'fogata', x: 2, z: 3, yaw: .9, startedAt: performance.now() - 5000, variant: 0 };
  start(room, clients, 'regazo');
  assert.equal(room.state.together.kind, 'regazo');
  assert.equal(room.state.together.yaw, .9);
  assert.equal(room.state.together.seating.spots.length, 2);
  room.state.together.startedAt = performance.now() - 5000;
  start(room, clients, 'sentados');
  assert.equal(room.state.together.kind, 'sentados');
});

test('the server rejects seating invitations from across the room', () => {
  const { room, clients } = fixture();
  room.world = worldCollision({ objects: { bench: [{ id: 'bench', x: 0, z: 4, r: 0, s: 1 }] }, ponds: [], walkRadius: 40 });
  room.handle(clients[0], { type: 'propose', kind: 'sentados', bench: 0 });
  assert.equal(room.proposal, null);
  room.state.bodies[0].pos = { x: -.22, z: 5.9 };
  room.handle(clients[0], { type: 'propose', kind: 'sentados', bench: 0 });
  assert.equal(room.proposal.kind, 'sentados');
  room.state.bodies[0].pos.z = 6.1;
  room.handle(clients[1], { type: 'respond', accept: true });
  assert.equal(room.state.together, null, 'distance is checked again on acceptance');
});

test('the single seated interaction switches shoulder posture only after arrival and shares it with both phones', () => {
  const { room, clients } = fixture();
  const sent = [[], []]; clients.forEach((client, i) => { client.send = message => sent[i].push(structuredClone(message)); });
  room.world = worldCollision({ objects: { bench: [{ id: 'bench', x: 0, z: 1.2, r: 0, s: 1 }] }, ponds: [], walkRadius: 40 });
  start(room, clients, 'sentados');
  const seated = room.state.together, anchor = [seated.x, seated.z, seated.yaw];
  room.handle(clients[1], { type: 'togetherVariant', variant: 1 }); assert.equal(seated.variant, 0);
  seated.startedAt = performance.now() - 5000;
  room.handle(clients[1], { type: 'togetherVariant', variant: 1 });
  assert.equal(seated.variant, 1); assert.deepEqual(sent[0].at(-1), sent[1].at(-1));
  assert.deepEqual([seated.x, seated.z, seated.yaw], anchor);
  room.handle(clients[0], { type: 'togetherVariant', variant: 9 }); assert.equal(seated.variant, 1);
  room.handle(clients[0], { type: 'togetherVariant', variant: 0 }); assert.equal(seated.variant, 0);
  start(room, clients, 'regazo'); assert.equal(room.state.together.kind, 'regazo');
  room.handle(clients[1], { type: 'togetherVariant', variant: 1 }); assert.equal(room.state.together.variant, 0);
});


test('either phone can lean on his shoulder only when both are independently seated, and either can release it', () => {
  const { room, clients } = fixture();
  room.world = worldCollision({ objects: { bench: [{ id: 'bench', x: 0, z: 0, r: 0, s: 1 }] }, ponds: [], walkRadius: 40 });
  room.inputs = [{ ...IDLE_INPUT, seat: 0 }, { ...IDLE_INPUT, seat: 1 }];
  const sent = [[], []]; clients.forEach((c, i) => { c.send = m => sent[i].push(m); });
  room.state.bodies[0].seat = 0;
  room.handle(clients[0], { type: 'seatedShoulder', leaning: true });
  assert.equal(sent[0].length, 0, 'one seated person is not enough');
  room.state.bodies[1].seat = 1;
  room.handle(clients[0], { type: 'seatedShoulder', leaning: true });
  assert.deepEqual(room.inputs.map(input => input.cuddle), [true, true]);
  assert.deepEqual(sent[0], sent[1]); assert.equal(room.state.together, null);
  room.handle(clients[1], { type: 'seatedShoulder', leaning: false });
  assert.deepEqual(room.inputs.map(input => input.cuddle), [false, false]);
  room.state.bodies[0].seat = null;
  room.handle(clients[1], { type: 'seatedShoulder', leaning: true });
  assert.deepEqual(room.inputs.map(input => input.cuddle), [false, false]);
});

test('al empezar cualquier interacción, se suelta el animalito que alguno tenga en brazos (y los demás siguen en lo suyo)', () => {
  const { room, clients } = fixture();
  room.critters = [{ id: 1, heldBy: 1, mode: 'held' }, { id: 2, heldBy: null, mode: 'flee' }];
  start(room, clients, 'abrazo');
  assert.equal(room.state.together.kind, 'abrazo');
  assert.equal(room.critters[0].heldBy, null);
  assert.equal(room.critters[0].mode, 'idle');
  assert.equal(room.critters[1].mode, 'flee');
});
