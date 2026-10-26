import { DataTexture, LinearFilter, LinearMipmapLinearFilter, RGBAFormat, UnsignedByteType } from 'three';

/**
 * Un brillo redondo (para halos, luciérnagas, gotas, el anillo del portal): blanco, con la transparencia bajando del
 * centro hacia el borde según `stops` ([distancia del centro 0–1, opacidad], en orden).
 *
 * Se calcula píxel por píxel en vez de dibujarlo con un degradado del canvas: Safari (el iPhone) «tramea» los
 * degradados del canvas con un ruido distinto en cada canal de color, y con la luz sumada de los brillos y el realce de
 * color del final, ese ruido se veía como puntitos de colores juntándose en el centro.
 */
export function radialGlow(size: number, stops: readonly [number, number][]) {
  const data = new Uint8Array(size * size * 4);
  const center = (size - 1) / 2;
  const alphaAt = (t: number) => {
    if (t >= 1) return 0;
    for (let i = 1; i < stops.length; i++) {
      const [t1, a1] = stops[i];
      if (t <= t1) {
        const [t0, a0] = stops[i - 1];
        return a0 + ((a1 - a0) * (t - t0)) / Math.max(t1 - t0, 1e-6);
      }
    }
    return stops[stops.length - 1][1];
  };
  for (let y = 0; y < size; y++) {
    for (let x = 0; x < size; x++) {
      const t = Math.hypot(x - center, y - center) / (size / 2);
      const i = (y * size + x) * 4;
      data[i] = data[i + 1] = data[i + 2] = 255;
      data[i + 3] = Math.round(255 * alphaAt(t));
    }
  }
  const texture = new DataTexture(data, size, size, RGBAFormat, UnsignedByteType);
  texture.magFilter = LinearFilter;
  texture.minFilter = LinearMipmapLinearFilter;
  texture.generateMipmaps = true;
  texture.needsUpdate = true;
  return texture;
}
