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
  // El volcán lanza una roca: un golpe de tambor seco y claro (corto, para que se distingan las corcheas),
  // con un «tok» arriba y el silbido de la roca. `accent`: el primer tiempo del compás, más agudo.
  launch(accent = false) {
    const pitch = accent ? 1.35 : 1;
    this.tones([
      { type: 'sine', from: 150 * pitch, to: 60 * pitch, gain: 0.75, attack: 0.003, decay: 0.2 },
      { type: 'triangle', from: 620 * pitch, to: 420 * pitch, gain: 0.22, attack: 0.002, decay: 0.06 },
    ]);
    this.burst(0.05, 0.35, 2600, 900, 'bandpass');
    this.burst(0.16, 0.12, 1800, 4200, 'bandpass', 0.04);
  }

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

  // Una notita punteada (pizzicato), para la musiquita de espera.
  pluck(freq: number, delay = 0, gain = 0.07) {
    this.tones([
      { type: 'triangle', from: freq, to: freq, gain, attack: 0.004, decay: 0.16, delay },
      { type: 'sine', from: freq * 2, to: freq * 2, gain: gain * 0.3, attack: 0.003, decay: 0.08, delay },
    ]);
  }

  // Una abeja: zumbido que sube y baja.
  buzz(length = 0.5) {
    this.tones([
      { type: 'sawtooth', from: 190, to: 240, gain: 0.05, attack: 0.03, decay: length / 2 },
      { type: 'sawtooth', from: 240, to: 180, gain: 0.05, attack: 0.03, decay: length / 2, delay: length / 2 },
    ]);
  }

  // La canasta se sacude: tres golpecitos de mimbre.
  rattle() {
    for (let i = 0; i < 3; i++) this.burst(0.05, 0.18, 1800, 700, 'bandpass', i * 0.09);
  }

  // El contador de mano: un «clic» metálico corto.
  click() {
    this.burst(0.025, 0.22, 7000, 3000, 'highpass');
    this.tones([{ type: 'square', from: 2400, to: 1800, gain: 0.04, attack: 0.001, decay: 0.03 }]);
  }

  // Un agarre en la roca: un golpecito seco con una nota que sube con la altura (`k` de 0 a 1).
  grip(k: number, smooth = false) {
    const f = 330 * 2 ** (k * 1.5);
    this.tones([{ type: 'triangle', from: f, to: f * 1.02, gain: smooth ? 0.05 : 0.08, attack: 0.003, decay: 0.09 }]);
    this.burst(0.03, smooth ? 0.08 : 0.14, smooth ? 4000 : 1600, smooth ? 2000 : 500, 'bandpass');
  }

  // La mano equivocada: se resbala contra la roca.
  scrape() {
    this.burst(0.14, 0.12, 2200, 900, 'bandpass');
    this.tones([{ type: 'sine', from: 240, to: 160, gain: 0.08, attack: 0.005, decay: 0.12 }]);
  }

  // Un salto: resorte que sube.
  boing() {
    this.tones([{ type: 'sine', from: 260, to: 620, gain: 0.12, attack: 0.005, decay: 0.16 }]);
  }

  // La rana: un «croac» ronco de dos golpes.
  croak() {
    [0, 0.13].forEach((delay) =>
      this.tones([
        { type: 'sawtooth', from: 140, to: 95, gain: 0.1, attack: 0.01, decay: 0.12, delay },
        { type: 'square', from: 280, to: 190, gain: 0.03, attack: 0.01, decay: 0.1, delay },
      ]),
    );
  }

  // Los nenúfares se hunden: un «glub» de burbujas que baja.
  glub() {
    [520, 390, 300].forEach((f, i) => this.tones([{ type: 'sine', from: f, to: f * 0.55, gain: 0.1, attack: 0.005, decay: 0.12, delay: i * 0.08 }]));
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
    // Volumen general de la fanfarria (que festeje sin tapar todo).
    const v = 0.55;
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
    for (const [b, midi, length] of melody) this.brass(midiHz(midi), at(b), length * beat, 0.16 * v);
    for (const [b, midi, length] of harmony) this.brass(midiHz(midi), at(b), length * beat, 0.08 * v);
    for (const [b, midi, length] of bass) this.tones([{ type: 'triangle', from: midiHz(midi), to: midiHz(midi), gain: 0.16 * v, attack: 0.01, decay: length * beat, delay: at(b) }]);
    // Timbales en cada pulso, un redoble antes del final y el golpe grande con platillo.
    for (let b = 0; b < 4; b++) this.kick(at(b), (b === 0 ? 0.35 : 0.22) * v);
    for (let i = 0; i < 6; i++) this.kick(at(3.5) + i * (third / 2), (0.12 + i * 0.03) * v);
    this.kick(at(4), 0.5 * v);
    this.burst(1.6, 0.18 * v, 9000, 3000, 'highpass', at(4));
  }

  // Taiko: un golpe grave de tambor japonés (cuero y cuerpo). `pitch` > 1: el tambor chico (shime), seco y agudo.
  taiko(delay = 0, gain = 0.5, pitch = 1) {
    this.tones([
      { type: 'sine', from: 110 * pitch, to: 48 * pitch, gain, attack: 0.004, decay: 0.55 / pitch, delay },
      { type: 'triangle', from: 220 * pitch, to: 90 * pitch, gain: gain * 0.25, attack: 0.003, decay: 0.12, delay },
    ]);
    this.burst(0.12 / pitch, gain * 0.5, 900 * pitch, 120 * pitch, 'lowpass', delay);
  }

  // Shakuhachi: flauta de bambú; entra deslizando desde abajo, con aire y un vibrato que llega de a poco.
  flute(freq: number, delay: number, length: number, gain = 0.07) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + Math.max(0, delay);
    const end = start + length;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(freq * 0.94, start);
    osc.frequency.exponentialRampToValueAtTime(freq, start + 0.14);
    const vibrato = ctx.createOscillator();
    const depth = ctx.createGain();
    vibrato.frequency.value = 5.2;
    depth.gain.setValueAtTime(0, start);
    depth.gain.linearRampToValueAtTime(freq * 0.012, start + Math.min(length, 0.6));
    vibrato.connect(depth).connect(osc.frequency);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.12);
    envelope.gain.setValueAtTime(gain * 0.85, Math.max(start + 0.13, end - 0.25));
    envelope.gain.exponentialRampToValueAtTime(0.0001, end);
    osc.connect(envelope).connect(master);
    // El aire del soplido, filtrado alrededor de la nota.
    const breath = ctx.createBufferSource();
    breath.buffer = noise(ctx);
    breath.loop = true;
    const band = ctx.createBiquadFilter();
    band.type = 'bandpass';
    band.frequency.value = freq * 2;
    band.Q.value = 3;
    const air = ctx.createGain();
    air.gain.setValueAtTime(0.0001, start);
    air.gain.exponentialRampToValueAtTime(gain * 0.35, start + 0.05);
    air.gain.exponentialRampToValueAtTime(gain * 0.08, start + 0.3);
    air.gain.exponentialRampToValueAtTime(0.0001, end);
    breath.connect(band).connect(air).connect(master);
    for (const node of [osc, vibrato, breath]) {
      node.start(start);
      node.stop(end + 0.05);
    }
  }

  // Koto: cuerda pulsada, brillante al principio y que se apaga sola, con un leve «bend» hacia arriba.
  koto(freq: number, delay = 0, gain = 0.16, length = 1.2) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + delay;
    const filter = ctx.createBiquadFilter();
    filter.type = 'lowpass';
    filter.frequency.setValueAtTime(freq * 8, start);
    filter.frequency.exponentialRampToValueAtTime(freq * 1.5, start + length * 0.6);
    const envelope = ctx.createGain();
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.exponentialRampToValueAtTime(gain, start + 0.005);
    envelope.gain.exponentialRampToValueAtTime(0.0001, start + length);
    filter.connect(envelope).connect(master);
    for (const [type, mult, level] of [['sawtooth', 1, 1], ['triangle', 2, 0.4]] as const) {
      const osc = ctx.createOscillator();
      const g = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(freq * mult * 0.985, start);
      osc.frequency.exponentialRampToValueAtTime(freq * mult, start + 0.08);
      g.gain.value = level;
      osc.connect(g).connect(filter);
      osc.start(start);
      osc.stop(start + length + 0.05);
    }
  }

  // Una sala: reverberación generada (ruido que se apaga), para que los tambores suenen en un patio de piedra.
  private hallNode: ConvolverNode | null = null;
  private hall(ctx: AudioContext, master: GainNode) {
    if (this.hallNode && this.hallNode.context === ctx) return this.hallNode;
    const length = Math.round(ctx.sampleRate * 2.6);
    const impulse = ctx.createBuffer(2, length, ctx.sampleRate);
    for (let channel = 0; channel < 2; channel++) {
      const data = impulse.getChannelData(channel);
      for (let i = 0; i < length; i++) data[i] = (Math.random() * 2 - 1) * (1 - i / length) ** 3.2;
    }
    const convolver = ctx.createConvolver();
    convolver.buffer = impulse;
    const wet = ctx.createGain();
    wet.gain.value = 0.55;
    convolver.connect(wet).connect(master);
    this.hallNode = convolver;
    return convolver;
  }

  /**
   * Tambores japoneses con sala. `odaiko`: el tambor enorme, hondo y largo; `taiko`: el del medio; `shime`:
   * el chico, seco y agudo; `hyoshigi`: las dos tablitas de madera del kabuki («chon»), que piden silencio.
   * `pitch` afina el tambor (1 = normal).
   */
  drum(kind: 'odaiko' | 'taiko' | 'shime' | 'hyoshigi', delay = 0, gain = 0.5, pitch = 1) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + Math.max(0, delay);
    const bus = ctx.createGain();
    bus.gain.value = gain;
    bus.connect(master);
    bus.connect(this.hall(ctx, master));
    const voice = (type: OscillatorType, from: number, to: number, level: number, decay: number) => {
      const osc = ctx.createOscillator();
      const env = ctx.createGain();
      osc.type = type;
      osc.frequency.setValueAtTime(from * pitch, start);
      osc.frequency.exponentialRampToValueAtTime(to * pitch, start + decay);
      env.gain.setValueAtTime(0.0001, start);
      env.gain.exponentialRampToValueAtTime(level, start + 0.004);
      env.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      osc.connect(env).connect(bus);
      osc.start(start);
      osc.stop(start + decay + 0.05);
    };
    const hit = (from: number, to: number, level: number, decay: number, type: BiquadFilterType = 'lowpass') => {
      const source = ctx.createBufferSource();
      source.buffer = noise(ctx);
      const filter = ctx.createBiquadFilter();
      filter.type = type;
      filter.frequency.setValueAtTime(from * pitch, start);
      filter.frequency.exponentialRampToValueAtTime(to * pitch, start + decay);
      const env = ctx.createGain();
      env.gain.setValueAtTime(level, start);
      env.gain.exponentialRampToValueAtTime(0.0001, start + decay);
      source.connect(filter).connect(env).connect(bus);
      source.start(start, Math.random() * 0.5);
      source.stop(start + decay + 0.05);
    };
    if (kind === 'odaiko') {
      voice('sine', 62, 36, 1, 1.6);
      voice('sine', 124, 60, 0.35, 0.5);
      hit(500, 60, 0.9, 0.35);
    } else if (kind === 'taiko') {
      voice('sine', 105, 58, 0.9, 0.7);
      voice('triangle', 210, 110, 0.2, 0.18);
      hit(1100, 120, 0.8, 0.18);
    } else if (kind === 'shime') {
      voice('sine', 330, 260, 0.5, 0.16);
      hit(3500, 1500, 0.6, 0.06, 'bandpass');
    } else {
      voice('square', 1850, 1750, 0.25, 0.07);
      voice('sine', 2600, 2500, 0.35, 0.12);
      hit(4500, 2500, 1, 0.05, 'bandpass');
    }
  }

  // El público murmurando: ruido de voces (grave y ondulante) que se apaga en `fade` segundos al final.
  murmur(delay: number, length: number, gain = 0.06, fade = 0.6) {
    const out = this.out();
    if (!out || length <= 0) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + Math.max(0, delay);
    const end = start + length;
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.frequency.value = 520;
    filter.Q.value = 1.4;
    // Las voces suben y bajan: un temblor lento en el volumen.
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.linearRampToValueAtTime(gain, start + 0.5);
    const wobble = ctx.createOscillator();
    const depth = ctx.createGain();
    wobble.frequency.value = 3.1;
    depth.gain.value = gain * 0.35;
    wobble.connect(depth).connect(env.gain);
    env.gain.setValueAtTime(gain, end - fade);
    env.gain.linearRampToValueAtTime(0.0001, end);
    source.connect(filter).connect(env).connect(master);
    for (const node of [source, wobble]) {
      node.start(start);
      node.stop(end + 0.05);
    }
  }

  // Viento: ruido que sopla, sube y baja despacio. Entra y se va en `fadeIn` y `fadeOut` segundos.
  wind(delay: number, length: number, gain = 0.1, fadeIn = 2, fadeOut = 1.5) {
    const out = this.out();
    if (!out || length <= 0) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + Math.max(0, delay);
    const end = start + length;
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    source.loop = true;
    const filter = ctx.createBiquadFilter();
    filter.type = 'bandpass';
    filter.Q.value = 0.9;
    filter.frequency.setValueAtTime(420, start);
    filter.frequency.linearRampToValueAtTime(900, start + length * 0.45);
    filter.frequency.linearRampToValueAtTime(520, end);
    const envelope = ctx.createGain();
    const rise = Math.min(fadeIn, length * 0.45);
    const fall = Math.min(fadeOut, length * 0.45);
    envelope.gain.setValueAtTime(0.0001, start);
    envelope.gain.linearRampToValueAtTime(gain, start + rise);
    envelope.gain.setValueAtTime(gain, end - fall);
    envelope.gain.linearRampToValueAtTime(0.0001, end);
    source.connect(filter).connect(envelope).connect(master);
    source.start(start);
    source.stop(end + 0.05);
  }

  // El corte: un silbido de la hoja, el metal que canta y el golpe hueco del bambú. Si fue perfecto, la
  // hoja resuena más larga y brillante.
  slash(perfect = false) {
    // El peso: un golpe grave y seco, como una hoja pesada que atraviesa algo macizo.
    this.tones([{ type: 'sine', from: 95, to: 38, gain: 0.75, attack: 0.002, decay: 0.32 }]);
    this.burst(0.24, 0.5, 700, 70, 'lowpass', 0.005);
    if (perfect) {
      // Perfecto: un estruendo más hondo, un segundo golpe y un chasquido que corta el aire.
      this.tones([
        { type: 'sine', from: 70, to: 28, gain: 0.95, attack: 0.002, decay: 0.8 },
        { type: 'square', from: 140, to: 45, gain: 0.12, attack: 0.002, decay: 0.25 },
        { type: 'sine', from: 60, to: 30, gain: 0.6, attack: 0.002, decay: 0.5, delay: 0.07 },
      ]);
      this.burst(0.05, 0.5, 9000, 4000, 'highpass');
      this.burst(0.5, 0.3, 500, 50, 'lowpass', 0.06);
    }
    this.burst(0.16, 0.28, 1200, 7000, 'bandpass');
    this.tones([
      { type: 'sine', from: 520, to: 260, gain: 0.3, attack: 0.002, decay: 0.12, delay: 0.03 },
      { type: 'triangle', from: 2637, to: 2600, gain: perfect ? 0.12 : 0.06, attack: 0.002, decay: perfect ? 1.2 : 0.35, delay: 0.02 },
      { type: 'sine', from: 3951, to: 3900, gain: perfect ? 0.07 : 0.03, attack: 0.002, decay: perfect ? 1.4 : 0.3, delay: 0.02 },
    ]);
    this.burst(0.06, 0.2, 3000, 800, 'bandpass', 0.03);
    if (perfect) [0.18, 0.36].forEach((d, i) => this.tones([{ type: 'sine', from: 2637, to: 2637, gain: 0.05 / (i + 1), attack: 0.002, decay: 0.6, delay: d }]));
  }

  // El público contiene el aliento: un «¡oooh!» de muchas voces (dos formantes de «o» que suben un poco).
  ooh(delay = 0, gain = 0.1) {
    const out = this.out();
    if (!out) return;
    const { ctx, master } = out;
    const start = ctx.currentTime + delay;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0.0001, start);
    env.gain.exponentialRampToValueAtTime(gain, start + 0.18);
    env.gain.setValueAtTime(gain, start + 0.55);
    env.gain.exponentialRampToValueAtTime(0.0001, start + 1.3);
    env.connect(master);
    const source = ctx.createBufferSource();
    source.buffer = noise(ctx);
    source.loop = true;
    for (const [from, to, q] of [
      [360, 440, 6],
      [780, 900, 5],
    ]) {
      const band = ctx.createBiquadFilter();
      band.type = 'bandpass';
      band.Q.value = q;
      band.frequency.setValueAtTime(from, start);
      band.frequency.linearRampToValueAtTime(to, start + 0.6);
      source.connect(band).connect(env);
    }
    source.start(start);
    source.stop(start + 1.35);
  }

  // Aplausos del público: muchos golpecitos de ruido; `strength` de 0 (tibios) a 1 (ovación).
  applause(strength = 0.5, length = 1.6) {
    const claps = Math.round(20 + 70 * strength);
    for (let i = 0; i < claps; i++) {
      const delay = Math.random() * length * (0.4 + 0.6 * Math.random());
      this.burst(0.03 + Math.random() * 0.03, (0.04 + 0.06 * strength) * (0.5 + Math.random() * 0.5), 2500 + Math.random() * 2500, 900, 'bandpass', delay);
    }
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
