import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import {
  AdditiveBlending,
  BufferAttribute,
  BufferGeometry,
  Color,
  ConeGeometry,
  DoubleSide,
  Euler,
  Float32BufferAttribute,
  Group,
  InstancedMesh,
  Matrix4,
  MeshLambertMaterial,
  PlaneGeometry,
  Points,
  PointsMaterial,
  Quaternion,
  SphereGeometry,
  Vector3,
} from 'three';
import { mergeGeometries } from 'three/examples/jsm/utils/BufferGeometryUtils.js';
import { createRandom } from '@shared/random.ts';
import type { AssetType, Item, WorldDoc } from '@shared/world/types.ts';
import { coupleView } from '../couple/Couple';
import { emitForest } from '../finds/events';
import { GARDEN_COLORS } from '../garden/assets';
import { radialGlow } from '../world/radialGlow';
import { reactiveLayers, setSway, swayTime, type Reaction } from '../world/reactive';

/**
 * El bosque que reacciona (segunda visita): al pasar, los árboles, arbustos, flores y el pasto se mecen; corriendo
 * contra un árbol se sacude y suelta hojas o pétalos; las flores brillan al atravesarlas; y los pajaritos que picotean
 * en los claros salen volando si alguien se acerca (y vuelven cuando se van). Cada teléfono lo calcula solo, a partir
 * de dónde ve a los dos (`coupleView`), así no pasa nada por el servidor; los dos ven casi lo mismo.
 */

// Corriendo (m/s), como los animalitos. Caminando por debajo de esto se mecen menos y nada se cae.
const RUN_SPEED = 1.7;
const MOVING = 0.25;
// Qué tan rápido se calma el balanceo (por segundo), y cada cuánto puede volver a soltar algo un mismo árbol (s).
const CALM_RATE = 1.6;
const DROP_COOLDOWN = 4;
const PETAL_TYPES = new Set(['tree-blossom', 'bush-flowering', 'rosebush']);

