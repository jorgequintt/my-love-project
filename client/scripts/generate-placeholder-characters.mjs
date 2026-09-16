import * as THREE from 'three';
import { GLTFExporter } from 'three/examples/jsm/exporters/GLTFExporter.js';
import { mkdir, writeFile } from 'node:fs/promises';

// GLTFExporter relies on the browser FileReader to assemble .glb files.
globalThis.FileReader ??= class {
  result = null;
  onloadend = null;
  readAsArrayBuffer(blob) {
    blob.arrayBuffer().then((buffer) => {
      this.result = buffer;
      this.onloadend?.();
    });
  }
};

const OUT_DIR = new URL('../public/models/', import.meta.url);

const X = new THREE.Vector3(1, 0, 0);
const Y = new THREE.Vector3(0, 1, 0);
const Z = new THREE.Vector3(0, 0, 1);
const P = (x, y, z = 0) => new THREE.Vector3(x, y, z);

// glTF convention: Y up, meters, character faces +Z, so its left side is +X.
// Every bone has an identity rest rotation (T-pose), which makes keyframes plain rotations from rest.
const HIERARCHY = [
  ['Hips', null],
  ['Spine', 'Hips'],
  ['Chest', 'Spine'],
  ['Neck', 'Chest'],
  ['Head', 'Neck'],
  ['LeftShoulder', 'Chest'],
  ['LeftUpperArm', 'LeftShoulder'],
  ['LeftLowerArm', 'LeftUpperArm'],
  ['LeftHand', 'LeftLowerArm'],
  ['RightShoulder', 'Chest'],
  ['RightUpperArm', 'RightShoulder'],
  ['RightLowerArm', 'RightUpperArm'],
  ['RightHand', 'RightLowerArm'],
  ['LeftUpperLeg', 'Hips'],
  ['LeftLowerLeg', 'LeftUpperLeg'],
  ['LeftFoot', 'LeftLowerLeg'],
  ['RightUpperLeg', 'Hips'],
  ['RightLowerLeg', 'RightUpperLeg'],
  ['RightFoot', 'RightLowerLeg'],
];

const SIDES = [
  ['Left', 1],
  ['Right', -1],
];

const CHARACTERS = [
  {
    file: 'placeholder-el.glb',
    name: 'El',
    height: 1.78,
    dancerRole: 'lead',
    shoulderHalf: 0.115,
    hipHalf: 0.052,
    skirt: false,
    colors: {
      skin: 0xc49a76,
      top: 0x2f3a4a,
      accent: 0x5a4632,
      legs: 0x3b3129,
      feet: 0x1f1a17,
      hair: 0x1c1714,
      eyes: 0x121014,
    },
  },
  {
    file: 'placeholder-ella.glb',
    name: 'Ella',
    height: 1.63,
    dancerRole: 'follow',
    shoulderHalf: 0.1,
    hipHalf: 0.055,
    skirt: true,
    colors: {
      skin: 0xd6ae8f,
      top: 0x6e2f3a,
      accent: 0x6e2f3a,
      legs: 0x2a2228,
      feet: 0x1f1a17,
      hair: 0x3a2418,
      eyes: 0x121014,
    },
  },
];

function jointPositions(c) {
  const H = c.height;
  const sw = c.shoulderHalf * H;
  const hw = c.hipHalf * H;
  const armY = 0.805 * H;
  const upper = 0.175 * H;
  const lower = 0.155 * H;
  const joints = {
    Hips: P(0, 0.52 * H),
    Spine: P(0, 0.585 * H),
    Chest: P(0, 0.68 * H),
    Neck: P(0, 0.835 * H),
    Head: P(0, 0.87 * H),
  };
  for (const [side, s] of SIDES) {
    joints[`${side}Shoulder`] = P(s * 0.035 * H, armY);
    joints[`${side}UpperArm`] = P(s * sw, armY);
    joints[`${side}LowerArm`] = P(s * (sw + upper), armY);
    joints[`${side}Hand`] = P(s * (sw + upper + lower), armY);
    joints[`${side}UpperLeg`] = P(s * hw, 0.5 * H);
    joints[`${side}LowerLeg`] = P(s * hw, 0.27 * H);
    joints[`${side}Foot`] = P(s * hw, 0.045 * H);
  }
  return joints;
}

