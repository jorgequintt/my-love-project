import { useEffect, useMemo } from 'react';
import { useFrame } from '@react-three/fiber';
import { insideRoom, type Room } from '@shared/world/cottage.ts';
import { dayClock } from './dayClock';

/**
 * Los sonidos del bosque (JU-42), hechos en el teléfono (sin archivos que bajar) y bajitos: pajaritos de mañana y de día,
 * una brisa suave de día, grillos de tarde y de noche, un búho de vez en cuando de noche, y la lluvia (más apagada bajo
 * techo). Nada suena hasta que el audio está desbloqueado (el primer toque).
 */
const VOLUME = 0.7;

class ForestSounds {
  private readonly context: AudioContext;
  private readonly master: GainNode;
  private readonly rainGain: GainNode;
  private readonly rainFilter: BiquadFilterNode;
  private readonly windGain: GainNode;
  private nextBird = 2;
  private nextCricket = 1;
  private nextOwl = 20;

  constructor(context: AudioContext) {
    this.context = context;
    this.master = context.createGain();
    this.master.gain.value = VOLUME;
    this.master.connect(context.destination);
    const noise = noiseSource(context);
    // La lluvia: ruido filtrado como un susurro de gotas; bajo techo, más grave (sobre el techo).
    this.rainFilter = context.createBiquadFilter();
    this.rainFilter.type = 'lowpass';
    this.rainFilter.frequency.value = 5000;
    const rainBand = context.createBiquadFilter();
    rainBand.type = 'bandpass';
    rainBand.frequency.value = 1400;
    rainBand.Q.value = 0.6;
    this.rainGain = context.createGain();
    this.rainGain.gain.value = 0;
    noise.connect(rainBand).connect(this.rainFilter).connect(this.rainGain).connect(this.master);
    // La brisa: ruido grave, que sube y baja despacio.
    const windFilter = context.createBiquadFilter();
    windFilter.type = 'lowpass';
    windFilter.frequency.value = 420;
    this.windGain = context.createGain();
    this.windGain.gain.value = 0;
    noise.connect(windFilter).connect(this.windGain).connect(this.master);
    noise.start();
  }

  update(weights: { noche: number; mañana: number; dia: number; tarde: number }, rain: number, indoor: boolean, dt: number) {
    const now = this.context.currentTime;
    const rainGoal = 0.17 * rain * (indoor ? 0.55 : 1);
    this.rainGain.gain.setTargetAtTime(rainGoal, now, 0.6);
    this.rainFilter.frequency.setTargetAtTime(indoor ? 700 : 5000, now, 0.4);
    const sway = 0.6 + 0.4 * Math.sin(now * 0.31) * Math.sin(now * 0.13);
    this.windGain.gain.setTargetAtTime(0.022 * (weights.dia + weights.mañana * 0.6) * (1 - rain * 0.6) * sway * (indoor ? 0.4 : 1), now, 0.8);
    const out = indoor ? 0.45 : 1;
    // Pajaritos: de mañana y de día, cada tanto (menos si llueve).
    this.nextBird -= dt;
    const birds = (weights.mañana + weights.dia * 0.6) * (1 - rain);
    if (this.nextBird <= 0) {
      this.nextBird = 3 + Math.random() * 6;
      if (Math.random() < birds) this.chirp(0.018 * out);
    }
    // Grillos: de tarde y de noche, trinos cortos.
    this.nextCricket -= dt;
    const crickets = (weights.tarde * 0.5 + weights.noche) * (1 - rain * 0.8);
    if (this.nextCricket <= 0) {
      this.nextCricket = 0.9 + Math.random() * 1.4;
      if (Math.random() < crickets) this.trill(0.0055 * out);
    }
    // El búho: de noche, de vez en cuando.
    this.nextOwl -= dt;
    if (this.nextOwl <= 0) {
      this.nextOwl = 30 + Math.random() * 40;
      if (weights.noche > 0.6 && rain < 0.3) this.owl(0.03 * out);
    }
  }

  private tone(at: number, from: number, to: number, length: number, level: number, type: OscillatorType = 'sine') {
    const c = this.context;
    const oscillator = c.createOscillator();
    const gain = c.createGain();
    oscillator.type = type;
    oscillator.frequency.setValueAtTime(from, at);
    oscillator.frequency.exponentialRampToValueAtTime(to, at + length * 0.8);
    gain.gain.setValueAtTime(0.0001, at);
    gain.gain.exponentialRampToValueAtTime(level, at + Math.min(0.02, length / 3));
    gain.gain.exponentialRampToValueAtTime(0.0001, at + length);
    oscillator.connect(gain).connect(this.master);
    oscillator.start(at);
    oscillator.stop(at + length + 0.05);
  }

  // Dos o tres notitas que suben (un pajarito).
  private chirp(level: number) {
    const start = this.context.currentTime + 0.05;
    const base = 2400 + Math.random() * 1400;
    const notes = 2 + Math.floor(Math.random() * 3);
    for (let i = 0; i < notes; i++) this.tone(start + i * 0.12, base * (1 + i * 0.04), base * 1.25, 0.08, level);
  }

  // Un trino de grillo: pulsitos agudos muy seguidos.
  private trill(level: number) {
    const start = this.context.currentTime + 0.05;
    const pitch = 4200 + Math.random() * 500;
    for (let i = 0; i < 6; i++) this.tone(start + i * 0.045, pitch, pitch * 1.01, 0.03, level, 'triangle');
  }

  // «Uu… uu»: dos notas graves y suaves.
  private owl(level: number) {
    const start = this.context.currentTime + 0.05;
    this.tone(start, 430, 400, 0.45, level);
    this.tone(start + 0.6, 420, 380, 0.65, level);
  }

  dispose() {
    this.master.disconnect();
  }
}

// Un segundo de ruido, en bucle (de ahí salen la lluvia y la brisa).
function noiseSource(context: AudioContext) {
  const buffer = context.createBuffer(1, context.sampleRate * 2, context.sampleRate);
  const data = buffer.getChannelData(0);
  for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
  const source = context.createBufferSource();
  source.buffer = buffer;
  source.loop = true;
  return source;
}

export function Ambience({ audio, rooms }: { audio: () => AudioContext | null; rooms: readonly Room[] }) {
  const holder = useMemo(() => ({ sounds: null as ForestSounds | null }), []);
  useEffect(
    () => () => {
      holder.sounds?.dispose();
      holder.sounds = null;
    },
    [holder],
  );
  useFrame(({ camera }, rawDt) => {
    const context = audio();
    if (!context || context.state !== 'running') return;
    holder.sounds ??= new ForestSounds(context);
    const { weights, rain } = dayClock();
    const indoor = rooms.some((room) => insideRoom(room, camera.position.x, camera.position.z, -0.5));
    holder.sounds.update(weights, rain, indoor, Math.min(rawDt, 0.1));
  });
  return null;
}
