// Efectos de sonido sintetizados en el momento: nada que descargar (la conexión de Cuba lo agradece).
// Usan el mismo AudioContext de la canción, que ya se desbloqueó en la sala de espera.

type Voice = { type: OscillatorType; from: number; to: number; gain: number; attack: number; decay: number; delay?: number };

let noiseBuffer: AudioBuffer | null = null;

const midiHz = (midi: number) => 440 * 2 ** ((midi - 69) / 12);

function noise(ctx: AudioContext) {
  if (noiseBuffer && noiseBuffer.sampleRate === ctx.sampleRate) return noiseBuffer;
  noiseBuffer = ctx.createBuffer(1, ctx.sampleRate, ctx.sampleRate);
  const data = noiseBuffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  return noiseBuffer;
}

export class Sfx {
  private readonly getContext: () => AudioContext | null;
  private master: GainNode | null = null;

  constructor(getContext: () => AudioContext | null) {
    this.getContext = getContext;
  }

  private out() {
    const ctx = this.getContext();
    if (!ctx || ctx.state !== 'running') return null;
    if (!this.master || this.master.context !== ctx) {
      this.master = ctx.createGain();
      this.master.gain.value = 0.35;
      this.master.connect(ctx.destination);
    }
    return { ctx, master: this.master };
  }