function bodyParts(c, j) {
  const H = c.height;
  const k = c.colors;
  const part = (bone, a, b, w0, d0, w1, d1, color) => ({ bone, a, b, w0: w0 * H, d0: d0 * H, w1: w1 * H, d1: d1 * H, color });
  const parts = [
    part('Hips', P(0, 0.485 * H), P(0, 0.585 * H), 0.15, 0.095, 0.13, 0.085, c.skirt ? k.top : k.legs),
    part('Spine', P(0, 0.58 * H), P(0, 0.685 * H), 0.125, 0.085, 0.14, 0.09, k.top),
    part('Chest', P(0, 0.68 * H), P(0, 0.83 * H), 0.145, 0.1, 2 * c.shoulderHalf + 0.02, 0.085, k.top),
    part('Neck', P(0, 0.825 * H), P(0, 0.875 * H), 0.05, 0.05, 0.05, 0.05, k.skin),
    part('Head', P(0, 0.865 * H), P(0, 1.0 * H), 0.07, 0.09, 0.09, 0.105, k.skin),
    part('Head', P(0, 0.955 * H, -0.002 * H), P(0, 1.02 * H, -0.002 * H), 0.1, 0.125, 0.098, 0.12, k.hair),
  ];

  for (const [, s] of SIDES) {
    parts.push(part('Head', P(s * 0.02 * H, 0.945 * H, 0.045 * H), P(s * 0.02 * H, 0.945 * H, 0.056 * H), 0.018, 0.008, 0.018, 0.008, k.eyes));
  }

  if (c.skirt) {
    parts.push(part('Hips', P(0, 0.585 * H), P(0, 0.4 * H), 0.185, 0.115, 0.225, 0.155, k.top));
    parts.push(part('Head', P(0, 0.99 * H, -0.03 * H), P(0, 0.72 * H, -0.06 * H), 0.105, 0.05, 0.1, 0.035, k.hair));
    for (const [, s] of SIDES) {
      parts.push(part('Head', P(s * 0.045 * H, 0.96 * H, 0.01 * H), P(s * 0.047 * H, 0.82 * H, 0.005 * H), 0.02, 0.035, 0.018, 0.03, k.hair));
    }
  } else {
    parts.push(part('Hips', P(0, 0.585 * H), P(0, 0.47 * H), 0.15, 0.1, 0.165, 0.11, k.top));
    parts.push(part('Head', P(0, 0.99 * H, -0.035 * H), P(0, 0.9 * H, -0.045 * H), 0.095, 0.04, 0.095, 0.04, k.hair));
  }

  for (const [side, s] of SIDES) {
    const hand = j[`${side}Hand`];
    parts.push(part(`${side}UpperArm`, j[`${side}UpperArm`], j[`${side}LowerArm`], 0.058, 0.055, 0.045, 0.042, k.top));
    if (!c.skirt) {
      parts.push(part(`${side}UpperArm`, P(j[`${side}UpperArm`].x - s * 0.01 * H, j[`${side}UpperArm`].y), P(j[`${side}UpperArm`].x + s * 0.05 * H, j[`${side}UpperArm`].y), 0.08, 0.075, 0.075, 0.07, k.accent));
    }
    parts.push(part(`${side}LowerArm`, j[`${side}LowerArm`], hand, 0.045, 0.042, 0.034, 0.03, k.top));
    parts.push(part(`${side}Hand`, hand, P(hand.x + s * 0.085 * H, hand.y), 0.045, 0.02, 0.04, 0.016, c.skirt ? k.skin : k.accent));
    parts.push(part(`${side}UpperLeg`, j[`${side}UpperLeg`], j[`${side}LowerLeg`], 0.078, 0.08, 0.052, 0.055, k.legs));
    parts.push(part(`${side}LowerLeg`, j[`${side}LowerLeg`], P(j[`${side}LowerLeg`].x, 0.05 * H), 0.052, 0.055, 0.036, 0.04, c.skirt ? k.legs : k.feet));
    parts.push(part(`${side}Foot`, P(j[`${side}Foot`].x, 0.03 * H, -0.03 * H), P(j[`${side}Foot`].x, 0.02 * H, 0.105 * H), 0.048, 0.06, 0.042, 0.035, k.feet));
  }
  return parts;
}

