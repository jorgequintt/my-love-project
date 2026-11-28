import { after, test } from 'node:test';
import assert from 'node:assert/strict';
import { readFile } from 'node:fs/promises';
import { createServer } from 'vite';
import { GLTFLoader } from 'three/examples/jsm/loaders/GLTFLoader.js';
import { PerspectiveCamera, Quaternion, Vector3 } from 'three';

// Exercise the shipped GLBs and the same rig/animator as the game, including skin geometry and arm IK.
globalThis.ProgressEvent ??= class ProgressEvent { constructor(type, values) { Object.assign(this, { type }, values); } };
const server = await createServer({ root: new URL('../../', import.meta.url).pathname, server: { middlewareMode: true }, appType: 'custom' });
after(() => server.close());
const { CharacterRig } = await server.ssrLoadModule('/src/characters/CharacterRig.ts');
const { TogetherAnimator, togetherShot } = await server.ssrLoadModule('/src/couple/together.ts');
const { OPEN_WORLD } = await server.ssrLoadModule('/@fs/' + new URL('../../../shared/src/simulation.ts', import.meta.url).pathname);
const loader = new GLTFLoader();
const models = await Promise.all(['el', 'ella'].map(async who => {
  const buffer = await readFile(new URL(`../../public/models/placeholder-${who}.glb`, import.meta.url));
  return loader.parseAsync(buffer.buffer.slice(buffer.byteOffset, buffer.byteOffset + buffer.byteLength), '');
}));
const makeRigs = () => models.map(model => new CharacterRig(model));
const bone = (rig, name) => rig.boneWorld(name, new Vector3());
const face = rig => new Vector3(0, 0, 1).applyQuaternion(rig.root.quaternion);
function geometryFloor(rig) {
  let min = Infinity;
  const point = new Vector3();
  rig.root.traverse(mesh => {
    if (!mesh.isSkinnedMesh) return;
    for (let i = 0; i < mesh.geometry.attributes.position.count; i++) min = Math.min(min, mesh.getVertexPosition(i, point).applyMatrix4(mesh.matrixWorld).y);
  });
  return min;
}
function step(rigs, animator, together, time, ground = 0) {
  rigs.forEach((rig, i) => {
    rig.root.position.set(i ? 1.7 : -1.7, ground, .45);
    rig.root.rotation.set(0, i ? Math.PI / 2 : -Math.PI / 2, 0);
    if (!together || !['cama', 'picnic', 'beso', 'manos'].includes(together.kind)) rig.animate({ mode: 'walk', speed: 0 }, 1 / 60);
  });
  animator.apply(rigs, together, time, ground, 1 / 60);
  animator.arms(rigs);
  rigs.forEach(rig => rig.applyArmIK(1 / 60));
}
function settle(kind, variant = 0, yaw = 0, ground = 0) {
  const rigs = makeRigs(), animator = new TogetherAnimator();
  const together = { kind, variant, yaw, x: 0, z: 0, startedAt: 1 };
  // (El picnic empieza extendiendo la manta: 2,4 s más antes de acostarse.)
  for (let n = 0; n < 480; n++) step(rigs, animator, together, n / 60, ground);
  return { rigs, animator, together };
}

test('picnic faces inward, uses the nearby arms and rests above the blanket', async () => {
  // La pose de fábrica: lo que Jorge corrige en el estudio de poses (authoredPoses.json) puede mover las manos a propósito.
  const { authoredPoses: saved, replacePoseLibrary: replace } = await server.ssrLoadModule('/src/couple/poseLibrary.ts');
  const kept = structuredClone(saved);
  replace({ version: 1, poses: {} });
  try {
  for (const yaw of [0, Math.PI / 2, 2.8]) {
    // (Acostados: la variante 2; la 0 es sentados.)
    const { rigs: [him, her] } = settle('picnic', 2, yaw, .3);
    assert(face(her).dot(bone(him, 'Chest').sub(bone(her, 'Chest'))) > .15, 'she must face him');
    assert(bone(her, 'RightHand').distanceTo(bone(him, 'Chest')) < .14, 'her upper hand rests on his chest');
    assert(bone(him, 'RightHand').distanceTo(bone(her, 'Chest')) < .15, `his nearby arm embraces her (${bone(him, 'RightHand').distanceTo(bone(her, 'Chest')).toFixed(3)} at yaw ${yaw})`);
    for (const rig of [him, her]) assert(geometryFloor(rig) >= .3 - .005, 'skin must stay above the ground');
  }
  } finally {
    replace(kept);
  }
});

