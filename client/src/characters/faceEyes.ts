import { BufferGeometry, Color, DoubleSide, Float32BufferAttribute, Group, Mesh, MeshLambertMaterial, PlaneGeometry, type Object3D } from 'three';

/**
 * Los ojos de los personajes (se ven de cerca en ?modelos=caras): en vez de las ranuras oscuras del modelo, un
 * panelito delante de cada una, dibujado por un shader sobre un material con luz (se ven con la luz de la escena,
 * como la cara). Forma de almendra con el blanco crema, iris marrón con pupila y un brillito; el párpado de arriba
 * (del color de la piel) baja para entrecerrar o cerrar; una línea de pestañas sobre el borde del párpado (en ella,
 * con una colita hacia afuera); y los arquitos felices de los chibis. Más unas cejas finas.
 */

export type EyeLook = {
  // 1: abiertos; 0: cerrados (queda la línea del párpado, curvada hacia abajo).
  open: number;
  // Hacia dónde miran, de −1 a 1 (x: hacia el +X del personaje, su izquierda; y: arriba).
  gazeX: number;
  gazeY: number;
  // 1: arquitos felices (∩) en vez del ojo.
  happy: number;
  // Cuánto suben las cejas (0–1).
  brows: number;
};

export const OPEN_EYES: EyeLook = { open: 1, gazeX: 0, gazeY: 0, happy: 0, brows: 0 };

// Dónde están las ranuras del modelo (del generador de personajes), respecto del hueso de la cabeza, en metros.
// `z`: el frente de las ranuras; `standing`: su altura con el personaje de pie (para encontrarlas en el modelo).
// La cara, a la altura de los ojos (del generador): plana al frente en `front` hasta `flat` del centro, y de ahí el
// bisel que va hacia las sienes, que retrocede `slope` metros por cada metro hacia afuera. Los ojos y las cejas se
// doblan siguiéndola, pegados a la piel.
type FaceSpec = {
  x: number;
  y: number;
  z: number;
  width: number;
  standing: number;
  front: number;
  flat: number;
  slope: number;
  skin: string;
  hair: string;
  iris: string;
  wing: boolean;
};
export const FACES: Record<'el' | 'ella', FaceSpec> = {
  el: { x: 0.037, y: 0.137, z: 0.1, width: 0.04, standing: 1.6855, front: 0.0954, flat: 0.0475, slope: 1.16, skin: '#f0d6c8', hair: '#1f1829', iris: '#4a3326', wing: false },
  ella: { x: 0.0305, y: 0.1002, z: 0.0884, width: 0.037, standing: 1.5183, front: 0.0812, flat: 0.0386, slope: 1.18, skin: '#f0d9c4', hair: '#0d0a12', iris: '#5a3a2a', wing: true },
};

const WHITE = new Color('#f4ece6');
const LINE = new Color('#1a1220');
const PUPIL = new Color('#140d12');