export function ReactiveForest({ world, seat = null }: { world: WorldDoc; seat?: 0 | 1 | null }) {
  const petals = useMemo(() => new Petals(), []);
  const sparkles = useMemo(() => new Sparkles(), []);
  const birds = useMemo(() => new Birds(world), [world]);
  const root = useMemo(() => new Group(), []);
  const bodies = useMemo(() => [0, 1].map(() => ({ x: 0, z: 0, speed: 0, seen: false })), []);

  useEffect(() => {
    if (import.meta.env.DEV) (window as unknown as { __forest: unknown }).__forest = { petals, sparkles, birds };
    root.add(petals.mesh, sparkles.points, birds.group);
    return () => {
      root.remove(petals.mesh, sparkles.points, birds.group);
      birds.dispose();
    };
  }, [root, petals, sparkles, birds]);
  useEffect(() => () => (petals.dispose(), sparkles.dispose()), [petals, sparkles]);

  useFrame((_, rawDt) => {
    const dt = Math.min(rawDt, 0.1);
    if (dt <= 0) return;
    swayTime.value += dt;
    const now = swayTime.value;
    // Dónde están los dos y qué tan rápido van (de un cuadro al siguiente; un salto grande es teletransporte).
    bodies.forEach((body, i) => {
      const x = coupleView.x[i];
      const z = coupleView.z[i];
      const speed = Math.hypot(x - body.x, z - body.z) / Math.max(rawDt, 1e-3);
      body.speed = !body.seen || speed > 8 ? 0 : body.speed + (speed - body.speed) * Math.min(1, rawDt * 8);
      body.x = x;
      body.z = z;
      body.seen = true;
    });
    const calm = Math.exp(-CALM_RATE * dt);
    for (const layer of reactiveLayers) {
      // Una parcela lejos de los dos y quieta no se mira (SC-101: con el bosque grande son miles de copias).
      const near = bodies.some((body) => Math.hypot(body.x - layer.center.x, body.z - layer.center.z) < layer.radius + 0.5);
      if (!near && !layer.awake) continue;
      const { reaction, items, energy, lastDrop } = layer;
      let changed = false;
      let awake = false;
      for (let i = 0; i < items.length; i++) {
        const item = items[i];
        let e = energy[i];
        for (let b = 0; b < bodies.length; b++) {
          const body = bodies[b];
          const mine = b === seat;
          if (body.speed < MOVING) continue;
          const reach = reaction.reach + reaction.reachPerSize * item.s;
          const dx = item.x - body.x;
          if (dx > reach || dx < -reach) continue;
          const dz = item.z - body.z;
          if (dz > reach || dz < -reach || dx * dx + dz * dz > reach * reach) continue;
          const running = body.speed > RUN_SPEED;
          const target = running ? 1 : reaction.walk;
          if (target <= e) continue;
          if (running && reaction.drops && now - lastDrop[i] > DROP_COOLDOWN) {
            lastDrop[i] = now;
            petals.drop(item, reaction);
            // Materiales (SC-85): pétalos de los árboles en flor y los rosales.
            if (mine && PETAL_TYPES.has(layer.type)) emitForest({ kind: 'material', material: 'petalos', amount: 2 });
          }
          // Los pinos no sueltan nada que se vea, pero corriendo entre ellos cae alguna piña.
          if (running && mine && layer.type === 'tree-pine' && now - lastDrop[i] > DROP_COOLDOWN) {
            lastDrop[i] = now;
            if (Math.random() < 0.5) emitForest({ kind: 'material', material: 'pinas', amount: 1 });
          }
          if (reaction.sparkle && e < 0.35) {
            sparkles.burst(item, reaction.sparkle);
            if (mine && Math.random() < 0.3) emitForest({ kind: 'material', material: 'flores', amount: 1 });
          }
          e = target;
        }
        if (e > 0) {
          e *= calm;
          if (e < 0.004) e = 0;
          setSway(layer, i, e);
          changed = true;
          if (e > 0) awake = true;
        }
        energy[i] = e;
      }
      layer.awake = awake;
      if (changed) layer.attribute.needsUpdate = true;
    }
    petals.update(dt);
    sparkles.update(dt);
    birds.update(dt, now, bodies, seat);
  });

  return <primitive object={root} />;
}

// ————— Hojas y pétalos que caen —————

const PETAL_POOL = 220;
type Petal = { life: number; x: number; y: number; z: number; vx: number; vz: number; fall: number; phase: number; spin: number; spinSpeed: number; rest: number };

class Petals {
  mesh: InstancedMesh;
  list: Petal[] = [];
  private next = 0;
  private random = createRandom('petalos-del-bosque');

  constructor() {
    const geometry = new PlaneGeometry(0.09, 0.06);
    const material = new MeshLambertMaterial({ side: DoubleSide });
    this.mesh = new InstancedMesh(geometry, material, PETAL_POOL);
    this.mesh.frustumCulled = false;
    const hidden = new Matrix4().makeScale(0, 0, 0);
    for (let i = 0; i < PETAL_POOL; i++) {
      this.mesh.setMatrixAt(i, hidden);
      this.mesh.setColorAt(i, tint.set('#ffffff'));
      this.list.push({ life: 0, x: 0, y: 0, z: 0, vx: 0, vz: 0, fall: 0, phase: 0, spin: 0, spinSpeed: 0, rest: 0 });
    }
  }

  drop(item: Item, reaction: Reaction) {
    const drops = reaction.drops!;
    const r = this.random;
    for (let n = 0; n < drops.count; n++) {
      const i = this.next;
      this.next = (this.next + 1) % PETAL_POOL;
      const angle = r() * Math.PI * 2;
      const spread = Math.sqrt(r()) * drops.spread * item.s;
      Object.assign(this.list[i], {
        life: 1,
        x: item.x + Math.sin(angle) * spread,
        y: drops.height * item.s * (0.65 + r() * 0.45),
        z: item.z + Math.cos(angle) * spread,
        vx: Math.sin(angle) * (0.2 + r() * 0.4),
        vz: Math.cos(angle) * (0.2 + r() * 0.4),
        fall: 0.45 + r() * 0.45,
        phase: r() * 6.3,
        spin: r() * 6.3,
        spinSpeed: 2 + r() * 4,
        rest: 2.5 + r() * 2,
      });
      this.mesh.setColorAt(i, tint.set(drops.colors[Math.floor(r() * drops.colors.length)]));
    }
    if (this.mesh.instanceColor) this.mesh.instanceColor.needsUpdate = true;
  }

