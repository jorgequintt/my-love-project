import { Color } from 'three';
import type { Atmosphere } from '@shared/world/types.ts';

type ColorKey = 'skyTop' | 'skyHorizon' | 'skyGlow' | 'sunColor' | 'ambientColor';
type NumberKey = 'fogNear' | 'fogFar' | 'sunIntensity' | 'ambientIntensity';
const COLOR_KEYS: ColorKey[] = ['skyTop', 'skyHorizon', 'skyGlow', 'sunColor', 'ambientColor'];
const NUMBER_KEYS: NumberKey[] = ['fogNear', 'fogFar', 'sunIntensity', 'ambientIntensity'];

type Values = Record<ColorKey, Color> & Record<NumberKey, number>;

const toValues = (a: Atmosphere): Values => ({
  ...(Object.fromEntries(COLOR_KEYS.map((k) => [k, new Color(a[k])])) as Record<ColorKey, Color>),
  ...(Object.fromEntries(NUMBER_KEYS.map((k) => [k, a[k]])) as Record<NumberKey, number>),
});

const smooth = (t: number) => t * t * (3 - 2 * t);

/**
 * El cielo y la luz, vivos: la escena los lee cada cuadro. Un evento puede llevarlos a otro color
 * con una transición suave, y volver después. No provoca renders de React.
 */
export class LiveAtmosphere {
  readonly current: Values;
  private base: Values;
  private from: Values;
  private to: Values;
  private startedAt = 0;
  private duration = 0;

  constructor(base: Atmosphere) {
    this.base = toValues(base);
    this.current = toValues(base);
    this.from = toValues(base);
    this.to = toValues(base);
  }

  // El cielo de reposo del mundo (lo que se edita en el editor). Se aplica al instante.
  setBase(base: Atmosphere) {
    this.base = toValues(base);
    this.jump(this.base);
  }

  // Lleva el cielo hacia `target` en `seconds`. Lo que no se indica queda como está.
  transition(target: Partial<Atmosphere>, seconds: number, now = performance.now() / 1000) {
    this.from = this.copy(this.current);
    this.to = this.copy(this.current);
    for (const key of COLOR_KEYS) if (typeof target[key] === 'string') this.to[key].set(target[key]);
    for (const key of NUMBER_KEYS) if (typeof target[key] === 'number') this.to[key] = target[key];
    this.startedAt = now;
    this.duration = Math.max(seconds, 0.001);
  }

  restore(seconds: number, now = performance.now() / 1000) {
    this.from = this.copy(this.current);
    this.to = this.copy(this.base);
    this.startedAt = now;
    this.duration = Math.max(seconds, 0.001);
  }

  update(now = performance.now() / 1000) {
    const t = smooth(Math.min(Math.max((now - this.startedAt) / this.duration, 0), 1));
    for (const key of COLOR_KEYS) this.current[key].copy(this.from[key]).lerp(this.to[key], t);
    for (const key of NUMBER_KEYS) this.current[key] = this.from[key] + (this.to[key] - this.from[key]) * t;
  }

  private jump(values: Values) {
    this.from = this.copy(values);
    this.to = this.copy(values);
    for (const key of COLOR_KEYS) this.current[key].copy(values[key]);
    for (const key of NUMBER_KEYS) this.current[key] = values[key];
  }

  private copy(values: Values): Values {
    return {
      ...(Object.fromEntries(COLOR_KEYS.map((k) => [k, values[k].clone()])) as Record<ColorKey, Color>),
      ...(Object.fromEntries(NUMBER_KEYS.map((k) => [k, values[k]])) as Record<NumberKey, number>),
    };
  }
}
