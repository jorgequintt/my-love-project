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
// El día del bosque (JU-40): la mañana y el día (la tarde es el cielo del mundo, el que se edita; la noche, la de
// arriba). Y la lluvia (JU-41), que oscurece y acerca la niebla. *borrador*
// Más vivos (Jorge, 27 nov: «se ve algo gris»): cielo más azul, horizonte claro, luz menos gris y menos neblina.
const MORNING: Atmosphere = {
  skyTop: '#6f9fe6',
  skyHorizon: '#ffc4a0',
  skyGlow: '#ffcf86',
  sunColor: '#ffd9ab',
  sunIntensity: 2.1,
  ambientColor: '#e6cfcf',
  ambientIntensity: 0.85,
  fogNear: 34,
  fogFar: 190,
};
const DAY: Atmosphere = {
  skyTop: '#4a92ea',
  skyHorizon: '#a6d6f2',
  skyGlow: '#fff1c4',
  // (Menos luz ambiente y más tibia: con tanta luz blanca de todos lados los personajes se veían pálidos.)
  // (Y rosada, no amarillenta: Jorge, 27 nov.)
  sunColor: '#fff0e6',
  sunIntensity: 2.6,
  ambientColor: '#ead2da',
  ambientIntensity: 0.95,
  fogNear: 45,
  fogFar: 230,
};
const RAIN: Atmosphere = {
  skyTop: '#59607a',
  skyHorizon: '#8d90a3',
  skyGlow: '#a9a9b8',
  sunColor: '#b9bccb',
  sunIntensity: 0.9,
  ambientColor: '#9a9cb0',
  ambientIntensity: 1.1,
  fogNear: 12,
  fogFar: 80,
};
export type DayWeights = { noche: number; mañana: number; dia: number; tarde: number };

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
  private morning: Values = toValues(MORNING);
  private day: Values = toValues(DAY);
  private rain: Values = toValues(RAIN);
  // El cielo del momento del día (si el día corre); si no, el del mundo.
  private cycle: Values | null = null;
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

  /**
   * El momento del día (cuánto pesa cada uno) y cuánto llueve (0–1): el cielo de reposo pasa a ser esa mezcla (la tarde
   * es el cielo del mundo). La noche del baile sigue mandando encima.
   */
  setDay(weights: DayWeights, rain: number) {
    const cycle = (this.cycle ??= this.copy(this.base));
    const parts: [Values, number][] = [
      [this.night, weights.noche],
      [this.morning, weights.mañana],
      [this.day, weights.dia],
      [this.base, weights.tarde],
    ];
    for (const key of COLOR_KEYS) {
      cycle[key].setRGB(0, 0, 0);
      for (const [values, w] of parts) {
        cycle[key].r += values[key].r * w;
        cycle[key].g += values[key].g * w;
        cycle[key].b += values[key].b * w;
      }
      cycle[key].lerp(this.rain[key], rain * 0.6);
    }
    for (const key of NUMBER_KEYS) {
      cycle[key] = parts.reduce((sum, [values, w]) => sum + values[key] * w, 0);
      cycle[key] += (this.rain[key] - cycle[key]) * rain * 0.6;
    }
  }

  // El cielo de reposo, ya llevado hacia la noche lo que corresponda.
  private restingSky() {
    const n = Math.min(Math.max(this.nightAmount, 0), 1);
    const base = this.cycle ?? this.base;
    for (const key of COLOR_KEYS) this.resting[key].copy(base[key]).lerp(this.night[key], n);
    for (const key of NUMBER_KEYS) this.resting[key] = base[key] + (this.night[key] - base[key]) * n;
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