function taperedBoxTriangles({ a, b, w0, d0, w1, d1 }) {
  const dir = b.clone().sub(a).normalize();
  const ref = Math.abs(dir.y) > 0.9 ? Z : Y;
  const u = dir.clone().cross(ref).normalize();
  const v = u.clone().cross(dir).normalize();
  const ring = (center, w, d) =>
    [
      [-1, -1],
      [1, -1],
      [1, 1],
      [-1, 1],
    ].map(([su, sv]) => center.clone().addScaledVector(u, (su * w) / 2).addScaledVector(v, (sv * d) / 2));
  const r0 = ring(a, w0, d0);
  const r1 = ring(b, w1, d1);
  const quads = [
    [r0[0], r0[1], r0[2], r0[3]],
    [r1[0], r1[1], r1[2], r1[3]],
  ];
  for (let i = 0; i < 4; i++) {
    const n = (i + 1) % 4;
    quads.push([r0[i], r0[n], r1[n], r1[i]]);
  }
  const center = a.clone().add(b).multiplyScalar(0.5);
  const triangles = [];
  for (const [q0, q1, q2, q3] of quads) {
    for (const tri of [
      [q0, q1, q2],
      [q0, q2, q3],
    ]) {
      const normal = tri[1].clone().sub(tri[0]).cross(tri[2].clone().sub(tri[0]));
      const outward = tri[0].clone().add(tri[1]).add(tri[2]).divideScalar(3).sub(center);
      triangles.push(normal.dot(outward) < 0 ? [tri[0], tri[2], tri[1]] : tri);
    }
  }
  return triangles;
}

const deg = THREE.MathUtils.degToRad;
const rot = (axis, degrees) => new THREE.Quaternion().setFromAxisAngle(axis, deg(degrees));
// compose(a, b) applies b first, then a.
const compose = (...qs) => qs.reduce((acc, q) => acc.multiply(q), new THREE.Quaternion());

const quatTrack = (bone, times, quats) =>
  new THREE.QuaternionKeyframeTrack(`${bone}.quaternion`, times, quats.flatMap((q) => q.toArray()));

const armDown = (s, down, swing) => compose(rot(X, swing), rot(Z, -s * down));
const elbow = (s, bend) => rot(Y, -s * bend);

function idleClip(j) {
  const times = [0, 1.5, 3];
  const tracks = [
    new THREE.VectorKeyframeTrack('Hips.position', times, [0, j.Hips.y, 0, 0, j.Hips.y - 0.004, 0, 0, j.Hips.y, 0]),
    quatTrack('Hips', times, times.map(() => new THREE.Quaternion())),
    quatTrack('Spine', times, times.map(() => rot(X, 2))),
    quatTrack('Chest', times, [rot(X, 0), rot(X, -1.5), rot(X, 0)]),
    quatTrack('Head', times, [rot(X, 3), rot(X, 1), rot(X, 3)]),
  ];
  for (const [side, s] of SIDES) {
    tracks.push(quatTrack(`${side}UpperArm`, times, [armDown(s, 78, 0), armDown(s, 76, 2), armDown(s, 78, 0)]));
    tracks.push(quatTrack(`${side}LowerArm`, times, times.map(() => elbow(s, 8))));
    for (const bone of ['UpperLeg', 'LowerLeg', 'Foot']) {
      tracks.push(quatTrack(`${side}${bone}`, times, times.map(() => new THREE.Quaternion())));
    }
  }
  return new THREE.AnimationClip('Idle', 3, tracks);
}