test('all bed poses keep skin and elbows above the mattress, including a rotated bed', () => {
  for (const variant of [0, 1, 2]) for (const yaw of [0, Math.PI / 2]) {
    const { rigs } = settle('cama', variant, yaw, .06);
    for (const rig of rigs) {
      assert(geometryFloor(rig) > .06 + .55 + .055, `bed ${variant}: skin clips the mattress`);
      for (const side of ['Left', 'Right']) assert(bone(rig, `${side}LowerArm`).y >= .06 + .55 + .075, 'elbow below bedding');
    }
    if (variant === 1) assert(face(rigs[0]).dot(face(rigs[1])) > .95, 'spooning faces the same way');
    if (variant === 2) {
      assert(face(rigs[0]).dot(face(rigs[1])) < -.9, 'face-to-face must face inward');
      assert(bone(rigs[0], 'Head').distanceTo(bone(rigs[1], 'Head')) < .32, 'faces should be close');
    }
  }
});

test('picnic sits before reclining and keeps knees and feet above the ground throughout entry', () => {
  const rigs = makeRigs(), animator = new TogetherAnimator();
  const together = { kind: 'picnic', variant: 0, yaw: 0, x: 0, z: 0, startedAt: 1 };
  for (let n = 0; n <= 180; n++) {
    const t = n / 60;
    step(rigs, animator, together, t);
    for (const rig of rigs) {
      if (t <= 1.05) assert(new Vector3(0, 1, 0).applyQuaternion(rig.root.quaternion).y > .999, 'must sit upright before reclining');
      for (const name of ['LeftLowerLeg', 'RightLowerLeg', 'LeftFoot', 'RightFoot']) assert(bone(rig, name).y >= .015, `${name} underground at ${t}`);
    }
  }
});

test('picnic gets up through sitting and releases the animation on raised ground', () => {
  const { rigs, animator } = settle('picnic', 0, 0, .3);
  for (let n = 0; n < 140; n++) step(rigs, animator, null, 0, .3);
  assert.equal(animator.busy, false);
  for (const rig of rigs) {
    assert(new Vector3(0, 1, 0).applyQuaternion(rig.root.quaternion).y > .999);
    assert(Math.abs(rig.root.position.y - .3) < .025);
  }
});

test('game cameras fit both bodies in the iPhone 7 portrait viewport', () => {
  // (El picnic ya no tiene toma propia: usa la cámara de siempre, JU-123.)
  for (const kind of ['cama']) {
    const { rigs, together } = settle(kind, 0, Math.PI / 2);
    const camera = new PerspectiveCamera(45, 375 / 667, .1, 100);
    const look = new Vector3();
    togetherShot(together, 5, 0, camera.position, look, OPEN_WORLD);
    camera.lookAt(look); camera.updateMatrixWorld(true);
    for (const rig of rigs) for (const name of ['Head', 'LeftFoot', 'RightFoot', 'LeftHand', 'RightHand']) {
      const p = bone(rig, name).project(camera);
      assert(Math.abs(p.x) < .92 && Math.abs(p.y) < .85, `${kind}: ${name} cropped (${p.x}, ${p.y})`);
    }
  }
});

const { authoredPoses, replacePoseLibrary, blendCorrection, ensurePoseKeyframe, samplePoseTimeline } = await server.ssrLoadModule('/src/couple/poseLibrary.ts');

test('authored bone corrections run after the normal animator, do not accumulate, and release cleanly', () => {
  const saved = structuredClone(authoredPoses);
  try {
    const { rigs, animator, together } = settle('cama');
    rigs.forEach(rig => { rig.capturePoseBaseline = true; });
    const q = [0, Math.sin(.18), 0, Math.cos(.18)];
    replacePoseLibrary({ version: 1, poses: { 'cama:0': [{}, { bones: { Head: q } }] } });
    for (let n = 0; n < 120; n++) {
      step(rigs, animator, together, 5);
      const rig = rigs[1], expected = rig.poseBaseline.bones.Head.rotation.clone().multiply(new Quaternion(...q));
      assert(rig.editableBone('Head').quaternion.angleTo(expected) < 1e-6);
    }
    replacePoseLibrary({ version: 1, poses: {} }); step(rigs, animator, together, 5);
    assert(rigs[1].editableBone('Head').quaternion.angleTo(rigs[1].poseBaseline.bones.Head.rotation) < 1e-6);
  } finally { replacePoseLibrary(saved); }
});

