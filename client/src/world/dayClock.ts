import { dayFraction, dayWeights, rainAmount } from '@shared/dayCycle.ts';

/**
 * El momento del día y la lluvia de ahora (JU-40, JU-41), iguales en los dos teléfonos. En desarrollo,
 * `window.__hora = 0.3` fija la fracción del día y `window.__lluvia = 1` hace llover, para probar.
 */
export function dayClock() {
  const now = Date.now();
  const dev = import.meta.env.DEV ? (window as unknown as { __hora?: number; __lluvia?: number }) : {};
  const fraction = typeof dev.__hora === 'number' ? dev.__hora : dayFraction(now);
  const rain = typeof dev.__lluvia === 'number' ? dev.__lluvia : rainAmount(now);
  return { fraction, weights: dayWeights(fraction), rain };
}