function walkClip(c, j) {
  const H = c.height;
  const times = [0, 0.25, 0.5, 0.75, 1];
  const legs = {
    Left: { thigh: [-22, 0, 18, 0, -22], knee: [5, 8, 15, 45, 5], swing: [15, 0, -15, 0, 15], bend: [10, 12, 22, 12, 10] },
    Right: { thigh: [18, 0, -22, 0, 18], knee: [15, 45, 5, 8, 15], swing: [-15, 0, 15, 0, -15], bend: [22, 12, 10, 12, 22] },
  };
  const bob = [-0.03, -0.008, -0.03, -0.008, -0.03];
  const tracks = [
    new THREE.VectorKeyframeTrack('Hips.position', times, bob.flatMap((dy) => [0, j.Hips.y + dy * H, 0])),
    quatTrack('Hips', times, [-5, 0, 5, 0, -5].map((d) => rot(Y, d))),
    quatTrack('Spine', times, times.map(() => rot(X, 4))),
    quatTrack('Chest', times, [7, 0, -7, 0, 7].map((d) => rot(Y, d))),
    quatTrack('Head', times, times.map(() => rot(X, 2))),
  ];
  for (const [side, s] of SIDES) {
    const l = legs[side];
    tracks.push(quatTrack(`${side}UpperLeg`, times, l.thigh.map((d) => rot(X, d))));
    tracks.push(quatTrack(`${side}LowerLeg`, times, l.knee.map((d) => rot(X, d))));
    tracks.push(quatTrack(`${side}Foot`, times, l.thigh.map((d, i) => rot(X, -0.8 * (d + l.knee[i])))));
    tracks.push(quatTrack(`${side}UpperArm`, times, l.swing.map((d) => armDown(s, 78, d))));
    tracks.push(quatTrack(`${side}LowerArm`, times, l.bend.map((d) => elbow(s, d))));
  }
  return new THREE.AnimationClip('Walk', 1, tracks);
}

// Waltz clips span one 3-beat bar (1 clip second = 1 beat); the app sets their time from the song clock.
const BAR_TIMES = [0, 1, 2, 3];

const legRotation = (thigh, abduct) => compose(rot(Z, abduct), rot(X, thigh));

function danceBaseTracks(c, j, hipsY, hipsX) {
  const H = c.height;
  const follow = c.dancerRole === 'follow';
  const tracks = [
    new THREE.VectorKeyframeTrack(
      'Hips.position',
      BAR_TIMES,
      BAR_TIMES.flatMap((_, i) => [hipsX[i] * H, j.Hips.y + hipsY[i] * H, 0]),
    ),
    quatTrack('Hips', BAR_TIMES, BAR_TIMES.map(() => new THREE.Quaternion())),
    quatTrack('Spine', BAR_TIMES, BAR_TIMES.map(() => rot(X, 1))),
    quatTrack('Chest', BAR_TIMES, BAR_TIMES.map(() => rot(X, -4))),
    // The follow looks up and slightly to her left, as in a closed waltz hold.
    quatTrack('Head', BAR_TIMES, BAR_TIMES.map(() => (follow ? compose(rot(Y, 12), rot(X, -8)) : rot(X, -3)))),
  ];
  for (const [side, s] of SIDES) {
    tracks.push(quatTrack(`${side}UpperArm`, BAR_TIMES, BAR_TIMES.map(() => armDown(s, 78, 0))));
    tracks.push(quatTrack(`${side}LowerArm`, BAR_TIMES, BAR_TIMES.map(() => elbow(s, 8))));
  }
  return tracks;
}

function legTracks(side, thigh, knee, abduct) {
  return [
    quatTrack(`${side}UpperLeg`, BAR_TIMES, thigh.map((d, i) => legRotation(d, abduct[i]))),
    quatTrack(`${side}LowerLeg`, BAR_TIMES, knee.map((d) => rot(X, d))),
    quatTrack(`${side}Foot`, BAR_TIMES, thigh.map((d, i) => rot(X, -0.8 * (d + knee[i])))),
  ];
}

