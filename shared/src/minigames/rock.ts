import { createRandom } from '../random.ts';
import type { MinigameFinish } from './catalog.ts';

// ¡Magos de oro! (Rock Harden): un volcán les lanza rocas; convertirse en oro protege, pero gasta maná.
// El maná es lo único que hay: no vuelve solo, los golpes lo arrancan y quien se queda sin él, cae.
// El oro dura lo que se mantenga el botón: al soltarlo se vuelve a la normalidad al instante.
export const ROCK_LIMIT = 90;
export const MANA_MAX = 100;
// Transformarse cuesta un poco y mantenerse en oro va gastando rápido: conviene ser preciso.
export const GOLD_START_COST = 0.5;
export const GOLD_DRAIN = 6;
// Un golpe sin oro cuesta mucho más que protegerse bien: aguantarlo nunca conviene.
export const HIT_COST = { rock: 10 } as const;

export type ThrowKind = 'rock';
// at: cuando sale del cráter; flight: cuánto tarda en llegar. El impacto es at + flight. step: en qué corchea
// del compás sale (0 a 7), para acentuar el primer tiempo.
export type Throw = { at: number; flight: number; kind: ThrowKind; step: number };

// El ritmo: la negra empieza lenta y se acelera; cada roca vuela exactamente un compás (4 negras), así que
// llegan con el mismo ritmo con que salieron, un compás después: se escucha el patrón y se lo repite.
export const RHYTHM = { beat: 0.6, fastest: 0.36, speedup: 0.0032, firstAt: 1 } as const;

// Patrones de un compás en corcheas (1 = roca), por dificultad: del «uno por compás» a síncopas en corcheas.
// Cada nivel empieza a esta hora (s).
const TIERS: { from: number; patterns: number[][] }[] = [
  { from: 0, patterns: [[1, 0, 0, 0, 0, 0, 0, 0]] },
  { from: 8, patterns: [[1, 0, 0, 0, 1, 0, 0, 0]] },
  {
    from: 16,
    patterns: [
      [1, 0, 1, 0, 1, 0, 0, 0],
      [1, 0, 0, 0, 1, 0, 1, 0],
      [1, 0, 1, 0, 0, 0, 1, 0],
    ],
  },
  {
    from: 28,
    patterns: [
      [1, 0, 1, 0, 1, 0, 1, 0],
      [1, 0, 1, 1, 1, 0, 0, 0],
      [1, 0, 0, 0, 1, 0, 1, 1],
      [1, 0, 0, 0, 1, 1, 1, 0],
    ],
  },
  {
    from: 40,
    patterns: [
      [1, 1, 1, 0, 1, 0, 0, 0],
      [1, 0, 1, 1, 0, 0, 1, 0],
      [1, 1, 0, 1, 1, 0, 1, 0],
      [1, 0, 1, 0, 1, 1, 1, 0],
    ],
  },
  {
    from: 55,
    patterns: [
      [1, 1, 1, 0, 1, 1, 1, 0],
      [1, 0, 1, 1, 0, 1, 1, 0],
      [1, 1, 0, 1, 0, 1, 1, 0],
      [1, 1, 1, 1, 1, 0, 1, 0],
    ],
  },
];

/**
 * Los mismos lanzamientos para los dos, de la semilla, en frases: dos compases con un patrón (a veces el
 * mismo dos veces: «1 2 3 – 1 2 3 –») y un compás de silencio. Cada vez más rápido y con patrones más difíciles.
 * Todas las rocas son iguales (grandes).
 */
export function rockSchedule(seed: string): Throw[] {
  const random = createRandom(`rock:${seed}`);
  const throws: Throw[] = [];
  let t: number = RHYTHM.firstAt;
  while (t < ROCK_LIMIT) {
    const beat = Math.max(RHYTHM.fastest, RHYTHM.beat - RHYTHM.speedup * t);
    const bar = beat * 4;
    const { patterns } = [...TIERS].reverse().find((tier) => t >= tier.from)!;
    const pick = () => patterns[Math.floor(random() * patterns.length)];
    const first = pick();
    const second = random() < 0.55 ? first : pick();
    [first, second].forEach((pattern, i) =>
      pattern.forEach((on, step) => {
        const at = t + i * bar + (step * beat) / 2;
        if (on && at + bar < ROCK_LIMIT - 0.5) throws.push({ at, flight: bar, kind: 'rock', step });
      }),
    );
    t += bar * 3;
  }
  return throws.sort((a, b) => a.at + a.flight - (b.at + b.flight));
}

export const impactOf = (t: Throw) => t.at + t.flight;

// blocked: roca contra oro. hit: roca sin oro.
export type Outcome = 'blocked' | 'hit';
export type Impact = { index: number; throw: Throw; outcome: Outcome };

export class Mage {
  mana = MANA_MAX;
  goldFrom = -1;
  // Infinity mientras se mantiene el botón.
  goldUntil = -1;
  // Cuándo se quedó sin maná.
  deadAt: number | null = null;
  // Ya no juega: cayó o se terminó el tiempo.
  done = false;
  // Impactos ya resueltos, en orden; sirve también para contarle al otro teléfono cómo le fue.
  readonly outcomes: Outcome[] = [];
  private last = 0;
  private readonly schedule: Throw[];

