import type { DanceConfig } from '@shared/dance.ts';

const LOOKAHEAD = 0.15;
const DEFAULT_START_DELAY = 0.1;

/**
 * La canción del baile y su reloj. Con la pista descargada (`setTrack`), los bailes automáticos (el del claro)
 * la tocan de verdad; si no, suena un metrónomo con el mismo reloj.
 */
export class SongPlayer {
  private config: DanceConfig;
  private context: AudioContext | null = null;
  private trackBytes: ArrayBuffer | null = null;
  private track: AudioBuffer | null = null;
  private decoding: Promise<void> | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private startContextTime = 0;
  private nextBeat = 0;
  private timer: number | null = null;
  private isPlaying = false;
  private background: { source: AudioBufferSourceNode; gain: GainNode } | null = null;
  private backgroundGeneration = 0;
  private backgroundVolume = .45;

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
    this.keepPlaybackSession();
    this.decode();
  }

  /**
   * En el iPhone (iOS 16 y antes), el interruptor de silencio del costado apaga todo el audio de las páginas hecho con
   * Web Audio (la canción, las campanitas), aunque el volumen esté alto. Un audio normal de la página (como el de un
   * video) sí suena con el interruptor puesto, y mientras suena pasa el teléfono a modo «reproducción»: desde ahí
   * Web Audio tampoco se silencia. Así que, al primer toque, suena en bucle un audio en silencio.
   */
  private silentElement: HTMLAudioElement | null = null;
  private keepPlaybackSession() {
    if (typeof document === 'undefined') return;
    if (!this.silentElement) {
      const element = document.createElement('audio');
      element.src = silentWavUrl();
      element.loop = true;
      element.setAttribute('playsinline', '');
      element.setAttribute('x-webkit-airplay', 'deny');
      element.preload = 'auto';
      this.silentElement = element;
    }
    if (this.silentElement.paused) void this.silentElement.play().catch(() => {});
  }

  // La pista ya descargada (en la sala de espera). Se decodifica cuando hay un contexto de audio.
  setTrack(bytes: ArrayBuffer) {
    if (this.trackBytes) return;
    this.trackBytes = bytes;
    this.decode();
  }

  private decode() {
    if (!this.context || !this.trackBytes || this.track || this.decoding) return;
    const context = this.context;
    // Copia: decodificar consume el buffer, y se puede necesitar de nuevo si falla.
    this.decoding = new Promise<void>((resolve) => {
      context.decodeAudioData(
        this.trackBytes!.slice(0),
        (buffer) => {
          this.track = buffer;
          resolve();
        },
        () => {
          this.decoding = null;
          resolve();
        },
      );
    });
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
  start(delaySeconds = DEFAULT_START_DELAY, config = this.config) {
    this.stop();
    this.stopBackground();
    this.unlock();
    this.config = config;
    const context = this.context!;
    this.startContextTime = context.currentTime + delaySeconds;
    this.isPlaying = true;
    if (config.automatic) {
      // La pista puede terminar de decodificarse un instante después: arranca entonces, desde donde vaya.
      if (this.track) this.playTrack();
      else void this.decoding?.then(() => this.isPlaying && this.track && this.playTrack());
      return;
    }
    const beat = 60 / this.config.bpm;
    this.nextBeat = Math.max(0, Math.ceil((-delaySeconds - this.config.firstDownbeat) / beat));
    this.isPlaying = true;
    this.timer = window.setInterval(() => this.schedule(), 25);
    this.schedule();
  }

  private playTrack() {
    const context = this.context!;
    const source = context.createBufferSource();
    source.buffer = this.track;
    const gain = context.createGain();
    source.connect(gain).connect(context.destination);
    const offset = Math.max(0, context.currentTime - this.startContextTime);
    if (offset >= this.track!.duration) return;
    source.start(Math.max(context.currentTime, this.startContextTime), offset);
    this.source = source;
    this.gain = gain;
  }

  // `fadeOut`: segundos para bajar el volumen antes de cortar (al terminar el baile del claro).
  stop(fadeOut = 0) {
    if (this.timer !== null) window.clearInterval(this.timer);
    this.timer = null;
    this.isPlaying = false;
    const source = this.source;
    const gain = this.gain;
    this.source = this.gain = null;
    if (source && gain && this.context) {
      const now = this.context.currentTime;
      gain.gain.setValueAtTime(gain.gain.value, now);
      gain.gain.linearRampToValueAtTime(0.0001, now + Math.max(fadeOut, 0.05));
      source.stop(now + Math.max(fadeOut, 0.05) + 0.05);
    }
  }

  /** The rocola shares the decoded Fable buffer, without starting or changing the dance clock. */
  async startBackground(offset: number, delay: number, volume: number) {
    this.stopBackground(); this.backgroundVolume = volume;
    const generation = this.backgroundGeneration, requested = performance.now();
    this.unlock();
    try {
      if (!this.trackBytes) {
        const response = await fetch('/audio/fable.m4a');
        if (!response.ok) throw new Error('Fable no está disponible');
        this.setTrack(await response.arrayBuffer());
      }
      this.decode(); await this.decoding;
      const context = this.context!;
      if (context.state !== 'running') await context.resume();
      if (generation !== this.backgroundGeneration) return true;
      if (!this.track) return false;
      const elapsed = (performance.now() - requested) / 1000;
      const seek = offset + Math.max(0, elapsed - delay);
      if (seek >= this.track.duration) return true;
      const source = context.createBufferSource(), gain = context.createGain(); source.buffer = this.track; source.loop = false;
      gain.gain.value = 0; gain.gain.linearRampToValueAtTime(Math.max(0, Math.min(1, this.backgroundVolume)), context.currentTime + .25);
      source.connect(gain).connect(context.destination);
      source.start(context.currentTime + Math.max(0, delay - elapsed), seek);
      source.onended = () => { source.disconnect(); gain.disconnect(); if (this.background?.source === source) this.background = null; };
      this.background = { source, gain }; return true;
    } catch { return generation !== this.backgroundGeneration; }
  }

  setBackgroundVolume(volume: number) {
    this.backgroundVolume = volume;
    if (this.background && this.context) { this.background.gain.gain.cancelScheduledValues(this.context.currentTime); this.background.gain.gain.setTargetAtTime(Math.max(0, Math.min(1, volume)), this.context.currentTime, .08); }
  }

  stopBackground() {
    this.backgroundGeneration++;
    const previous = this.background; this.background = null;
    if (previous && this.context) { const now = this.context.currentTime; previous.gain.gain.cancelScheduledValues(now); previous.gain.gain.setTargetAtTime(0, now, .04); try { previous.source.stop(now + .2); } catch { /* Already finished. */ } }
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

// Medio segundo de silencio en WAV (8 kHz, 8 bits, mono), hecho una sola vez.
let silentUrl: string | null = null;
function silentWavUrl() {
  if (silentUrl) return silentUrl;
  const samples = 4000;
  const bytes = new Uint8Array(44 + samples);
  const view = new DataView(bytes.buffer);
  const text = (offset: number, value: string) => [...value].forEach((char, i) => view.setUint8(offset + i, char.charCodeAt(0)));
  text(0, 'RIFF');
  view.setUint32(4, 36 + samples, true);
  text(8, 'WAVE');
  text(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, 8000, true);
  view.setUint32(28, 8000, true);
  view.setUint16(32, 1, true);
  view.setUint16(34, 8, true);
  text(36, 'data');
  view.setUint32(40, samples, true);
  bytes.fill(128, 44);
  silentUrl = URL.createObjectURL(new Blob([bytes], { type: 'audio/wav' }));
  return silentUrl;
}