function eyeMaterial(spec: FaceSpec, side: number) {
  const material = new MeshLambertMaterial();
  const a = spec.width / 2;
  const uniforms = {
    uQuad: { value: [spec.width * 1.6, spec.width * 1.1] },
    uA: { value: a },
    uTop: { value: spec.width * 0.27 },
    uBot: { value: spec.width * 0.2 },
    uSide: { value: side },
    uIrisR: { value: spec.width * 0.19 },
    uLineW: { value: spec.width * (spec.wing ? 0.075 : 0.06) },
    uWing: { value: spec.wing ? 1 : 0 },
    uOpen: { value: 1 },
    uHappy: { value: 0 },
    uGaze: { value: [0, 0] },
    uWhite: { value: WHITE },
    uIris: { value: new Color(spec.iris) },
    uPupil: { value: PUPIL },
    uLid: { value: new Color(spec.skin).multiplyScalar(0.93) },
    uLine: { value: LINE },
  };
  material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = shader.vertexShader.replace('#include <common>', '#include <common>\nvarying vec2 vEye;').replace('#include <uv_vertex>', '#include <uv_vertex>\nvEye = uv;');
    shader.fragmentShader = shader.fragmentShader
      .replace(
        '#include <common>',
        `#include <common>
        varying vec2 vEye;
        uniform vec2 uQuad, uGaze;
        uniform float uA, uTop, uBot, uSide, uIrisR, uLineW, uWing, uOpen, uHappy;
        uniform vec3 uWhite, uIris, uPupil, uLid, uLine;
        float eyeGlint = 0.0;`,
      )
      .replace(
        '#include <color_fragment>',
        `#include <color_fragment>
        {
          vec2 p = (vEye - 0.5) * uQuad;
          float t = 1.0 - pow(clamp(abs(p.x) / uA, 0.0, 1.0), 2.0);
          // El rabillo de afuera, un poquito más alto.
          float lift = uSide * p.x / uA * 0.12 * uTop;
          float top = uTop * t + lift;
          float bot = -uBot * t + lift * 0.5;
          float lid = mix(bot, top, uOpen);
          bool across = abs(p.x) < uA;
          vec3 color = vec3(0.0);
          float alpha = 0.0;
          if (uHappy > 0.5) {
            // Arquito hacia arriba, como al reír con los ojos cerrados.
            float arc = -uBot * 0.4 + (uTop + uBot) * 0.75 * t;
            if (abs(p.x) < uA * 0.95 && abs(p.y - arc) < uLineW * 0.75) { color = uLine; alpha = 1.0; }
          } else {
            // Arriba del borde del párpado no se dibuja nada: ahí ya está la piel de la cara.
            if (across && p.y > bot && p.y < lid) {
              alpha = 1.0;
              {
                vec2 c = uGaze * vec2(uA - uIrisR * 1.2, uTop * 0.35);
                float d = length(p - c);
                color = uWhite;
                if (d < uIrisR) color = mix(uIris * 1.25, uIris * 0.7, smoothstep(0.2, 1.0, d / uIrisR));
                if (d < uIrisR * 0.45) color = uPupil;
                // El brillito: arriba a la izquierda del iris (la misma luz en los dos ojos).
                if (length(p - c - vec2(-0.38, 0.4) * uIrisR) < uIrisR * 0.28) { color = vec3(1.0); eyeGlint = 1.0; }
                // La sombra que hace el párpado sobre el ojo.
                color *= mix(1.0, 0.78, smoothstep(uLineW * 2.5, 0.0, lid - p.y));
              }
            }
            // La línea de pestañas sobre el borde del párpado; abajo, otra muy finita.
            if (across && p.y > lid - uLineW * 0.35 && p.y < lid + uLineW * 0.65 && p.y > bot - uLineW * 0.3) { color = uLine; alpha = 1.0; }
            if (across && uOpen > 0.15 && abs(p.y - bot) < uLineW * 0.22) { color = mix(uLid, uLine, 0.55); alpha = 1.0; }
            // En ella, la colita de las pestañas hacia afuera: sale del borde del párpado cerca del rabillo y sube.
            float corner = uA * 0.88;
            float t0 = 1.0 - (corner / uA) * (corner / uA);
            float lid0 = mix(-uBot * t0 + 0.06 * uTop, uTop * t0 + 0.12 * uTop * corner / uA, uOpen);
            float outer = uSide * p.x - corner;
            // Cerrados, la colita es más corta y más plana.
            float reach = uA * mix(0.16, 0.36, uOpen);
            float wingY = lid0 + uLineW * 0.15 + outer * mix(0.25, 0.5, uOpen);
            if (uWing > 0.5 && outer > 0.0 && outer < reach && abs(p.y - wingY) < uLineW * 0.55 * (1.0 - outer / reach)) { color = uLine; alpha = 1.0; }
          }
          // Lo de afuera del dibujo no se pinta; lo de adentro toma la opacidad del material (al volverse fantasma).
          if (alpha < 0.5) discard;
          diffuseColor = vec4(color, opacity);
        }`,
      )
      .replace('#include <emissivemap_fragment>', '#include <emissivemap_fragment>\ntotalEmissiveRadiance += vec3(0.5) * eyeGlint;');
  };
  return { material, uniforms };
}

// Qué tan adelante está la piel a una distancia `x` del centro de la cara, con un pelito de aire para no tocarla.
const SKIN_GAP = 0.0007;
const surface = (spec: FaceSpec, x: number) => spec.front + SKIN_GAP - Math.max(0, Math.abs(x) - spec.flat) * spec.slope;

// Dobla una pieza plana (centrada en `centerX` de la cara) para que siga la piel.
function wrap(geometry: BufferGeometry, spec: FaceSpec, centerX: number, lift = 0) {
  const position = geometry.getAttribute('position');
  for (let i = 0; i < position.count; i++) position.setZ(i, surface(spec, centerX + position.getX(i)) + lift);
  position.needsUpdate = true;
  geometry.computeVertexNormals();
  return geometry;
}

/**
 * Una ceja en arco suave: baja junto a la nariz, sube hasta su punto más alto a un poco más de la mitad y termina
 * apenas más baja, afinándose hacia la punta (si la punta de afuera cae mucho, la cara se ve preocupada).
 * `side`: de qué lado de la cara (la punta de adentro queda hacia el centro).
 */
function browGeometry(width: number, side: number) {
  const length = width * 0.95;
  const rise = width * 0.13;
  const thick = width * 0.12;
  const steps = 40;
  const positions: number[] = [];
  const at = (u: number, edge: number) => {
    const y = rise * Math.sin(Math.PI * u * 0.85) + edge * thick * (1 - 0.6 * u) * 0.5;
    return [side * (u - 0.5) * length, y - rise * 0.5, 0];
  };
  for (let i = 0; i < steps; i++) {
    const u0 = i / steps;
    const u1 = (i + 1) / steps;
    positions.push(...at(u0, -1), ...at(u1, -1), ...at(u1, 1), ...at(u0, -1), ...at(u1, 1), ...at(u0, 1));
  }
  const geometry = new BufferGeometry();
  geometry.setAttribute('position', new Float32BufferAttribute(positions, 3));
  geometry.computeVertexNormals();
  return geometry;
}

