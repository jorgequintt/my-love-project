export const RUN_THRESHOLD = 0.92;
export const RUN_FACTOR = 1.9;
/** Shared joystick response for walking freely and carrying a partner. */
export function movementScale(move: { x: number; z: number }, maxSpeed: number) {
  const length = Math.hypot(move.x, move.z);
  return (length > 1 ? 1 / length : 1) * maxSpeed * (length >= RUN_THRESHOLD ? RUN_FACTOR : 1);
}
