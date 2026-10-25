import type { Material, Mesh, MeshLambertMaterial } from 'three';
import type { AnimalRig } from '../minigames/count/animals';

/**
 * Para que un animalito aparezca y desaparezca desvaneciéndose: cada uno con sus propios materiales (los del
 * minijuego son compartidos) y una función que les pone la opacidad. La sombra se desvanece con él.
 * `shade` oscurece sus colores (1: como son), para que de noche no resalten más que el resto del mundo.
 */
export function fadable(rig: AnimalRig, shade = 1) {
  const parts: { material: MeshLambertMaterial; base: number }[] = [];
  const copies = new Map<Material, MeshLambertMaterial>();
  rig.group.traverse((object) => {
    const mesh = object as Mesh;
    if (!mesh.isMesh) return;
    const source = mesh.material as MeshLambertMaterial;
    let copy = copies.get(source);
    if (!copy) {
      copy = source.clone();
      if (!source.transparent) copy.color.multiplyScalar(shade);
      copies.set(source, copy);
      parts.push({ material: copy, base: source.transparent ? source.opacity : 1 });
    }
    mesh.material = copy;
  });
  let current = -1;
  return (opacity: number) => {
    const o = Math.min(1, Math.max(0, opacity));
    if (Math.abs(o - current) < 0.004) return;
    const wasSolid = current >= 0.999;
    current = o;
    const solid = o >= 0.999;
    for (const { material, base } of parts) {
      material.opacity = base * o;
      // La sombra ya es transparente: solo cambia su opacidad.
      if (base < 1) continue;
      material.transparent = !solid;
      material.depthWrite = solid;
      if (solid !== wasSolid) material.needsUpdate = true;
    }
    rig.group.visible = o > 0.004;
  };
}