test('root edits pivot at the pelvis and follow the interaction heading in the actual game renderer', () => {
  const saved = structuredClone(authoredPoses);
  try {
    for (const yaw of [0, Math.PI / 2, 2.8]) {
      replacePoseLibrary({ version: 1, poses: { picnic: [{ root: { position: [.12, .06, -.1], rotation: [Math.sin(.1), 0, 0, Math.cos(.1)] } }, {}] } });
      const { rigs, animator, together } = settle('picnic', 2, yaw);
      // (Ya acostados: el picnic extiende la manta y se acuesta despacio, unos 6,3 s.)
      rigs[0].capturePoseBaseline = true; step(rigs, animator, together, 8.5);
      const expected = rigs[0].poseBaseline.hip.clone().add(new Vector3(.12, .06, -.1).applyAxisAngle(new Vector3(0, 1, 0), yaw));
      assert(bone(rigs[0], 'Hips').distanceTo(expected) < 1e-5);
    }
  } finally { replacePoseLibrary(saved); }
});

test('draggable hands and feet reach edited targets without changing limb lengths', () => {
  const saved = structuredClone(authoredPoses);
  try {
    replacePoseLibrary({ version: 1, poses: {} });
    const { rigs, animator, together } = settle('cama'); const rig = rigs[0]; rig.capturePoseBaseline = true;
    const lengths = ['Arm', 'Leg'].map((limb, i) => [bone(rig, `LeftUpper${limb}`).distanceTo(bone(rig, `LeftLower${limb}`)), bone(rig, `LeftLower${limb}`).distanceTo(bone(rig, i ? 'LeftFoot' : 'LeftHand'))]);
    replacePoseLibrary({ version: 1, poses: { 'cama:0': [{ ik: { LeftHand: { target: [.025, .025, 0] }, LeftFoot: { target: [.015, .025, 0] } } }, {}] } });
    step(rigs, animator, together, 5);
    for (const [i, name] of ['LeftHand', 'LeftFoot'].entries()) {
      const offset = i ? new Vector3(.015, .025, 0) : new Vector3(.025, .025, 0);
      const target = rig.root.localToWorld(rig.poseBaseline.bones[name].position.clone().add(offset));
      assert(bone(rig, name).distanceTo(target) < .001);
      const limb = i ? 'Leg' : 'Arm';
      assert(Math.abs(bone(rig, `LeftUpper${limb}`).distanceTo(bone(rig, `LeftLower${limb}`)) - lengths[i][0]) < 1e-6);
      assert(Math.abs(bone(rig, `LeftLower${limb}`).distanceTo(bone(rig, name)) - lengths[i][1]) < 1e-6);
    }
  } finally { replacePoseLibrary(saved); }
});

test('bed changes fade removed pins and interpolate quaternion corrections through the shortest arc', () => {
  const start = { bones: { Head: [0, Math.sin(1.5), 0, Math.cos(1.5)] }, ik: { LeftHand: { target: [.1, 0, 0], pole: [0, 1, 0] } } };
  const end = { bones: { Head: [0, -Math.sin(1.5), 0, Math.cos(1.5)] } };
  const middle = blendCorrection(start, end, .5), finished = blendCorrection(start, end, 1);
  assert(Math.abs(middle.bones.Head[1]) > .99);
  assert.equal(middle.ik.LeftHand.weight, .5);
  assert.equal(finished.ik.LeftHand.weight, 0);
});


