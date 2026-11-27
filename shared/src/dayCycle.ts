/**
 * El día del bosque (docs/juntos.md, JU-40 y JU-41): acelerado y el mismo para los dos. Sale de la hora (Date.now()),
 * así los dos teléfonos lo calculan igual sin preguntarle a nadie (también sin conexión). Todo es *borrador*.
 */
// Un día de juego (ms): mañana 8 min, día 14, tarde 8, noche 10.
export const DAY_MS = 40 * 60 * 1000;

// Los momentos del día y dónde está cada uno (fracción del día). Entre uno y otro, se pasa de a poco.
export type DayMoment = 'noche' | 'mañana' | 'dia' | 'tarde';
export const DAY_KEYS: { at: number; moment: DayMoment }[] = [
  { at: 0.0, moment: 'noche' },
  { at: 0.05, moment: 'mañana' },
  { at: 0.18, moment: 'mañana' },
  { at: 0.26, moment: 'dia' },
  { at: 0.54, moment: 'dia' },
  { at: 0.62, moment: 'tarde' },
  { at: 0.74, moment: 'tarde' },
  { at: 0.81, moment: 'noche' },
  { at: 1.0, moment: 'noche' },
];

/** Qué fracción del día es (0–1). `offset` corre el reloj (para probar). */
export const dayFraction = (now: number, offset = 0) => ((((now + offset) % DAY_MS) + DAY_MS) % DAY_MS) / DAY_MS;

/** Cuánto pesa cada momento ahora (suman 1). */
export function dayWeights(fraction: number): Record<DayMoment, number> {
  const weights: Record<DayMoment, number> = { noche: 0, mañana: 0, dia: 0, tarde: 0 };
  for (let i = 0; i < DAY_KEYS.length - 1; i++) {
    const a = DAY_KEYS[i];
    const b = DAY_KEYS[i + 1];
    if (fraction < a.at || fraction > b.at) continue;
    const u = b.at > a.at ? (fraction - a.at) / (b.at - a.at) : 0;
    const k = u * u * (3 - 2 * u);
    weights[a.moment] += 1 - k;
    weights[b.moment] += k;
    return weights;
  }
  weights.noche = 1;
  return weights;
}

// La lluvia: dos por día de juego, de 3 a 5 minutos, a horas que salen del número del día (iguales en los dos teléfonos).
// Empieza y termina de a poco.
const RAIN_FADE_MS = 40 * 1000;
export function rainAmount(now: number, offset = 0) {
  const t = now + offset;
  const day = Math.floor(t / DAY_MS);
  let amount = 0;
  for (const d of [day - 1, day]) {
    for (const [start, length] of rainsOf(d)) {
      const from = d * DAY_MS + start;
      const to = from + length;
      if (t < from || t > to) continue;
      amount = Math.max(amount, Math.min(1, (t - from) / RAIN_FADE_MS, (to - t) / RAIN_FADE_MS));
    }
  }
  return amount;
}

function rainsOf(day: number): [number, number][] {
  const random = hash(day);
  return [0, 1].map((i) => {
    // Una en la primera mitad del día y otra en la segunda.
    const start = (i * 0.5 + 0.05 + random() * 0.35) * DAY_MS;
    const length = (3 + random() * 2) * 60 * 1000;
    return [start, length];
  });
}

// Números al azar que salen siempre iguales para el mismo día.
function hash(seed: number) {
  let s = (seed * 2654435761) >>> 0 || 1;
  return () => {
    s ^= s << 13;
    s >>>= 0;
    s ^= s >>> 17;
    s ^= s << 5;
    s >>>= 0;
    return s / 4294967296;
  };
}
