import { useEffect, useMemo, useRef } from 'react';
import { useFrame, useThree } from '@react-three/fiber';
import { Color, PointLight } from 'three';
import { ASSET_TYPES } from '@shared/world/catalog.ts';
import type { WorldDoc } from '@shared/world/types.ts';
import { PALETTE } from '../ui/theme';
import { BUILDERS } from './builders';

// DESHABILITADO (19 sep): Jorge volvió al halo (sprite) para las luces del jardín; este componente
// queda completo y probado, pero sin montar en `WorldScene.tsx`. Para reactivarlo, `<WorldLights doc={doc} />`
// junto a `<Ground />`. Los puntos de anclaje (`BUILDERS[type].halos`) los usa también el halo.

// Cuántas luces reales hay a la vez, como máximo. No es cuántos farolitos hay en el jardín — es cuántos
// iluminan de verdad en un momento dado; los demás siguen brillando (son autoiluminados, no reciben
// luz), solo no bañan el pasto de alrededor. El número se queda fijo siempre: three.js recompila el
// shader de cada material iluminado cuando cambia CUÁNTAS luces hay activas en la escena, así que las
// cinco viven montadas todo el tiempo y solo se reubican; lo que se apaga es su intensidad, nunca la luz.
const MAX_LIGHTS = 5;
// Más allá de esto una luz no se nota: mejor gastarla en un foco que sí se ve de cerca.
const LIGHT_DISTANCE = 3.4;
const LIGHT_DECAY = 2;
const LIGHT_INTENSITY = 16;
// Cada cuánto se vuelve a elegir qué focos son "los cercanos". Son objetos quietos: con 4 veces por
// segundo alcanza, y así el costo de medir distancias no se paga en cada cuadro.
const RETARGET_SECONDS = 0.25;
const FADE_RATE = 8;

type Anchor = { x: number; y: number; z: number };

// Un punto por foco (llama, bombilla) en coordenadas del mundo, para cada farolito, farol, guirnalda
// o vela que haya en el documento. La geometría que brilla ya existe (`builder.glow`); esto solo dice
// dónde poner la luz que de verdad ilumina alrededor.
function collectAnchors(doc: WorldDoc): Anchor[] {
  const anchors: Anchor[] = [];
  for (const type of ASSET_TYPES) {
    const local = BUILDERS[type].halos?.();
    const items = doc.objects[type];
    if (!local || !items) continue;
    for (const item of items) {
      const cos = Math.cos(item.r);
      const sin = Math.sin(item.r);
      for (const [hx, hy, hz] of local) {
        anchors.push({
          x: item.x + (hx * cos + hz * sin) * item.s,
          y: hy * item.s,
          z: item.z + (-hx * sin + hz * cos) * item.s,
        });
      }
    }
  }
  return anchors;
}

const distanceSq = (a: Anchor, x: number, y: number, z: number) => (a.x - x) ** 2 + (a.y - y) ** 2 + (a.z - z) ** 2;

/**
 * Un puñado de luces reales que se reparten entre los focos más cercanos a la cámara. Iluminan de
 * verdad el pasto y el sendero de alrededor — lo que la geometría autoiluminada por sí sola no hace.
 *
 * Reasignación estable y sin parpadeo: si un foco ya iluminado sigue entre los más cercanos, conserva
 * su misma luz (nada cambia). Cuando una luz sí pasa a otro foco, arranca apagada ahí y sube desde cero
 * — nunca aparece ya brillando en el lugar nuevo, ni salta de un lugar a otro estando encendida.
 */
export function WorldLights({ doc }: { doc: WorldDoc }) {
  const camera = useThree((s) => s.camera);
  const anchors = useMemo(() => collectAnchors(doc), [doc]);
  const lights = useMemo(
    () => Array.from({ length: MAX_LIGHTS }, () => new PointLight(new Color(PALETTE.candle), 0, LIGHT_DISTANCE, LIGHT_DECAY)),
    [],
  );
  useEffect(() => () => lights.forEach((light) => light.dispose()), [lights]);
  // Qué anclaje (índice en `anchors`) tiene cada luz asignado ahora mismo, o ninguno.
  const assigned = useRef<(number | null)[]>(Array(MAX_LIGHTS).fill(null));
  const clock = useRef(RETARGET_SECONDS);

  useFrame((_, dt) => {
    clock.current += dt;
    if (clock.current >= RETARGET_SECONDS && anchors.length > 0) {
      clock.current = 0;
      const nearest = anchors
        .map((_, index) => index)
        .sort((a, b) => distanceSq(anchors[a], camera.position.x, camera.position.y, camera.position.z) - distanceSq(anchors[b], camera.position.x, camera.position.y, camera.position.z))
        .slice(0, MAX_LIGHTS);
      const free = new Set(nearest);
      const previous = assigned.current;
      const next: (number | null)[] = previous.map((index) => {
        if (index !== null && free.has(index)) {
          free.delete(index);
          return index;
        }
        return null;
      });
      const leftover = [...free];
      for (let i = 0; i < MAX_LIGHTS && leftover.length > 0; i++) {
        if (next[i] === null) next[i] = leftover.shift()!;
      }
      // Una luz que pasa a un foco distinto arranca en cero: se enciende ahí desde la oscuridad, en
      // vez de saltar ya brillando. Apagarse (pasar a `null`) sigue el desvanecido normal de abajo.
      next.forEach((index, i) => {
        if (index !== null && index !== previous[i]) lights[i].intensity = 0;
      });
      assigned.current = next;
    }

    const blend = 1 - Math.exp(-FADE_RATE * dt);
    lights.forEach((light, i) => {
      const index = assigned.current[i];
      if (index !== null) light.position.set(anchors[index].x, anchors[index].y, anchors[index].z);
      const target = index !== null ? LIGHT_INTENSITY : 0;
      light.intensity += (target - light.intensity) * blend;
    });
  });

  return (
    <>
      {lights.map((light, i) => (
        <primitive key={i} object={light} />
      ))}
    </>
  );
}
