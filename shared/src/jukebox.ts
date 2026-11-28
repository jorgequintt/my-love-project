import { FABLE_SECONDS } from './dance.ts';
export type JukeboxState = { playing: boolean; offset: number; updatedAt: number };
export type JukeboxCommand = 'play' | 'pause' | 'restart';
export const JUKEBOX_IDLE: JukeboxState = { playing: false, offset: 0, updatedAt: 0 };
export const JUKEBOX_REACH = 3.2;
export function nearJukebox(position: { x: number; z: number }, spot: { x: number; z: number }) {
  return Math.hypot(position.x - spot.x, position.z - spot.z) < JUKEBOX_REACH;
}
/** Finish once, preserving the final position until someone explicitly plays again. */
export function finishJukebox(state: JukeboxState, now: number): JukeboxState {
  return state.playing && jukeboxTime(state, now) >= FABLE_SECONDS
    ? { playing: false, offset: FABLE_SECONDS, updatedAt: now } : state;
}
export function jukeboxTime(state: JukeboxState, now: number) {
  return Math.min(FABLE_SECONDS, Math.max(0, state.offset + (state.playing ? Math.max(0, now - state.updatedAt) / 1000 : 0)));
}
export function changeJukebox(state: JukeboxState, command: JukeboxCommand, now: number): JukeboxState {
  const current = jukeboxTime(state, now);
  return { playing: command !== 'pause', offset: command === 'restart' || command === 'play' && current >= FABLE_SECONDS ? 0 : current, updatedAt: now };
}