  private tones(voices: Voice[]) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    for (const v of voices) {
      const start = ctx.currentTime + (v.delay ?? 0);
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = v.type;
      osc.frequency.setValueAtTime(v.from, start);
      osc.frequency.exponentialRampToValueAtTime(Math.max(20, v.to), start + v.attack + v.decay);
      gain.gain.setValueAtTime(0.0001, start);
      gain.gain.exponentialRampToValueAtTime(v.gain, start + v.attack);
      gain.gain.exponentialRampToValueAtTime(0.0001, start + v.attack + v.decay);
      osc.connect(gain).connect(master);
      osc.start(start);
      osc.stop(start + v.attack + v.decay + 0.02);
    }
  }

  private burst(duration: number, gain: number, from: number, to: number, type: BiquadFilterType = 'lowpass', delay = 0) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + delay;
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    const filter = ctx.createBiquadFilter();
    filter.type = type;
    filter.frequency.setValueAtTime(from, start);
    filter.frequency.exponentialRampToValueAtTime(to, start + duration);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, ctx.currentTime);
    envelope.gain.setValueAtTime(gain, start);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + duration);
    source.connect(filter).connect(envelope).connect(master);
    source.start(start, Math.random() * 0.5);
    source.stop(start + duration + 0.05);
  }

  // Batería y bajo para la música de fondo. `delay`: en cuántos segundos suena (se agenda un poco antes,
  // así cae justo en el pulso aunque el cuadro llegue tarde).
  kick(delay = 0, gain = 0.45) {
    this.tones([{ type: 'sine', from: 150, to: 42, gain, attack: 0.002, decay: 0.22, delay }]);
  }

  hat(delay = 0, gain = 0.05) {
    this.burst(0.045, gain, 9000, 6000, 'highpass', delay);
  }

  clap(delay = 0, gain = 0.16) {
    this.burst(0.13, gain, 1800, 900, 'bandpass', delay);
  }

  bass(freq: number, delay = 0, gain = 0.13, length = 0.3) {
    this.tones([
      { type: 'triangle', from: freq, to: freq, gain, attack: 0.008, decay: length, delay },
      { type: 'sine', from: freq / 2, to: freq / 2, gain: gain * 0.6, attack: 0.008, decay: length, delay },
    ]);
  }

  // Oro: una campanita que sube.
  ding() {
    this.tones([
      { type: 'sine', from: 1320, to: 1760, gain: 0.25, attack: 0.005, decay: 0.35 },
      { type: 'triangle', from: 2640, to: 2640, gain: 0.08, attack: 0.005, decay: 0.2 },
    ]);
  }

  // Roca contra oro: metálico, con armónicos desafinados.
  clang() {
    this.tones([
      { type: 'square', from: 820, to: 700, gain: 0.12, attack: 0.002, decay: 0.28 },
      { type: 'triangle', from: 1233, to: 1180, gain: 0.14, attack: 0.002, decay: 0.4 },
      { type: 'sine', from: 2011, to: 1990, gain: 0.1, attack: 0.002, decay: 0.5 },
    ]);
    this.burst(0.08, 0.3, 6000, 2000, 'highpass');
  }

  // Roca sin oro: un «bonk» grave.
  bonk() {
    this.tones([{ type: 'sine', from: 260, to: 70, gain: 0.5, attack: 0.004, decay: 0.22 }]);
    this.burst(0.12, 0.35, 1200, 200);
  }

  // Flor atrapada: dos notas alegres.
  pop() {
    this.tones([
      { type: 'sine', from: 880, to: 900, gain: 0.2, attack: 0.005, decay: 0.12 },
      { type: 'sine', from: 1320, to: 1340, gain: 0.2, attack: 0.005, decay: 0.18, delay: 0.08 },
    ]);
  }

  // Se escapa maná: un glissando de cristalitos que cae.
  drain() {
    [1760, 1480, 1175, 988].forEach((f, i) =>
      this.tones([{ type: 'triangle', from: f, to: f * 0.94, gain: 0.07, attack: 0.003, decay: 0.12, delay: 0.05 + i * 0.045 }]),
    );
  }

  // El volcán escupe: un retumbo.
  rumble() {
    this.burst(0.35, 0.25, 400, 80);
    this.tones([{ type: 'sine', from: 90, to: 50, gain: 0.25, attack: 0.02, decay: 0.3 }]);
  }

  // Sin maná: un zumbido corto de «no».
  fizzle() {
    this.tones([{ type: 'sawtooth', from: 180, to: 120, gain: 0.08, attack: 0.005, decay: 0.15 }]);
  }

  // Pala en la tierra y tierra que vuela.
  thunk() {
    this.burst(0.09, 0.25, 900, 150);
  }

  clink() {
    this.tones([{ type: 'triangle', from: 1500, to: 1400, gain: 0.1, attack: 0.002, decay: 0.12 }]);
    this.burst(0.05, 0.15, 5000, 2500, 'highpass');
  }

  toss() {
    this.burst(0.18, 0.12, 2500, 600, 'bandpass');
  }

  splash() {
    this.burst(0.9, 0.35, 3000, 300);
    this.tones([{ type: 'sine', from: 300, to: 900, gain: 0.12, attack: 0.05, decay: 0.6 }]);
  }

  // Una nota de marimba: cada paso de baile tiene la suya, así la secuencia suena como una melodía.
  note(freq: number, gain = 0.2) {
    this.tones([
      { type: 'sine', from: freq, to: freq, gain, attack: 0.004, decay: 0.32 },
      { type: 'triangle', from: freq * 2, to: freq * 2, gain: gain * 0.25, attack: 0.003, decay: 0.12 },
    ]);
  }

  // Tropiezo: un silbato de caricatura que se cae.
  stumble() {
    this.tones([{ type: 'triangle', from: 900, to: 220, gain: 0.14, attack: 0.01, decay: 0.38 }]);
  }

  // Martillazo de juguete: chillido de goma y golpe sordo.
  squeak() {
    this.tones([
      { type: 'square', from: 1400, to: 2300, gain: 0.05, attack: 0.005, decay: 0.08 },
      { type: 'square', from: 2300, to: 1500, gain: 0.05, attack: 0.005, decay: 0.1, delay: 0.07 },
      { type: 'sine', from: 180, to: 60, gain: 0.4, attack: 0.003, decay: 0.18 },
    ]);
  }

  // Ronda perfecta: arpegio brillante que sube.
  sparkle() {
    [1047, 1319, 1568, 2093].forEach((f, i) => this.tones([{ type: 'sine', from: f, to: f, gain: 0.12, attack: 0.004, decay: 0.25, delay: i * 0.06 }]));
  }

  // Sin vidas: «wah wah» de trombón triste.
  wahwah() {
    [392, 370, 349, 330].forEach((f, i) =>
      this.tones([{ type: 'sawtooth', from: f, to: i === 3 ? f * 0.9 : f, gain: 0.07, attack: 0.04, decay: i === 3 ? 0.7 : 0.3, delay: i * 0.32 }]),
    );
  }

  // Cuenta regresiva y fin.
  tick() {
    this.tones([{ type: 'sine', from: 660, to: 660, gain: 0.15, attack: 0.005, decay: 0.12 }]);
  }

  go() {
    this.tones([
      { type: 'sine', from: 990, to: 990, gain: 0.2, attack: 0.005, decay: 0.3 },
      { type: 'triangle', from: 1485, to: 1485, gain: 0.08, attack: 0.005, decay: 0.3 },
    ]);
  }

  /**
   * Fanfarria de victoria, original, en el espíritu de las de los RPG: arpegio de tresillos que sube, una
   * nota larga triunfal, otra subida en tresillos y un acorde final sostenido con timbales y platillo.
   * Re mayor, ~143 pulsos por minuto; dura unos 2,6 s.
   */
  fanfare() {
    const out = this.out();
    if (!out) return;
    const beat = 0.42;
    const third = beat / 3;
    const at = (b: number) => b * beat;
    // [pulso, nota MIDI, duración en pulsos]
    const melody: [number, number, number][] = [
      [0, 69, 1 / 3], [1 / 3, 74, 1 / 3], [2 / 3, 78, 1 / 3],
      [1, 81, 1],
      [2, 71, 1 / 3], [2 + 1 / 3, 74, 1 / 3], [2 + 2 / 3, 79, 1 / 3],
      [3, 81, 0.5], [3.5, 85, 0.5],
      [4, 86, 2.2],
    ];
    // Segunda voz en las notas largas y el acorde final.
    const harmony: [number, number, number][] = [
      [1, 78, 1], [3, 78, 0.5], [3.5, 81, 0.5], [4, 81, 2.2], [4, 78, 2.2], [4, 74, 2.2],
    ];
    const bass: [number, number, number][] = [
      [0, 50, 1], [1, 50, 1], [2, 43, 1], [3, 45, 1], [4, 38, 2.2],
    ];
    for (const [b, midi, length] of melody) this.brass(midiHz(midi), at(b), length * beat, 0.16);
    for (const [b, midi, length] of harmony) this.brass(midiHz(midi), at(b), length * beat, 0.08);
    for (const [b, midi, length] of bass) this.tones([{ type: 'triangle', from: midiHz(midi), to: midiHz(midi), gain: 0.16, attack: 0.01, decay: length * beat, delay: at(b) }]);
    // Timbales en cada pulso, un redoble antes del final y el golpe grande con platillo.
    for (let b = 0; b < 4; b++) this.kick(at(b), b === 0 ? 0.35 : 0.22);
    for (let i = 0; i < 6; i++) this.kick(at(3.5) + i * (third / 2), 0.12 + i * 0.03);
    this.kick(at(4), 0.5);
    this.burst(1.6, 0.18, 9000, 3000, 'highpass', at(4));
  }

  // Un metal de sintetizador: dos sierras apenas desafinadas, con un filtro que se abre al atacar y vibrato
  // en las notas largas.
  private brass(freq: number, delay: number, length: number, gain: number) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + delay;
    const end = start + length;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.Q.value = 2;
    filter.frequency.setValueAtTime(500, start);
    filter.frequency.exponentialRampToValueAtTime(3200, start + 0.04);
    filter.frequency.exponentialRampToValueAtTime(1500, start + 0.25);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.025);
    envelope.gain.setValueAtTime(gain * 0.8, Math.max(start + 0.03, end - 0.08));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end + 0.12);
    filter.connect(envelope).connect(master);
    for (const detune of [-6, 6]) {
      const osc = ctx.createOscillator();
      osc.type = 'sawtooth';
      osc.frequency.setValueAtTime(freq, start);
      osc.detune.setValueAtTime(detune, start);
      if (length > 0.5) {
        const lfo = ctx.createOscillator();
        const depth = ctx.createGain();
        lfo.frequency.value = 5.5;
        depth.gain.setValueAtTime(0, start);
        depth.gain.linearRampToValueAtTime(freq * 0.008, start + 0.35);
        lfo.connect(depth).connect(osc.frequency);
        lfo.start(start);
        lfo.stop(end + 0.15);
      }
      osc.connect(filter);
      osc.start(start);
      osc.stop(end + 0.15);
    }
  }
}
