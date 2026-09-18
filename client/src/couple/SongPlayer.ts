import type { DanceConfig } from '@shared/dance.ts';

const LOOKAHEAD = 0.15;
const DEFAULT_START_DELAY = 0.1;

// Metronome stand-in for the song. The clock API is what the real audio track will keep.
export class SongPlayer {
  private readonly config: DanceConfig;
  private context: AudioContext | null = null;
  private startContextTime = 0;
  private nextBeat = 0;
  private timer: number | null = null;
  private isPlaying = false;

  constructor(config: DanceConfig) {
    this.config = config;
  }

  get playing() {
    return this.isPlaying;
  }

  // Los navegadores móviles solo dejan crear o reanudar audio dentro de un gesto del usuario.
  // En red, la canción la arranca un mensaje del servidor, así que el audio se desbloquea antes, al primer toque.
  unlock() {
    if (!this.context) {
      this.context = new AudioContext();
      // Safari viejo solo termina de desbloquear el audio si algo suena dentro del gesto: un instante de silencio basta.
      const silence = this.context.createBufferSource();
      silence.buffer = this.context.createBuffer(1, 1, this.context.sampleRate);
      silence.connect(this.context.destination);
      silence.start();
    }
    // Safari pasa a 'interrupted' al cambiar de app o con una llamada; también se reanuda con un toque.
    if (this.context.state !== 'running') void this.context.resume();
  }

  // El mismo contexto de audio sirve para los sonidos de los eventos: ya está desbloqueado.
  get audioContext() {
    return this.context;
  }

  get audioState() {
    return this.context ? (this.context.state as 'suspended' | 'running' | 'closed' | 'interrupted') : 'locked';
  }

  /**
   * @param delaySeconds cuánto falta para el segundo 0 de la canción. Negativo si ya empezó
   *   (por ejemplo, al reconectarse a mitad del baile): la canción arranca desde donde va.
   */
  start(delaySeconds = DEFAULT_START_DELAY) {
    this.stop();
    this.unlock();
    const context = this.context!;
    this.startContextTime = context.currentTime + delaySeconds;
    const beat = 60 / this.config.bpm;
    this.nextBeat = Math.max(0, Math.ceil((-delaySeconds - this.config.firstDownbeat) / beat));
    this.isPlaying = true;
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  stop() {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.isPlaying = false;
  }

  // Song time audible at `performanceTime` (same clock as performance.now() and event.timeStamp).
  songTimeAt(performanceTime: number) {
    const context = this.context;
    if (!context || !this.isPlaying) return 0;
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