test('every game interaction is selectable and saveable in the editor, including sitting on his lap', async () => {
  const { TOGETHER_REACH } = await server.ssrLoadModule('/@fs/' + new URL('../../../shared/src/together.ts', import.meta.url).pathname);
  const { POSE_IDS, validatePoseLibrary } = await import('./poseSchema.mjs');
  const { poseId } = await server.ssrLoadModule('/src/couple/poseLibrary.ts');
  for (const kind of Object.keys(TOGETHER_REACH)) {
    const id = poseId({ kind, variant: 0 });
    assert(POSE_IDS.includes(id), `${kind} missing from editor`);
    validatePoseLibrary({ version: 1, poses: { [id]: [{}, {}] } });
  }
  const saved = structuredClone(authoredPoses);
  try {
    const { rigs, animator, together } = settle('regazo');
    rigs[1].capturePoseBaseline = true;
    const rotation = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .2);
    replacePoseLibrary({ version: 1, poses: { regazo: [{}, { bones: { Head: rotation.toArray() } }] } });
    step(rigs, animator, together, 5);
    const expected = rigs[1].poseBaseline.bones.Head.rotation.clone().multiply(rotation);
    assert(rigs[1].editableBone('Head').quaternion.angleTo(expected) < 1e-6);
  } finally { replacePoseLibrary(saved); }
});

test('tackle keyframes preserve saved poses, interpolate smoothly, and serialize without changing other actions', async () => {
  const { validatePoseLibrary } = await import('./poseSchema.mjs');
  const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .6).toArray();
  const doc = { version: 1, poses: { tumbar: [{ bones: { Head: q }, ik: { LeftHand: { target: [.1, 0, 0] } } }, {}], picnic: [{ root: { position: [.1, 0, 0] } }, {}] } };
  const original = structuredClone(doc.poses);
  ensurePoseKeyframe(doc, .7);
  assert.deepEqual(doc.poses, original);
  for (const t of [0, .1, .3, .45, 1.2, 7]) {
    const u = Math.min(t / .45, 1), weight = u * u * (3 - 2 * u);
    const actual = samplePoseTimeline(doc, 'tumbar', t)[0], expected = blendCorrection({}, original.tumbar[0], weight);
    assert(new Quaternion(...actual.bones.Head).angleTo(new Quaternion(...expected.bones.Head)) < 1e-6);
    assert(new Vector3(...actual.ik.LeftHand.target).distanceTo(new Vector3(...expected.ik.LeftHand.target)) < 1e-10);
    assert(Math.abs(actual.ik.LeftHand.weight - expected.ik.LeftHand.weight) < 1e-10);
  }
  ensurePoseKeyframe(doc, 0).pair[1].root = { position: [.2, .1, 0] };
  assert.equal(ensurePoseKeyframe(doc, 0), doc.timelines.tumbar[0]);
  const restored = validatePoseLibrary(JSON.parse(JSON.stringify(doc)));
  assert.deepEqual(samplePoseTimeline(restored, 'tumbar', 0)[1].root.position, [.2, .1, 0]);
  assert.deepEqual(samplePoseTimeline(restored, 'tumbar', .225)[1].root.position, [.1, .05, 0]);
  assert.equal(samplePoseTimeline(restored, 'picnic', .2), undefined);
  assert.deepEqual(restored.poses, original);
});

test('tackle corrections apply fully at time zero and during the fall in the real rigs, without accumulation', async () => {
  const saved = structuredClone(authoredPoses);
  try {
    const doc = { version: 1, poses: {} };
    const q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .25);
    for (const t of [0, .3, .7]) {
      const key = ensurePoseKeyframe(doc, t);
      key.pair[1] = { bones: { Head: q.toArray() }, root: { position: [.05, .1, 0] } };
    }
    replacePoseLibrary(JSON.parse(JSON.stringify(doc)));
    for (const yaw of [0, Math.PI / 2]) {
      const rigs = makeRigs(), animator = new TogetherAnimator(); rigs.forEach(rig => { rig.capturePoseBaseline = true; });
      const together = { kind: 'tumbar', variant: 0, x: 0, z: 0, yaw, startedAt: 1 };
      for (const t of [0, .3, .7, 5, 0, .7]) {
        for (let n = 0; n < 12; n++) step(rigs, animator, together, t);
        const rig = rigs[1], patch = samplePoseTimeline(doc, 'tumbar', t)[1];
        const expected = rig.poseBaseline.bones.Head.rotation.clone().multiply(new Quaternion(...(patch.bones?.Head ?? [0, 0, 0, 1])));
        assert(rig.editableBone('Head').quaternion.angleTo(expected) < 1e-6, `head at ${t}`);
        const hip = rig.poseBaseline.hip.clone().add(new Vector3(...(patch.root?.position ?? [0, 0, 0])).applyAxisAngle(new Vector3(0, 1, 0), yaw));
        assert(bone(rig, 'Hips').distanceTo(hip) < 1e-6, `body at ${t}`);
      }
      // Releasing a timeline must not leave a body offset or bone rotation on walking.
      for (let n = 0; n < 240; n++) step(rigs, animator, null, 0);
      assert(rigs[1].editableBone('Head').quaternion.angleTo(rigs[1].poseBaseline.bones.Head.rotation) < 1e-6);
    }
    replacePoseLibrary({ version: 1, poses: {} });
    assert.equal(authoredPoses.timelines, undefined);
  } finally { replacePoseLibrary(saved); }
});

