/** One kiss envelope for the dance ending and the standalone action (seconds). */
export const DANCE_KISS = { lead: 0.3, approach: 1.8, hold: 4.5, release: 1.5 };
export const DANCE_KISS_SECONDS = DANCE_KISS.hold + DANCE_KISS.release;
const ease = (n: number) => { const t = Math.max(0, Math.min(1, n)); return t * t * (3 - 2 * t); };
export function danceKissNear(seconds: number) {
  return ease((seconds + DANCE_KISS.lead) / DANCE_KISS.approach) * (1 - ease((seconds - DANCE_KISS.hold) / DANCE_KISS.release));
}
