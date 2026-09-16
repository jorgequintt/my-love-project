import type { DanceConfig } from './dance';

const LOOKAHEAD = 0.15;
const START_DELAY = 0.1;

// Metronome stand-in for the song. The clock API is what the real audio track will keep.
export class SongPlayer {
  private context: AudioContext | null = null;
  private startContextTime = 0;
  private nextBeat = 0;
  private timer: number | null = null;

  constructor(private readonly config: DanceConfig) {}

  get playing() {
    return this.context !== null;
  }

  // Must be called from a user gesture: mobile browsers only allow audio to start that way.
  start() {
    this.stop();
    const context = new AudioContext();
    void context.resume();
    this.context = context;
    this.startContextTime = context.currentTime + START_DELAY;
    this.nextBeat = 0;
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    void this.context?.close();
    this.context = null;
  }

  // Song time audible at `performanceTime` (same clock as performance.now() and event.timeStamp).
  songTimeAt(performanceTime: number) {
    const context = this.context;
    if (!context) return 0;
    const stamp = context.getOutputTimestamp?.();
    let contextTime: number;
    let stampTime: number;
    if (stamp?.performanceTime && stamp.contextTime !== undefined) {
      contextTime = stamp.contextTime;
      stampTime = stamp.performanceTime;
    } else {
      contextTime = context.currentTime - (context.outputLatency || context.baseLatency || 0);
      stampTime = performance.now();
    }
    return contextTime + (performanceTime - stampTime) / 1000 - this.startContextTime;
  }

  private schedule() {
    const context = this.context;
    if (!context) return;
    const beat = 60 / this.config.bpm;
    const horizon = context.currentTime + LOOKAHEAD;
    for (;;) {
      const songTime = this.config.firstDownbeat + this.nextBeat * beat;
      if (songTime >= this.config.durationSeconds) {
        if (this.timer !== null) window.clearInterval(this.timer);
        this.timer = null;
        return;
      }
      const when = this.startContextTime + songTime;
      if (when > horizon) return;
      this.click(context, when, this.nextBeat % this.config.beatsPerBar === 0);
      this.nextBeat++;
    }
  }

  private click(context: AudioContext, when: number, downbeat: boolean) {
    const oscillator = context.createOscillator();
    const gain = context.createGain();
    oscillator.type = 'sine';
    oscillator.frequency.value = downbeat ? 880 : 587;
    gain.gain.setValueAtTime(0.0001, when);
    gain.gain.exponentialRampToValueAtTime(downbeat ? 0.35 : 0.15, when + 0.005);
    gain.gain.exponentialRampToValueAtTime(0.0001, when + 0.12);
    oscillator.connect(gain).connect(context.destination);
    oscillator.start(when);
    oscillator.stop(when + 0.13);
  }
}
