import { Color } from 'three';
import { GARDEN_COLORS } from '../garden/assets';

const meadow = new Color(GARDEN_COLORS.meadow);
const light = new Color(GARDEN_COLORS.meadowLight);
const violet = new Color(GARDEN_COLORS.meadowViolet);

/**
 * El color del prado en un punto (manchas amplias de verdes apagados). Lo usan el suelo y lo que tiene que empalmar
 * con él sin que se note, como el borde de las orillas del agua (River.tsx).
 */
export function groundTone(x: number, z: number, out = new Color()) {
  const patch = 0.5 + 0.5 * Math.sin(x * 0.13 + Math.sin(z * 0.09) * 2) * Math.cos(z * 0.11 - x * 0.05);
  return out.copy(meadow).lerp(light, patch).lerp(violet, Math.max(0, Math.sin(x * 0.05 + z * 0.07)) * 0.5);
}