function waltzSwayClip(c, j) {
  const tracks = danceBaseTracks(c, j, [-0.025, -0.012, -0.004, -0.025], [0.008, -0.004, -0.008, 0.008]);
  for (const [side] of SIDES) {
    tracks.push(...legTracks(side, [-7, -4, -2, -7], [14, 8, 4, 14], [0, 0, 0, 0]));
  }
  return new THREE.AnimationClip('WaltzSway', 3, tracks);
}

// Lead: forward step on 1, side step on 2, close on 3. The follow mirrors it backwards.
function waltzStepClip(c, j) {
  const tracks = danceBaseTracks(c, j, [-0.03, -0.012, 0.002, -0.03], [0, 0, 0, 0]);
  const stepping = { thigh: [-20, -4, -2, -20], knee: [10, 5, 4, 10], abduct: [0, 0, 3, 0] };
  const trailing = { thigh: [8, 12, -2, 8], knee: [12, 25, 4, 12], abduct: [0, 0, -12, 0] };
  const legs =
    c.dancerRole === 'lead'
      ? { Left: stepping, Right: trailing }
      : {
          Right: { ...stepping, thigh: stepping.thigh.map((d) => -d), abduct: stepping.abduct.map((d) => -d) },
          Left: { ...trailing, thigh: trailing.thigh.map((d) => -d), abduct: trailing.abduct.map((d) => -d) },
        };
  for (const [side] of SIDES) {
    tracks.push(...legTracks(side, legs[side].thigh, legs[side].knee, legs[side].abduct));
  }
  return new THREE.AnimationClip('WaltzStep', 3, tracks);
}

function buildCharacter(c) {
  const joints = jointPositions(c);
  const bones = {};
  for (const [name, parent] of HIERARCHY) {
    const bone = new THREE.Bone();
    bone.name = name;
    const local = joints[name].clone();
    if (parent) {
      local.sub(joints[parent]);
      bones[parent].add(bone);
    }
    bone.position.copy(local);
    bones[name] = bone;
  }
  const boneList = HIERARCHY.map(([name]) => bones[name]);
  const boneIndex = Object.fromEntries(HIERARCHY.map(([name], i) => [name, i]));

  const positions = [];
  const colors = [];
  const skinIndices = [];
  const skinWeights = [];
  const color = new THREE.Color();
  for (const p of bodyParts(c, joints)) {
    color.set(p.color);
    for (const tri of taperedBoxTriangles(p)) {
      for (const vertex of tri) {
        positions.push(vertex.x, vertex.y, vertex.z);
        colors.push(color.r, color.g, color.b);
        skinIndices.push(boneIndex[p.bone], 0, 0, 0);
        skinWeights.push(1, 0, 0, 0);
      }
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('color', new THREE.Float32BufferAttribute(colors, 3));
  geometry.setAttribute('skinIndex', new THREE.Uint16BufferAttribute(skinIndices, 4));
  geometry.setAttribute('skinWeight', new THREE.Float32BufferAttribute(skinWeights, 4));
  geometry.computeVertexNormals();

  const material = new THREE.MeshStandardMaterial({ name: `${c.name}Material`, vertexColors: true, roughness: 0.9, metalness: 0 });
  const mesh = new THREE.SkinnedMesh(geometry, material);
  mesh.name = `${c.name}Body`;

  const root = new THREE.Group();
  root.name = c.name;
  root.userData = { heightMeters: c.height };
  root.add(bones.Hips);
  root.add(mesh);
  root.updateMatrixWorld(true);
  mesh.bind(new THREE.Skeleton(boneList));

  return {
    root,
    animations: [idleClip(joints), walkClip(c, joints), waltzSwayClip(c, joints), waltzStepClip(c, joints)],
    triangles: positions.length / 9,
  };
}

await mkdir(OUT_DIR, { recursive: true });
const exporter = new GLTFExporter();
for (const c of CHARACTERS) {
  const { root, animations, triangles } = buildCharacter(c);
  const glb = await exporter.parseAsync(root, { binary: true, animations });
  await writeFile(new URL(c.file, OUT_DIR), Buffer.from(glb));
  console.log(`${c.file}: ${triangles} triángulos, ${HIERARCHY.length} huesos, ${(glb.byteLength / 1024).toFixed(1)} KB`);
}