  update(dt: number) {
    let any = false;
    this.list.forEach((p, i) => {
      if (p.life <= 0) return;
      any = true;
      let size = 1;
      if (p.y > 0.02) {
        // Cayendo: se mece de lado a lado y gira; frena el empujón inicial.
        p.phase += dt * 2.4;
        p.spin += dt * p.spinSpeed;
        p.vx *= Math.exp(-1.5 * dt);
        p.vz *= Math.exp(-1.5 * dt);
        p.x += (p.vx + Math.sin(p.phase) * 0.35) * dt;
        p.z += (p.vz + Math.cos(p.phase * 0.7) * 0.2) * dt;
        p.y = Math.max(0.02, p.y - p.fall * dt);
        rotation.setFromAxisAngle(axis.set(Math.sin(p.phase), 1, Math.cos(p.spin)).normalize(), p.spin);
      } else {
        // En el suelo un ratito, acostado, y se achica hasta desaparecer.
        p.rest -= dt;
        rotation.setFromAxisAngle(axis.set(1, 0, 0), -Math.PI / 2);
        size = Math.min(1, Math.max(0, p.rest / 0.6));
        if (p.rest <= 0) p.life = 0;
      }
      matrix.compose(position.set(p.x, p.y, p.z), rotation, scale.setScalar(size));
      this.mesh.setMatrixAt(i, matrix);
    });
    if (any) this.mesh.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    this.mesh.geometry.dispose();
    (this.mesh.material as MeshLambertMaterial).dispose();
    this.mesh.dispose();
  }
}

// ————— Destellos de las flores —————

const SPARKLE_POOL = 160;
const SPARKLE_LIFE = 1.3;
type Sparkle = { life: number; x: number; y: number; z: number; vx: number; vy: number; vz: number; color: Color };

class Sparkles {
  points: Points;
  private list: Sparkle[] = [];
  private next = 0;
  private random = createRandom('destellos-del-bosque');
  private positions = new Float32Array(SPARKLE_POOL * 3);
  private colors = new Float32Array(SPARKLE_POOL * 3);

  constructor() {
    const geometry = new BufferGeometry();
    geometry.setAttribute('position', new BufferAttribute(this.positions, 3));
    geometry.setAttribute('color', new BufferAttribute(this.colors, 3));
    const material = new PointsMaterial({
      size: 0.16,
      map: radialGlow(32, [
        [0, 1],
        [0.25, 0.7],
        [1, 0],
      ]),
      vertexColors: true,
      blending: AdditiveBlending,
      transparent: true,
      depthWrite: false,
    });
    this.points = new Points(geometry, material);
    this.points.frustumCulled = false;
    for (let i = 0; i < SPARKLE_POOL; i++) this.list.push({ life: 0, x: 0, y: -10, z: 0, vx: 0, vy: 0, vz: 0, color: new Color() });
  }

  burst(item: Item, color: string) {
    const r = this.random;
    for (let n = 0; n < 5; n++) {
      const s = this.list[this.next];
      this.next = (this.next + 1) % SPARKLE_POOL;
      const angle = r() * Math.PI * 2;
      Object.assign(s, {
        life: SPARKLE_LIFE * (0.7 + r() * 0.5),
        x: item.x + Math.sin(angle) * 0.15,
        y: 0.25 + r() * 0.2,
        z: item.z + Math.cos(angle) * 0.15,
        vx: Math.sin(angle) * 0.25,
        vy: 0.35 + r() * 0.4,
        vz: Math.cos(angle) * 0.25,
      });
      s.color.set(color);
    }
  }