export class FaceEyes {
  readonly group = new Group();
  private readonly eyes: ReturnType<typeof eyeMaterial>[] = [];
  private readonly brows: Mesh[] = [];
  private readonly browY: number;
  // Para que se desvanezcan con el resto del personaje (al volverse fantasma).
  readonly materials: MeshLambertMaterial[] = [];

  constructor(head: Object3D, readonly spec: FaceSpec) {
    for (const side of [1, -1]) {
      const eye = eyeMaterial(spec, side);
      // Con muchas columnas (de 1 mm), para doblarlo donde la cara se va hacia la sien: con pocas, el tramo recto entre
      // dos columnas cortaba la esquina y la piel asomaba en una rayita a lo largo del ojo.
      const mesh = new Mesh(wrap(new PlaneGeometry(spec.width * 1.6, spec.width * 1.1, 64, 1), spec, side * spec.x), eye.material);
      mesh.position.set(side * spec.x, spec.y, 0);
      this.group.add(mesh);
      this.eyes.push(eye);
      this.materials.push(eye.material);
      // La ceja: fina, del color del pelo, en un arco tranquilo.
      const browX = side * (spec.x + spec.width * 0.06);
      const brow = new Mesh(wrap(browGeometry(spec.width, side), spec, browX), new MeshLambertMaterial({ color: spec.hair, side: DoubleSide }));
      brow.position.set(browX, spec.y + spec.width * 0.46, 0);
      this.group.add(brow);
      this.brows.push(brow);
      this.materials.push(brow.material as MeshLambertMaterial);
    }
    this.browY = spec.y + spec.width * 0.46;
    head.add(this.group);
  }

  set(look: EyeLook) {
    this.eyes.forEach(({ uniforms }) => {
      uniforms.uOpen.value = look.open;
      uniforms.uHappy.value = look.happy > 0.5 ? 1 : 0;
      uniforms.uGaze.value = [look.gazeX, look.gazeY];
    });
    this.brows.forEach((brow) => (brow.position.y = this.browY + this.spec.width * 0.18 * (look.brows + look.happy * 0.6)));
  }

  dispose() {
    this.group.removeFromParent();
    this.group.traverse((object) => {
      if (object instanceof Mesh) {
        object.geometry.dispose();
        (object.material as MeshLambertMaterial).dispose();
      }
    });
  }
}

/**
 * Mete hacia adentro de la cabeza las ranuras de los ojos del modelo, para que no asomen detrás de los ojos nuevos.
 * Se hace al cargar (y no en el generador) porque el modelo de ella se retocó a mano después de generarlo.
 */
const DEPTH = 0.03;
export function hideModelEyes(root: Object3D, spec: FaceSpec, hidden = true) {
  const color = new Color();
  root.traverse((object) => {
    if (!(object instanceof Mesh)) return;
    const geometry = object.geometry as BufferGeometry;
    const colors = geometry.getAttribute('color');
    if (!colors || Boolean(geometry.userData.eyesHidden) === hidden) return;
    geometry.userData.eyesHidden = hidden;
    const position = geometry.getAttribute('position');
    // Las ranuras: los vértices oscuros justo donde van los ojos (el pelo queda más arriba y más afuera). Bien adentro:
    // con 1,5 cm, la punta de afuera asomaba por el bisel de la sien como una rayita oscura.
    const shift = hidden ? -DEPTH : DEPTH;
    for (let i = 0; i < position.count; i++) {
      color.fromBufferAttribute(colors, i);
      const x = Math.abs(position.getX(i));
      const y = position.getY(i);
      // Al volver a mostrarlas, se buscan donde quedaron (más atrás).
      const z = position.getZ(i) + (hidden ? 0 : DEPTH);
      const dark = color.r + color.g + color.b < 0.12;
      if (dark && x > 0.008 && x < 0.065 && Math.abs(y - spec.standing) < 0.014 && z > spec.z - 0.014) position.setZ(i, position.getZ(i) + shift);
    }
    position.needsUpdate = true;
  });
}

// Parpadeos: cada tanto (2,5–5,5 s), a veces dos seguidos. Devuelve cuánto están abiertos ahora (0–1).
export function blinker(seed: number) {
  let next = 1.5 + seed;
  let double = false;
  return (time: number) => {
    if (time > next + 0.16) {
      double = !double && Math.sin(next * 12.9898 + seed) > 0.6;
      next = time + (double ? 0.22 : 2.5 + 3 * (0.5 + 0.5 * Math.sin(next * 78.233 + seed * 3)));
    }
    const u = (time - next) / 0.16;
    return u < 0 || u > 1 ? 1 : Math.abs(u * 2 - 1);
  };
}