test('standing chains retain full arm contact and the previous pose on the first frame', () => {
  const saved = structuredClone(authoredPoses);
  try {
    replacePoseLibrary({ version: 1, poses: {} });
    for (const [from, to] of [['abrazo', 'beso'], ['manos', 'abrazo'], ['beso', 'manos']]) {
      const { rigs, animator, together } = settle(from);
      const anchors = rigs.map(rig => rig.root.matrixWorld.clone());
      const contacts = rigs.map((rig, i) => rig.captureArmContacts(anchors[1 - i]));
      const changed = { ...together, kind: to, startedAt: 9 };
      step(rigs, animator, changed, 0);
      rigs.forEach((rig, i) => {
        const actual = rig.captureArmContacts(rigs[1 - i].root.matrixWorld);
        for (const side of ['Left', 'Right']) {
          assert(actual[side].goal > .99, `${from} -> ${to}: arm released`);
          assert(actual[side].target.distanceTo(contacts[i][side].target) < 1e-5, `${from} -> ${to}: contact jumped ${actual[side].target.distanceTo(contacts[i][side].target)}: ${actual[side].target.toArray()} vs ${contacts[i][side].target.toArray()}`);
        }
      });
      for (let n = 1; n <= 60; n++) step(rigs, animator, changed, n / 60);
      assert(rigs.every(rig => Number.isFinite(rig.root.position.x)));
    }
  } finally { replacePoseLibrary(saved); }
});

test('walking to bed stays upright and does not apply the saved lying pose before arrival', () => {
  const saved = structuredClone(authoredPoses);
  try {
    replacePoseLibrary({ version: 1, poses: { 'cama:0': [{ root: { position: [0, .5, 0] } }, {}] } });
    const rigs = makeRigs(), animator = new TogetherAnimator(); rigs.forEach(rig => { rig.capturePoseBaseline = true; });
    const approach = { paths: [[{ x: -2, z: 1 }, { x: -1.2, z: .3 }], [{ x: 2, z: 1 }, { x: 1.2, z: .3 }]], yaws: [0, 0], facing: [-Math.PI / 2, Math.PI / 2], duration: 2 };
    const together = { kind: 'cama', variant: 0, x: 0, z: 0, yaw: 0, startedAt: 1, approach };
    for (const time of [-2.2, -1, -.01]) {
      step(rigs, animator, together, time);
      rigs.forEach(rig => {
        assert(new Vector3(0, 1, 0).applyQuaternion(rig.root.quaternion).y > .999);
        assert(Math.abs(rig.root.position.y) < 1e-6);
        const arms = rig.captureArmContacts(rig.root.matrixWorld);
        assert.equal(arms.Left.goal, 0); assert.equal(arms.Right.goal, 0);
      });
      assert.equal(togetherShot(together, time, 0, new Vector3(), new Vector3(), OPEN_WORLD), false);
    }
  } finally { replacePoseLibrary(saved); }
});

