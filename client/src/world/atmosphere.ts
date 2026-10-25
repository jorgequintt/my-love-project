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

// La noche del jardín: el cielo del baile del claro, con luna en vez de sol, y luz suficiente para seguir caminando.
const NIGHT: Atmosphere = {
  skyTop: '#0f0d24',
  skyHorizon: '#2b2350',
  skyGlow: '#7d86c9',
  sunColor: '#a9b8ff',
  sunIntensity: 0.8,
  ambientColor: '#7f74c9',
  ambientIntensity: 1.25,
  fogNear: 18,
  fogFar: 120,
};
// Cuánto tardan las estrellas en seguir a lo pedido (segundos, más o menos).
const STARS_RATE = 0.6;

/**
 * El cielo y la luz, vivos: la escena los lee cada cuadro. Un evento puede llevarlos a otro color
 * con una transición suave, y volver después. No provoca renders de React.
 *
 * Además, la noche: `nightAmount` (0–1) lleva el cielo de reposo hacia la noche (después del baile del claro, o
 * caminando hacia la fuente), y `starsAmount` (0–1) cuántas estrellas se ven; `stars` es lo que se ve ahora.
 */
export class LiveAtmosphere {
  readonly current: Values;
  nightAmount = 0;
  starsAmount = 0;
  stars = 0;
  private base: Values;
  private night: Values = toValues(NIGHT);
  private resting: Values;
  private from: Values;
  private to: Values;
  private startedAt = 0;
  private duration = 0;
  // Volviendo (o quedándose) en el cielo de reposo, que cambia con la noche; si no, yendo hacia lo que pidió un evento.
  private restoring = true;
  private lastUpdate = 0;

  constructor(base: Atmosphere) {
    this.base = toValues(base);
    this.current = toValues(base);
    this.from = toValues(base);
    this.to = toValues(base);
    this.resting = toValues(base);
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
    this.restoring = false;
  }

  restore(seconds: number, now = performance.now() / 1000) {
    this.from = this.copy(this.current);
    this.startedAt = now;
    this.duration = Math.max(seconds, 0.001);
    this.restoring = true;
  }

  update(now = performance.now() / 1000) {
    const t = smooth(Math.min(Math.max((now - this.startedAt) / this.duration, 0), 1));
    const target = this.restoring ? this.restingSky() : this.to;
    for (const key of COLOR_KEYS) this.current[key].copy(this.from[key]).lerp(target[key], t);
    for (const key of NUMBER_KEYS) this.current[key] = this.from[key] + (target[key] - this.from[key]) * t;
    const dt = this.lastUpdate ? Math.min(now - this.lastUpdate, 0.1) : 0;
    this.lastUpdate = now;
    this.stars += (this.starsAmount - this.stars) * (1 - Math.exp(-STARS_RATE * dt));
  }

  // El cielo de reposo, ya llevado hacia la noche lo que corresponda.
  private restingSky() {
    const n = Math.min(Math.max(this.nightAmount, 0), 1);
    for (const key of COLOR_KEYS) this.resting[key].copy(this.base[key]).lerp(this.night[key], n);
    for (const key of NUMBER_KEYS) this.resting[key] = this.base[key] + (this.night[key] - this.base[key]) * n;
    return this.resting;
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
