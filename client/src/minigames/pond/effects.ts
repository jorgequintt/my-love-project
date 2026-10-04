import { DoubleSide, Group, Mesh, MeshBasicMaterial, MeshLambertMaterial, OctahedronGeometry, RingGeometry, SphereGeometry, type Material, type Vector3 } from 'three';

// Los efectos del estanque, con piezas reusadas (nada se crea mientras se juega): gotas, burbujas, polvo y
// estrellitas que vuelan, y ondas que se abren en el agua.

export type ParticleKind = 'drop' | 'bubble' | 'dust' | 'star' | 'petal';

const KINDS: Record<ParticleKind, { material: Material; star: boolean; gravity: number; drag: number }> = {
  drop: { material: new MeshLambertMaterial({ color: '#dff3ff', emissive: '#7fbfe6', emissiveIntensity: 0.3 }), star: false, gravity: 9, drag: 0 },
  bubble: { material: new MeshLambertMaterial({ color: '#ffffff', transparent: true, opacity: 0.75 }), star: false, gravity: -1.2, drag: 2 },
  dust: { material: new MeshLambertMaterial({ color: '#e9f2c9', transparent: true, opacity: 0.8 }), star: false, gravity: -0.3, drag: 5 },
  star: { material: new MeshBasicMaterial({ color: '#ffe066' }), star: true, gravity: 5, drag: 1.5 },
  petal: { material: new MeshLambertMaterial({ color: '#ffffff', side: DoubleSide }), star: true, gravity: -0.4, drag: 1.2 },
};

type Particle = { mesh: Mesh; kind: ParticleKind; vx: number; vy: number; vz: number; life: number; age: number; size: number; spin: number };

const BALL = new SphereGeometry(1, 6, 4);
const STAR = new OctahedronGeometry(1, 0);

export class Particles {
  readonly group = new Group();
  private readonly pool: Particle[] = [];
  private next = 0;

  constructor(count = 90) {
    for (let i = 0; i < count; i++) {
      const mesh = new Mesh(BALL, KINDS.drop.material);
      mesh.visible = false;
      this.group.add(mesh);
      this.pool.push({ mesh, kind: 'drop', vx: 0, vy: 0, vz: 0, life: 0, age: 1, size: 0, spin: 0 });
    }
  }

  spawn(kind: ParticleKind, at: Vector3 | { x: number; y: number; z: number }, v: [number, number, number], life: number, size: number, color?: string) {
    const p = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    const def = KINDS[kind];
    p.kind = kind;
    p.mesh.geometry = def.star ? STAR : BALL;
    p.mesh.material = color && kind === 'petal' ? petalMaterial(color) : def.material;
    p.mesh.position.set(at.x, at.y, at.z);
    p.mesh.visible = true;
    [p.vx, p.vy, p.vz] = v;
    p.life = life;
    p.age = 0;
    p.size = size;
    p.spin = (Math.random() - 0.5) * 14;
    if (kind === 'petal') p.mesh.scale.set(size, size * 0.2, size * 0.6);
    else p.mesh.scale.setScalar(size);
  }

  // Un chorro: `count` piezas desde un punto, hacia arriba y a los costados.
  burst(kind: ParticleKind, at: { x: number; y: number; z: number }, count: number, speed: number, up: number, life: number, size: number) {
    for (let i = 0; i < count; i++) {
      const angle = (i / count) * Math.PI * 2 + Math.random() * 0.6;
      const s = speed * (0.6 + Math.random() * 0.6);
      this.spawn(kind, at, [Math.cos(angle) * s, up * (0.7 + Math.random() * 0.6), Math.sin(angle) * s], life * (0.8 + Math.random() * 0.4), size * (0.7 + Math.random() * 0.6));
    }
  }

  update(dt: number) {
    for (const p of this.pool) {
      if (p.age >= p.life) continue;
      p.age += dt;
      if (p.age >= p.life) {
        p.mesh.visible = false;
        continue;
      }
      const def = KINDS[p.kind];
      const drag = Math.exp(-def.drag * dt);
      p.vx *= drag;
      p.vz *= drag;
      p.vy = p.vy * drag - def.gravity * dt;
      p.mesh.position.x += p.vx * dt;
      p.mesh.position.y += p.vy * dt;
      p.mesh.position.z += p.vz * dt;
      if (p.kind === 'bubble') p.mesh.position.x += Math.sin(p.age * 12 + p.spin) * 0.004;
      if (def.star) {
        p.mesh.rotation.x += p.spin * dt;
        p.mesh.rotation.y += p.spin * 0.7 * dt;
      }
      // Se achican al final (las gotas, al tocar el agua).
      const k = p.age / p.life;
      const shrink = k > 0.7 ? 1 - (k - 0.7) / 0.3 : 1;
      if (p.kind === 'petal') p.mesh.scale.set(p.size * shrink, p.size * 0.2 * shrink, p.size * 0.6 * shrink);
      else p.mesh.scale.setScalar(p.size * shrink * (p.kind === 'dust' ? 1 + k : 1));
      if (p.kind === 'drop' && p.vy < 0 && p.mesh.position.y < -0.05) p.age = p.life;
    }
  }
}

const petals = new Map<string, Material>();
function petalMaterial(color: string) {
  let material = petals.get(color);
  if (!material) {
    material = new MeshLambertMaterial({ color, side: DoubleSide });
    petals.set(color, material);
  }
  return material;
}

type Ripple = { mesh: Mesh; material: MeshBasicMaterial; age: number; life: number; size: number };
const RING = new RingGeometry(0.82, 1, 28).rotateX(-Math.PI / 2);

// Ondas en el agua: un anillo que se abre y se desvanece.
export class Ripples {
  readonly group = new Group();
  private readonly pool: Ripple[] = [];
  private next = 0;

  constructor(count = 24, private readonly y = -0.04) {
    for (let i = 0; i < count; i++) {
      const material = new MeshBasicMaterial({ color: '#e8f6ff', transparent: true, opacity: 0, depthWrite: false });
      const mesh = new Mesh(RING, material);
      mesh.visible = false;
      mesh.renderOrder = 2;
      this.group.add(mesh);
      this.pool.push({ mesh, material, age: 1, life: 0, size: 1 });
    }
  }

  spawn(x: number, z: number, size: number, life = 1.1, delay = 0) {
    const r = this.pool[this.next];
    this.next = (this.next + 1) % this.pool.length;
    r.mesh.position.set(x, this.y, z);
    r.age = -delay;
    r.life = life;
    r.size = size;
    r.mesh.visible = false;
  }

  update(dt: number) {
    for (const r of this.pool) {
      if (r.age >= r.life) continue;
      r.age += dt;
      if (r.age < 0) continue;
      const k = Math.min(1, r.age / r.life);
      r.mesh.visible = k < 1;
      r.mesh.scale.setScalar(r.size * (0.25 + 0.75 * (1 - (1 - k) ** 2)));
      r.material.opacity = 0.7 * (1 - k);
    }
  }
}