test('walking to a seat stays upright; changing between sitting and lap never stands them up or jumps roots', () => {
  const saved = structuredClone(authoredPoses);
  replacePoseLibrary({ version: 1, poses: {} });
  try {
    const rigs = makeRigs(), animator = new TogetherAnimator();
    const seating = { spots: [{ x: -.22, z: 0, yaw: 0, bench: 0 }, { x: .22, z: 0, yaw: 0, bench: 0 }] };
    const approach = { paths: [[{ x: -1, z: 2 }, { x: -.22, z: .62 }], [{ x: 1, z: 2 }, { x: .22, z: .62 }]], yaws: [0, 0], facing: [0, 0], duration: 2 };
    const sitting = { kind: 'sentados', variant: 0, yaw: 0, x: 0, z: 0, startedAt: 1, seating, approach };
    for (let n = -120; n < 0; n++) {
      step(rigs, animator, sitting, n / 60);
      rigs.forEach(rig => assert.equal(rig.sitting, false));
    }
    for (let n = 0; n < 150; n++) step(rigs, animator, sitting, n / 60);
    rigs.forEach(rig => assert(rig.sitting));
    const lap = { ...sitting, kind: 'regazo', x: -.22, startedAt: 2, approach: undefined };
    const beside = { ...sitting, startedAt: 3, approach: undefined };
    for (const next of [lap, beside]) {
      let previous = rigs.map(rig => rig.root.position.clone());
      for (let n = 0; n < 120; n++) {
        step(rigs, animator, next, n / 60);
        rigs.forEach((rig, i) => {
          assert(rig.sitting, 'seated blend must stay seated');
          assert(rig.root.position.distanceTo(previous[i]) < .06, `root jumped at ${next.kind}/${n}`);
        });
        previous = rigs.map(rig => rig.root.position.clone());
      }
    }
  } finally { replacePoseLibrary(saved); }
});

test('seat, lap and campfire leave the camera position and target under player control', () => {
  for (const kind of ['sentados', 'regazo', 'fogata']) {
    const position = new Vector3(8, 6, 9), look = new Vector3(1, .5, 2);
    assert.equal(togetherShot({ kind, x: 0, z: 0, yaw: 1, startedAt: 1, variant: 0 }, 5, 0, position, look, OPEN_WORLD), false);
    assert.deepEqual(position.toArray(), [8, 6, 9]); assert.deepEqual(look.toArray(), [1, .5, 2]);
  }
});

test('both seated characters rest their hands over their thighs, including after returning from lap', () => {
  const saved = structuredClone(authoredPoses);
  replacePoseLibrary({ version: 1, poses: {} });
  try {
    for (const yaw of [0, Math.PI / 2]) {
      const { rigs, animator, together } = settle('sentados', 0, yaw);
      const checkHands = () => rigs.forEach(rig => {
        const hips = bone(rig, 'Hips'), forward = face(rig);
        for (const side of ['Left', 'Right']) {
          const hand = bone(rig, `${side}Hand`), delta = hand.clone().sub(hips);
          assert(delta.dot(forward) > .14 * rig.height, 'hand must rest forward over the thigh');
          assert(hand.y > hips.y, 'hand must stay above the lap, not hanging beside the body');
        }
      });
      checkHands();
      const lap = { ...together, kind: 'regazo', startedAt: 2 };
      for (let n = 0; n < 180; n++) step(rigs, animator, lap, n / 60);
      const beside = { ...together, startedAt: 3 };
      for (let n = 0; n < 180; n++) step(rigs, animator, beside, n / 60);
      checkHands();
    }
  } finally { replacePoseLibrary(saved); }
});

test('the seated shoulder pose leans toward him, keeps his hand on her shoulder, and releases cleanly', () => {
  const saved = structuredClone(authoredPoses);
  replacePoseLibrary({ version: 1, poses: {} });
  try {
    for (const yaw of [0, Math.PI / 2]) {
      const { rigs, animator, together } = settle('sentados', 0, yaw);
      const head = bone(rigs[1], 'Head'), roots = rigs.map(rig => rig.root.position.clone());
      const toward = roots[0].clone().sub(roots[1]).normalize();
      const shoulder = { ...together, variant: 1 };
      for (let n = 0; n < 180; n++) step(rigs, animator, shoulder, 8 + n / 60);
      assert(bone(rigs[1], 'Head').sub(head).dot(toward) > .03, 'her head leans toward his shoulder');
      rigs.forEach((rig, i) => { assert(rig.sitting); assert(rig.root.position.distanceTo(roots[i]) < 1e-5); });
      // (Ella a la derecha de él, como en los bancos: la mano derecha de él en el hombro derecho de ella.)
      const hand = bone(rigs[0], 'RightHand'), farShoulder = bone(rigs[1], 'RightUpperArm');
      assert(hand.distanceTo(farShoulder) < .18, 'his inside arm supports her far shoulder');
      const upright = { ...together, variant: 0 };
      for (let n = 0; n < 180; n++) step(rigs, animator, upright, 11 + n / 60);
      assert(bone(rigs[1], 'Head').distanceTo(head) < .015, 'no persistent lean after sitting upright again');
    }
  } finally { replacePoseLibrary(saved); }
});


