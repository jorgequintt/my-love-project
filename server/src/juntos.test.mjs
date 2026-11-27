import { test } from 'node:test';
import assert from 'node:assert/strict';
import { Room } from './Room.ts';
import { CARRY_DROP_AHEAD, lapExit, tackleExit } from '../../shared/src/together.ts';
import { lapSofa } from '../../shared/src/world/cottage.ts';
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

test('en sus piernas: solo junto al sofá del fuego; al levantarse quedan delante del sofá', () => {
  const sofa = lapSofa(HOUSE);
  const far = fixture([{ x: sofa.x + 10, z: sofa.z }, { x: sofa.x + 10.5, z: sofa.z }]);
  start(far.room, far.clients, 'regazo');
  assert.equal(far.room.state.together, null);
  const { room, clients } = fixture([{ x: sofa.x + 1, z: sofa.z }, { x: sofa.x + 1.2, z: sofa.z + 0.5 }]);
  start(room, clients, 'regazo');
  const t = room.state.together;
  assert.equal(t.kind, 'regazo');
  assert.deepEqual([t.x, t.z, t.yaw], [sofa.x, sofa.z, sofa.yaw]);
  room.handle(clients[1], { type: 'togetherEnd' });
  assert.equal(room.state.together, null);
  room.state.bodies.forEach((body, i) => assert.deepEqual(body.pos, lapExit(t, i).pos));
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
  room.handle(clients[1], { type: 'togetherVariant', variant: 2 });
  assert.equal(room.state.together.variant, 2);
  room.handle(clients[0], { type: 'togetherVariant', variant: 0 });
  assert.equal(room.state.together.variant, 0);
  room.handle(clients[0], { type: 'togetherVariant', variant: 1 });
  assert.equal(room.state.together.variant, 1);
  room.handle(clients[0], { type: 'togetherVariant', variant: 7 });
  assert.equal(room.state.together.variant, 1);
});