  update(dt: number) {
    let any = false;
    this.list.forEach((s, i) => {
      if (s.life <= 0) return;
      any = true;
      s.life = Math.max(0, s.life - dt);
      s.x += s.vx * dt;
      s.y += s.vy * dt;
      s.z += s.vz * dt;
      s.vx *= Math.exp(-2 * dt);
      s.vz *= Math.exp(-2 * dt);
      // Titilan mientras se apagan (con la luz sumada, negro es invisible).
      const t = s.life / SPARKLE_LIFE;
      const level = Math.min(1, t * 2) * (0.7 + 0.3 * Math.sin(s.life * 30));
      this.positions.set([s.x, s.y, s.z], i * 3);
      this.colors.set([s.color.r * level, s.color.g * level, s.color.b * level], i * 3);
    });
    if (any) {
      this.points.geometry.attributes.position.needsUpdate = true;
      this.points.geometry.attributes.color.needsUpdate = true;
    }
  }

  dispose() {
    this.points.geometry.dispose();
    const material = this.points.material as PointsMaterial;
    material.map?.dispose();
    material.dispose();
  }
}

// ————— Pajaritos —————

// Cuántas bandadas y de cuántos, dónde (lejos del centro y de árboles y piedras), y cuándo se asustan: *borrador*.
// Una bandada cada ~1500 m² del bosque (6 en el jardín de 61 m; BQ-51).
const FLOCK_AREA = 1500;
const SPOT_CLEARANCE = 1.8;
const SCARE_WALK = 3.5;
const SCARE_RUN = 7;
const FLIGHT_SECONDS = 5;
const RETURN_SECONDS = 4.5;
const AWAY_SECONDS = 14;
const RETURN_CLEAR = 10;
// Más grandes que de verdad, para que se vean en el teléfono.
const BIRD_SCALE = 1.6;
const FLIGHT_DISTANCE = 30;
const FLIGHT_HEIGHT = 10;
// Lo que no deja lugar a los pájaros.
const SOLID: AssetType[] = ['tree-round', 'tree-pine', 'tree-blossom', 'willow', 'cypress', 'bush', 'bush-flowering', 'rock', 'bench', 'lantern', 'grand-fountain', 'fountain', 'hedge', 'glorieta', 'birdbath', 'fair-booth', 'fair-arch', 'game-floor'];

type Bird = { flock: number; ox: number; oz: number; yaw: number; peck: number; hop: number; delay: number; seed: number };
type Flock = { x: number; z: number; mode: 'ground' | 'flying' | 'away' | 'returning'; t: number; dir: number };

class Birds {
  group = new Group();
  flocks: Flock[] = [];
  birds: Bird[] = [];
  private body: InstancedMesh;
  private wingLeft: InstancedMesh;
  private wingRight: InstancedMesh;
  private random = createRandom('pajaros');