test('the shoulder entry in the bone editor uses its own saved pose, also on independent seats', async () => {
  const { SeatedPoseAnimator, seatedSideToward } = await server.ssrLoadModule('/src/couple/seatedArms.ts');
  const { poseId } = await server.ssrLoadModule('/src/couple/poseLibrary.ts');
  assert.equal(poseId({ kind: 'sentados', variant: 1 }), 'sentados:hombro');
  assert.equal(poseId({ kind: 'sentados', variant: 0 }), 'sentados');
  const saved = structuredClone(authoredPoses), q = new Quaternion().setFromAxisAngle(new Vector3(0, 1, 0), .3);
  try {
    replacePoseLibrary({ version: 1, poses: { 'sentados:hombro': [{}, { bones: { Head: q.toArray() } }] } });
    const { rigs, animator, together } = settle('sentados', 1);
    rigs.forEach(rig => { rig.capturePoseBaseline = true; });
    step(rigs, animator, together, 8);
    let expected = rigs[1].poseBaseline.bones.Head.rotation.clone().multiply(q);
    assert(rigs[1].editableBone('Head').quaternion.angleTo(expected) < 1e-6);
    const seats = [{ x: -.22, z: 0, yaw: 0, bench: 0 }, { x: .22, z: 0, yaw: 0, bench: 0 }];
    const state = { bodies: seats.map((pos, i) => ({ pos, seat: i, cuddling: i === 1 })), holding: false };
    const native = new SeatedPoseAnimator();
    const frame = () => {
      rigs.forEach((rig, i) => {
        rig.root.position.set(seats[i].x, 0, seats[i].z); rig.root.rotation.set(0, 0, 0);
        rig.setSitting(true); rig.setLean(i === 1 && state.bodies[1].cuddling ? seatedSideToward(rig, rigs[0]) : 0);
        rig.animate({ mode: 'walk', speed: 0 }, 1 / 60);
      });
      native.apply(rigs, state, seats, 1 / 60);
      rigs.forEach(rig => rig.applyArmIK(1 / 60));
    };
    for (let n = 0; n < 180; n++) frame();
    expected = rigs[1].poseBaseline.bones.Head.rotation.clone().multiply(q);
    assert(rigs[1].editableBone('Head').quaternion.angleTo(expected) < 1e-6, 'native seats must use the same shoulder correction as the editor');
    state.bodies[1].cuddling = false;
    for (let n = 0; n < 180; n++) frame();
    assert(rigs[1].editableBone('Head').quaternion.angleTo(rigs[1].poseBaseline.bones.Head.rotation) < 1e-6, 'shoulder corrections release on sitting upright');
  } finally { replacePoseLibrary(saved); }
});


test('seat and shoulder inputs reach the room immediately even without movement', async () => {
  globalThis.location = new URL('http://localhost:5208/');
  const { Connection } = await server.ssrLoadModule('/src/net/Connection.ts');
  delete globalThis.location;
  const sent = [], net = Object.create(Connection.prototype);
  Object.assign(net, { lastInputKey: '', lastInputSentAt: 0, inputSeq: 0, send: message => sent.push(message) });
  const input = { move: { x: 0, z: 0 }, offerHand: false, seat: null, cuddle: false };
  net.sendInput(input); net.sendInput({ ...input, seat: 0 }); net.sendInput({ ...input, seat: 0, cuddle: true }); net.sendInput({ ...input, seat: 0, cuddle: true });
  assert.equal(sent.length, 3, 'only identical inputs wait for a heartbeat');
  assert.deepEqual(sent.map(message => [message.input.seat, message.input.cuddle]), [[null, false], [0, false], [0, true]]);
});