  constructor(schedule: Throw[]) {
    this.schedule = schedule;
  }

  isGold(t: number) {
    return t >= this.goldFrom && t < this.goldUntil;
  }

  // Aprieta: devuelve si se transformó. Transformarse con lo último que queda también cuenta: se apaga ahí.
  hold(t: number): boolean {
    if (t < 0 || this.done) return false;
    this.advance(t);
    if (this.done) return false;
    if (this.isGold(t)) return true;
    this.goldFrom = t;
    this.goldUntil = Infinity;
    this.spend(GOLD_START_COST, t);
    return true;
  }

  // Suelta: vuelve a la normalidad en ese instante.
  release(t: number) {
    if (!this.isGold(t)) return;
    this.advance(t);
    this.goldUntil = Math.max(this.goldFrom, Math.min(this.goldUntil, t));
  }

  // Avanza hasta `t`: gasta el oro y resuelve los impactos que ya llegaron.
  update(t: number): Impact[] {
    if (this.done) return [];
    const impacts: Impact[] = [];
    while (!this.done && this.outcomes.length < this.schedule.length) {
      const index = this.outcomes.length;
      const next = this.schedule[index];
      const at = impactOf(next);
      if (at > t) break;
      this.advance(at);
      if (this.done) break;
      const outcome: Outcome = this.isGold(at) ? 'blocked' : 'hit';
      this.outcomes.push(outcome);
      impacts.push({ index, throw: next, outcome });
      if (outcome === 'hit') this.spend(HIT_COST[next.kind], at);
    }
    this.advance(t);
    return impacts;
  }

  end(t: number) {
    this.release(t);
    this.done = true;
  }

  /**
   * Volvió a entrar a mitad de partida (recargó): retoma desde lo último que había mandado (`rockProgress`).
   * Las rocas que cayeron mientras no estaba se le perdonan: no pudo jugarlas.
   */
  resume(data: number[], t: number) {
    const [mana, , deadAt, count, bits] = data;
    this.mana = mana;
    if (deadAt >= 0) {
      this.deadAt = deadAt;
      this.done = true;
    }
    while (this.outcomes.length < this.schedule.length && (this.outcomes.length < count || impactOf(this.schedule[this.outcomes.length]) <= t)) {
      const index = this.outcomes.length;
      this.outcomes.push(index < count ? (remoteOutcome(index, count, bits) ?? 'blocked') : 'blocked');
    }
    this.last = Math.max(this.last, t);
  }

  // Del último momento conocido hasta `t`: mientras es de oro, gasta; si se acaba, cae ahí mismo.
  private advance(t: number) {
    if (t <= this.last || this.done) return;
    const from = Math.max(this.last, this.goldFrom);
    const to = Math.min(t, this.goldUntil);
    this.last = t;
    if (to > from) this.spend(GOLD_DRAIN * (to - from), from + this.mana / GOLD_DRAIN);
  }

  // `at`: el momento en que se quedaría sin maná si esto lo agota.
  private spend(amount: number, at: number) {
    this.mana -= amount;
    if (this.mana > 1e-9) return;
    this.mana = 0;
    this.deadAt = at;
    this.done = true;
    this.goldUntil = Math.min(this.goldUntil, at);
  }
}

// Quedar en pie siempre gana a caer; entre los que caen, gana quien aguantó más; en pie, quien guardó más maná.
export function rockFinish(mage: Mage): MinigameFinish {
  if (mage.deadAt !== null) return { score: mage.deadAt, label: `aguantó ${mage.deadAt.toFixed(1)} s`, completed: false };
  return { score: 1000 + mage.mana, label: `en pie · ${Math.round(mage.mana)} de maná`, completed: true };
}

// Los últimos 20 resultados como bits (1 = oro a tiempo), para mandarlos en el progreso.
export function outcomeBits(outcomes: readonly Outcome[]) {
  let bits = 0;
  for (let i = Math.max(0, outcomes.length - 20); i < outcomes.length; i++) bits = bits * 2 + (outcomes[i] === 'blocked' ? 1 : 0);
  return bits;
}

// El resultado del impacto `index` a partir de lo que mandó el otro teléfono (null si todavía no llegó).
export function remoteOutcome(index: number, resolved: number, bits: number): Outcome | null {
  if (index >= resolved || index < resolved - 20) return null;
  return Math.floor(bits / 2 ** (resolved - 1 - index)) % 2 === 1 ? 'blocked' : 'hit';
}

// Lo que cada teléfono manda del suyo diez veces por segundo (el bot manda lo mismo).
export function rockProgress(mage: Mage, t: number) {
  return [Math.round(mage.mana * 10) / 10, mage.isGold(t) ? 1 : 0, mage.deadAt ?? -1, mage.outcomes.length, outcomeBits(mage.outcomes)];
}