  constructor(world: WorldDoc) {
    const r = createRandom('pajaros-lugares');
    const solids = SOLID.flatMap((type) => world.objects[type] ?? []);
    const spotRadius = (world.walkRadius ?? 50) - 10;
    const flocks = Math.max(6, Math.round((Math.PI * spotRadius * spotRadius) / FLOCK_AREA / 2));
    for (let tries = 0; tries < 1500 && this.flocks.length < flocks; tries++) {
      const angle = r() * Math.PI * 2;
      const radius = 8 + Math.sqrt(r()) * (spotRadius - 8);
      const x = Math.sin(angle) * radius;
      const z = Math.cos(angle) * radius;
      if (solids.some((item) => Math.hypot(item.x - x, item.z - z) < SPOT_CLEARANCE + item.s * 0.6)) continue;
      if (world.ponds.some((pond) => Math.hypot(pond.x - x, pond.z - z) < pond.radius + 1)) continue;
      if (world.zones.some((zone) => Math.hypot(zone.x - x, zone.z - z) < zone.radius + 1)) continue;
      if (this.flocks.some((flock) => Math.hypot(flock.x - x, flock.z - z) < 10)) continue;
      const flock = this.flocks.length;
      this.flocks.push({ x, z, mode: 'ground', t: 0, dir: 0 });
      const size = 3 + Math.floor(r() * 3);
      for (let n = 0; n < size; n++) {
        this.birds.push({ flock, ox: (r() - 0.5) * 1.6, oz: (r() - 0.5) * 1.6, yaw: r() * Math.PI * 2, peck: r() * 3, hop: 0, delay: r() * 0.35, seed: r() * 10 });
      }
    }
    const count = Math.max(1, this.birds.length);
    const head = new SphereGeometry(0.034, 6, 4).translate(0, 0.045, 0.06);
    const torso = new ConeGeometry(0.042, 0.15, 6).rotateX(Math.PI / 2).translate(0, 0.04, -0.01);
    const tail = new ConeGeometry(0.02, 0.07, 4).rotateX(-Math.PI / 2).translate(0, 0.045, -0.11);
    const material = new MeshLambertMaterial({ color: GARDEN_COLORS.cloth });
    this.body = new InstancedMesh(mergeGeometries([head.toNonIndexed(), torso.toNonIndexed(), tail.toNonIndexed()]), material, count);
    // Un ala: un triángulo plano que sale del costado (la izquierda es su reflejo).
    const wing = (side: number) => {
      const geometry = new BufferGeometry();
      geometry.setAttribute('position', new Float32BufferAttribute([0, 0, 0.04, side * 0.13, 0, -0.01, 0, 0, -0.05], 3));
      geometry.computeVertexNormals();
      return geometry;
    };
    const wingMaterial = new MeshLambertMaterial({ color: GARDEN_COLORS.clothLight, side: DoubleSide });
    this.wingLeft = new InstancedMesh(wing(-1), wingMaterial, count);
    this.wingRight = new InstancedMesh(wing(1), wingMaterial, count);
    for (const mesh of [this.body, this.wingLeft, this.wingRight]) {
      mesh.frustumCulled = false;
      this.group.add(mesh);
    }
    if (this.birds.length === 0) this.group.visible = false;
  }

