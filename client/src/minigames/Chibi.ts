import { Box3, CircleGeometry, Euler, Group, Mesh, MeshBasicMaterial, Quaternion, RingGeometry, Vector3, type Material, type Object3D } from 'three';
import { clone as cloneSkinned } from 'three/examples/jsm/utils/SkeletonUtils.js';
import { HUMANOID_BONES, resolveHumanoidBones, type HumanoidBoneName, type HumanoidBones } from '../characters/bones';
import { solveTwoBoneIK } from '../characters/twoBoneIK';

const DEG = Math.PI / 180;
const GHOST_FADE = 0.72;
const euler = new Euler();
const delta = new Quaternion();
const X = new Quaternion();
const Z = new Quaternion();
const AXIS_X = new Vector3(1, 0, 0);
const AXIS_Z = new Vector3(0, 0, 1);

/**
 * Ojos de los chibis, dibujados aquí y no en el modelo:
 * puntos (redondos y oscuros), brillo (con un reflejo, se ven vivos) o felices (arquitos cerrados, sonriendo).
 */
export type EyeStyle = 'dots' | 'sparkle' | 'happy';
export const EYE_STYLES: readonly EyeStyle[] = ['dots', 'sparkle', 'happy'];
const EYE_PARAM = new URLSearchParams(location.search).get('ojos');
export const DEFAULT_EYES: EyeStyle = EYE_STYLES.includes(EYE_PARAM as EyeStyle) ? (EYE_PARAM as EyeStyle) : 'sparkle';
// Dónde van, en unidades del modelo y respecto de la cabeza (los anota el generador de maniquíes).
type EyeSpec = { x: number; y: number; z: number; width: number; height: number };
const EYE_COLOR = '#1a1424';
const BLINK_MS = 130;

/**
 * Un personaje chibi para los minijuegos. Sin animaciones grabadas: cada juego lo posa por código,
 * cada cuadro, partiendo de la pose de reposo del modelo (pose T en los maniquíes).
 */
export class Chibi {
  readonly root = new Group();
  readonly bones: HumanoidBones;
  readonly height: number;
  private readonly rest = new Map<HumanoidBoneName, Quaternion>();
  private readonly restHipsY: number;
  private readonly materials: Material[] = [];
  private ghost = 0;
  private golden = false;
  private eyeSpec: EyeSpec | null = null;
  private readonly eyes: Group[] = [];
  private eyeStyle: EyeStyle;
  private blinkAt = performance.now() + 1500 + Math.random() * 3000;
  private cheering = false;
  // Largo del muslo y de la pierna (unidades del modelo), para agacharse sin que los pies se hundan.
  private readonly thigh: number;
  private readonly shin: number;

  constructor(source: { scene: Object3D }, scale = 1, eyes: EyeStyle = DEFAULT_EYES) {
    const model = cloneSkinned(source.scene);
    this.eyeStyle = eyes;
    this.root.add(model);
    this.root.updateMatrixWorld(true);
    const bounds = new Box3().setFromObject(model);
    this.height = (bounds.max.y - bounds.min.y) * scale;
    this.root.scale.setScalar(scale);
    this.bones = resolveHumanoidBones(model);
    for (const name of HUMANOID_BONES) this.rest.set(name, this.bones[name].quaternion.clone());
    this.restHipsY = this.bones.Hips.position.y;
    this.root.updateMatrixWorld(true);
    const at = (name: HumanoidBoneName) => this.bones[name].getWorldPosition(new Vector3());
    this.thigh = at('LeftUpperLeg').distanceTo(at('LeftLowerLeg')) / scale;
    this.shin = at('LeftLowerLeg').distanceTo(at('LeftFoot')) / scale;
    model.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh) return;
      mesh.material = (mesh.material as Material).clone();
      mesh.frustumCulled = false;
      this.materials.push(mesh.material as Material);
    });
    model.traverse((object) => (this.eyeSpec ??= (object.userData.eyes as EyeSpec | undefined) ?? null));
    this.buildEyes();
  }

  setEyes(style: EyeStyle) {
    if (style === this.eyeStyle) return;
    this.eyeStyle = style;
    this.buildEyes();
  }

  private buildEyes() {
    for (const eye of this.eyes.splice(0)) {
      eye.removeFromParent();
      eye.traverse((object) => {
        const mesh = object as Mesh;
        if (!mesh.isMesh) return;
        mesh.geometry.dispose();
        const material = mesh.material as Material;
        material.dispose();
        this.materials.splice(this.materials.indexOf(material), 1);
      });
    }
    const spec = this.eyeSpec;
    if (!spec) return;
    const r = Math.min(spec.width, spec.height) * 0.42;
    const piece = (geometry: CircleGeometry | RingGeometry, color: string, x = 0, y = 0, z = 0) => {
      const material = new MeshBasicMaterial({ color });
      this.materials.push(material);
      const mesh = new Mesh(geometry, material);
      mesh.position.set(x, y, z);
      // Se quedan oscuros aunque el resto del cuerpo se vuelva de oro.
      mesh.userData.keepMaterial = true;
      mesh.frustumCulled = false;
      return mesh;
    };
    // Cada ojo lleva las dos caras: la de su estilo (abierta) y los arquitos felices, que se muestran al festejar.
    for (const side of [1, -1]) {
      const eye = new Group();
      // Un pelo por delante de la cara, para que no se hundan en ella.
      eye.position.set(side * spec.x, spec.y, spec.z + 0.004);
      const open = new Group();
      open.name = 'open';
      if (this.eyeStyle !== 'happy') {
        open.add(piece(new CircleGeometry(r, 20), EYE_COLOR));
        if (this.eyeStyle === 'sparkle') {
          // El reflejo grande arriba hacia afuera y uno chiquito abajo: la luz viene del mismo lado en los dos ojos.
          open.add(piece(new CircleGeometry(r * 0.36, 14), '#ffffff', r * 0.32, r * 0.36, 0.001));
          open.add(piece(new CircleGeometry(r * 0.16, 10), '#ffffff', -r * 0.3, -r * 0.38, 0.001));
        }
      }
      // Arquito hacia arriba (∩), como ojos cerrados de sonrisa.
      const happy = piece(new RingGeometry(r * 0.62, r, 20, 1, 0, Math.PI), EYE_COLOR, 0, -r * 0.35);
      happy.name = 'happy';
      eye.add(open, happy);
      this.bones.Head.add(eye);
      this.eyes.push(eye);
    }
    this.showEyes();
  }

  // Parpadeo cada 2,5–6 s, y los arquitos felices cuando festeja (o si ese es su estilo).
  private showEyes() {
    const happy = this.cheering || this.eyeStyle === 'happy';
    const closed = !happy && performance.now() >= this.blinkAt;
    for (const eye of this.eyes) {
      const open = eye.getObjectByName('open')!;
      open.visible = !happy;
      open.scale.y = closed ? 0.12 : 1;
      eye.getObjectByName('happy')!.visible = happy;
    }
  }

  private blink() {
    const now = performance.now();
    if (now > this.blinkAt + BLINK_MS) this.blinkAt = now + 2500 + Math.random() * 3500;
    this.showEyes();
  }

  // Vuelve todos los huesos al reposo; cada juego arma su pose encima.
  reset() {
    // Festejar dura lo que dure llamar a `celebrate` cada cuadro; cada cuadro empieza sin festejo.
    this.cheering = false;
    this.blink();
    for (const name of HUMANOID_BONES) this.bones[name].quaternion.copy(this.rest.get(name)!);
    this.bones.Hips.position.set(0, this.restHipsY, 0);
  }

  // Agacharse: las rodillas se doblan y la cadera baja, para que los pies sigan en el suelo.
  // En unidades del modelo (antes de la escala del chibi).
  dropHips(amount: number) {
    this.bones.Hips.position.y = this.restHipsY - amount;
  }

  /**
   * Agacharse con los pies en el suelo: el muslo va `thigh` grados hacia adelante y la rodilla se dobla
   * `knee` grados; la cadera baja justo lo que acortan las piernas (así los pies no se hunden ni flotan).
   */
  crouch(thigh: number, knee: number) {
    const a = (thigh * Math.PI) / 180;
    const b = ((knee - thigh) * Math.PI) / 180;
    for (const side of ['Left', 'Right'] as const) {
      this.turn(`${side}UpperLeg`, -thigh);
      this.turn(`${side}LowerLeg`, knee);
      this.turn(`${side}Foot`, -(knee - thigh));
    }
    this.dropHips(this.thigh * (1 - Math.cos(a)) + this.shin * (1 - Math.cos(b)));
  }

  // Lleva la mano a un punto del mundo (p. ej. el mango de la pala); el codo apunta hacia `pole`.
  // Hay que llamarlo después de posar el cuerpo, que es de donde cuelga el brazo.
  reach(side: 'Left' | 'Right', target: Vector3, pole: Vector3) {
    this.root.updateMatrixWorld(true);
    solveTwoBoneIK(this.bones[`${side}UpperArm`], this.bones[`${side}LowerArm`], this.bones[`${side}Hand`], target, pole, 1);
  }

  // Giro en grados sobre el reposo del hueso, en el orden X, Y, Z.
  turn(bone: HumanoidBoneName, x: number, y = 0, z = 0) {
    delta.setFromEuler(euler.set(x * DEG, y * DEG, z * DEG));
    this.bones[bone].quaternion.copy(this.rest.get(bone)!).multiply(delta);
  }

  /**
   * Brazo desde la pose T: `down` lo baja hacia el costado y `swing` lo lleva adelante (negativo) o
   * atrás (positivo). Es la misma composición con que se hicieron las animaciones de los maniquíes.
   */
  arm(side: 'Left' | 'Right', down: number, swing: number, elbow = 8) {
    const s = side === 'Left' ? 1 : -1;
    X.setFromAxisAngle(AXIS_X, swing * DEG);
    Z.setFromAxisAngle(AXIS_Z, -s * down * DEG);
    this.bones[`${side}UpperArm`].quaternion.copy(this.rest.get(`${side}UpperArm`)!).multiply(X.multiply(Z));
    this.turn(`${side}LowerArm`, 0, -s * elbow, 0);
  }

  /**
   * Festejo de victoria: saltitos, con los dos brazos en alto que suben y bajan juntos al ritmo del salto
   * (bien arriba en el aire, en diagonal al caer). Sin bamboleo de lado a lado. Devuelve cuánto subirlo (en
   * unidades del mundo) para el saltito; el juego se lo suma a la altura del personaje.
   */
  celebrate(now: number) {
    if (!this.cheering) {
      this.cheering = true;
      this.showEyes();
    }
    const beat = now / 190;
    const jump = Math.abs(Math.sin(beat));
    const down = -45 - 45 * jump;
    const elbow = 15 + 35 * (1 - jump);
    this.arm('Left', down, -10, elbow);
    this.arm('Right', down, -10, elbow);
    this.turn('Head', -10 - 6 * jump, 0, 0);
    // Las piernas se recogen un poco en el aire.
    this.turn('LeftUpperLeg', -20 * jump);
    this.turn('RightUpperLeg', -20 * jump);
    this.turn('LeftLowerLeg', 35 * jump);
    this.turn('RightLowerLeg', 35 * jump);
    return 0.14 * this.height * jump;
  }

  // Derrota: hombros caídos, cabeza gacha y un suspiro lento.
  sulk(now: number) {
    const sigh = Math.sin(now / 900);
    this.arm('Left', 82, 5, 10);
    this.arm('Right', 82, 5, 10);
    this.turn('Spine', 18 + 4 * sigh);
    this.turn('Head', 28 + 4 * sigh, 0, 0);
  }

  // Todo el cuerpo (y lo que lleve puesto) con otro material, p. ej. oro; `null` lo devuelve a su color.
  setSkin(material: Material | null) {
    const on = material !== null;
    if (on === this.golden) return;
    this.golden = on;
    this.root.traverse((object) => {
      const mesh = object as Mesh;
      if (!mesh.isMesh || object.userData.keepMaterial) return;
      if (material) {
        object.userData.ownMaterial ??= mesh.material;
        mesh.material = material;
      } else if (object.userData.ownMaterial) {
        mesh.material = object.userData.ownMaterial as Material;
      }
    });
  }

  // Dónde está la cabeza, en el espacio del personaje (unidades del modelo): para sombreros y estrellitas.
  headLocal(out: Vector3) {
    this.root.updateMatrixWorld(true);
    return this.root.worldToLocal(this.bones.Head.getWorldPosition(out));
  }

  // 0 = presente, 1 = fantasma: sin noticias de esa persona.
  setGhost(amount: number) {
    if (Math.abs(amount - this.ghost) < 0.01) return;
    const wasTransparent = this.ghost > 0.01;
    this.ghost = amount;
    const transparent = amount > 0.01;
    for (const material of this.materials) {
      material.transparent = transparent;
      material.opacity = 1 - GHOST_FADE * amount;
      material.depthWrite = amount < 0.5;
      if (transparent !== wasTransparent) material.needsUpdate = true;
    }
  }
}