  update(dt: number, now: number, bodies: { x: number; z: number; speed: number }[], seat: 0 | 1 | null) {
    for (const flock of this.flocks) {
      flock.t += dt;
      const nearest = bodies.reduce(
        (best, body) => {
          const d = Math.hypot(body.x - flock.x, body.z - flock.z);
          return d < best.d ? { d, body } : best;
        },
        { d: Infinity, body: bodies[0] },
      );
      if (flock.mode === 'ground' && nearest.d < (nearest.body.speed > RUN_SPEED ? SCARE_RUN : SCARE_WALK)) {
        // Salen volando para el lado contrario de quien llega, con un poco de azar.
        flock.mode = 'flying';
        flock.t = 0;
        // Al volar dejan alguna pluma (SC-85), para quien los asustó.
        if (seat !== null && nearest.body === bodies[seat]) emitForest({ kind: 'material', material: 'plumas', amount: 1 });
        flock.dir = Math.atan2(flock.x - nearest.body.x, flock.z - nearest.body.z) + (this.random() - 0.5) * 1.2;
      } else if (flock.mode === 'flying' && flock.t > FLIGHT_SECONDS + 0.4) {
        flock.mode = 'away';
        flock.t = 0;
      } else if (flock.mode === 'away' && flock.t > AWAY_SECONDS && nearest.d > RETURN_CLEAR) {
        flock.mode = 'returning';
        flock.t = 0;
      } else if (flock.mode === 'returning' && flock.t > RETURN_SECONDS + 0.4) {
        flock.mode = 'ground';
        flock.t = 0;
      }
    }
    this.birds.forEach((bird, i) => {
      const flock = this.flocks[bird.flock];
      const hx = flock.x + bird.ox;
      const hz = flock.z + bird.oz;
      let x = hx;
      let y = 0;
      let z = hz;
      let yaw = bird.yaw;
      let pitch = 0;
      let flap = 0;
      let visible = true;
      if (flock.mode === 'ground') {
        // Picotean, y de vez en cuando dan un saltito y se giran.
        bird.peck -= dt;
        if (bird.peck < 0) {
          bird.peck = 0.8 + ((bird.seed * 7.31 + now) % 2.4);
          if (bird.peck > 2.6) bird.hop = 0.25;
        }
        if (bird.hop > 0) {
          bird.hop -= dt;
          y = Math.sin((1 - bird.hop / 0.25) * Math.PI) * 0.06;
          bird.yaw += dt * 3;
        }
        pitch = bird.peck < 0.3 ? Math.sin((bird.peck / 0.3) * Math.PI) * 0.6 : 0;
        flap = 0.1;
      } else if (flock.mode === 'away') {
        visible = false;
      } else {
        // Volando: suben y se alejan (o al volver, el mismo camino al revés, bajando hasta su lugar).
        const span = flock.mode === 'flying' ? FLIGHT_SECONDS : RETURN_SECONDS;
        const t = Math.min(1, Math.max(0, (flock.t - bird.delay) / span));
        const u = flock.mode === 'flying' ? t : 1 - t;
        const along = FLIGHT_DISTANCE * Math.pow(u, 1.4);
        const dir = flock.dir + Math.sin(bird.seed + u * 3) * 0.15;
        x = hx + Math.sin(dir) * along;
        z = hz + Math.cos(dir) * along;
        // Un saltito hacia arriba al despegar, y después suben en diagonal.
        const lift = Math.min(1, u * 5);
        y = 1.5 * lift * (2 - lift) + (FLIGHT_HEIGHT - 1.5) * Math.pow(u, 1.3) + Math.sin(now * 3 + bird.seed) * 0.08 * Math.min(1, u * 5);
        yaw = flock.mode === 'flying' ? dir : dir + Math.PI;
        pitch = flock.mode === 'flying' ? -0.35 : 0.2;
        flap = 0.3 + Math.sin(now * 22 + bird.seed) * 0.9;
        if (flock.mode === 'returning' && u < 0.05) flap = 0.1;
        // Lejísimos: ya no se ven.
        visible = u < 0.98;
      }
      if (!visible) {
        matrix.makeScale(0, 0, 0);
        this.body.setMatrixAt(i, matrix);
        this.wingLeft.setMatrixAt(i, matrix);
        this.wingRight.setMatrixAt(i, matrix);
        return;
      }
      rotation.setFromEuler(euler.set(pitch, yaw, 0, 'YXZ'));
      matrix.compose(position.set(x, y, z), rotation, scale.setScalar(BIRD_SCALE));
      this.body.setMatrixAt(i, matrix);
      wingMatrix.makeRotationZ(flap).setPosition(0.03, 0.06, 0);
      this.wingRight.setMatrixAt(i, other.multiplyMatrices(matrix, wingMatrix));
      wingMatrix.makeRotationZ(-flap).setPosition(-0.03, 0.06, 0);
      this.wingLeft.setMatrixAt(i, other.multiplyMatrices(matrix, wingMatrix));
    });
    this.body.instanceMatrix.needsUpdate = true;
    this.wingLeft.instanceMatrix.needsUpdate = true;
    this.wingRight.instanceMatrix.needsUpdate = true;
  }

  dispose() {
    for (const mesh of [this.body, this.wingLeft, this.wingRight]) {
      mesh.geometry.dispose();
      mesh.dispose();
    }
    (this.body.material as MeshLambertMaterial).dispose();
    (this.wingLeft.material as MeshLambertMaterial).dispose();
  }
}

const tint = new Color();
const matrix = new Matrix4();
const wingMatrix = new Matrix4();
const other = new Matrix4();
const position = new Vector3();
const rotation = new Quaternion();
const scale = new Vector3();
const axis = new Vector3();
const euler = new Euler();
