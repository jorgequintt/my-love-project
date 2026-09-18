import type { Atmosphere } from '@shared/world/types.ts';
import { PALETTE } from '../../ui/theme';
import type { ActionDefinition } from '../types';

// Carta, susurro o título. Las líneas aparecen una a una.
export const textAction: ActionDefinition<{ text: string; style: string; position: string; lineSeconds: number; holdSeconds: number }> = {
  type: 'text',
  label: 'Texto',
  description: 'Palabras que aparecen línea a línea.',
  fields: [
    { key: 'text', label: 'Texto (una línea por renglón)', kind: 'multiline', placeholder: 'Escribe aquí…' },
    {
      key: 'style',
      label: 'Estilo',
      kind: 'select',
      options: [
        ['letter', 'Carta: las líneas se acumulan'],
        ['whisper', 'Susurro: una línea a la vez'],
        ['title', 'Título: grande y breve'],
      ],
    },
    {
      key: 'position',
      label: 'Posición',
      kind: 'select',
      options: [
        ['center', 'Centro'],
        ['top', 'Arriba'],
        ['bottom', 'Abajo'],
      ],
    },
    { key: 'lineSeconds', label: 'Segundos por línea', kind: 'number', min: 0.5, max: 20, step: 0.5, unit: 's' },
    { key: 'holdSeconds', label: 'Se queda al final', kind: 'number', min: 0, max: 60, step: 0.5, unit: 's' },
  ],
  defaults: { text: '', style: 'letter', position: 'center', lineSeconds: 3.5, holdSeconds: 4 },
  duration: (p) => lines(p.text).length * p.lineSeconds + p.holdSeconds,
  run(context, p) {
    const all = lines(p.text);
    if (all.length === 0) return () => {};
    const layer = (count: number) => ({
      kind: 'text' as const,
      lines: p.style === 'whisper' ? [all[count - 1]] : all.slice(0, count),
      style: p.style,
      position: p.position,
    });
    const id = context.overlay.show(layer(1));
    for (let i = 2; i <= all.length; i++) context.after((i - 1) * p.lineSeconds, () => context.overlay.update(id, layer(i)));
    context.after(all.length * p.lineSeconds + p.holdSeconds, () => context.overlay.hide(id));
    return () => context.overlay.hide(id);
  },
};

const lines = (text: string) =>
  text
    .split('\n')
    .map((line) => line.trim())
    .filter(Boolean);

export const photoAction: ActionDefinition<{ image: string; caption: string; frame: string; seconds: number }> = {
  type: 'photo',
  label: 'Foto',
  description: 'Una foto que aparece en pantalla.',
  fields: [
    { key: 'image', label: 'Foto', kind: 'media', media: 'image' },
    { key: 'caption', label: 'Pie de foto', kind: 'text', placeholder: 'Opcional' },
    {
      key: 'frame',
      label: 'Marco',
      kind: 'select',
      options: [
        ['polaroid', 'Polaroid, un poco girada'],
        ['clean', 'Sin marco'],
      ],
    },
    { key: 'seconds', label: 'Duración', kind: 'number', min: 1, max: 120, step: 0.5, unit: 's' },
  ],
  defaults: { image: '', caption: '', frame: 'polaroid', seconds: 8 },
  duration: (p) => p.seconds,
  run(context, p) {
    const src = context.media.images[p.image];
    if (!src) return () => {};
    const id = context.overlay.show({ kind: 'photo', src, caption: p.caption, frame: p.frame });
    context.after(p.seconds, () => context.overlay.hide(id));
    return () => context.overlay.hide(id);
  },
};

export const soundAction: ActionDefinition<{ audio: string; volume: number; fadeIn: number; loop: boolean; seconds: number; fadeOut: number }> = {
  type: 'sound',
  label: 'Sonido',
  description: 'Música, una grabación de tu voz o un sonido del lugar.',
  fields: [
    { key: 'audio', label: 'Audio', kind: 'media', media: 'audio' },
    { key: 'volume', label: 'Volumen', kind: 'number', min: 0, max: 1, step: 0.05 },
    { key: 'fadeIn', label: 'Entra en', kind: 'number', min: 0, max: 20, step: 0.5, unit: 's' },
    { key: 'loop', label: 'Repetir', kind: 'toggle' },
    { key: 'seconds', label: 'Se detiene a los (0: completo)', kind: 'number', min: 0, max: 600, step: 1, unit: 's' },
    { key: 'fadeOut', label: 'Sale en', kind: 'number', min: 0, max: 20, step: 0.5, unit: 's' },
  ],
  defaults: { audio: '', volume: 0.9, fadeIn: 1, loop: false, seconds: 0, fadeOut: 2 },
  duration: (p) => (p.seconds > 0 ? p.seconds : p.loop ? Infinity : 30),
  run(context, p) {
    if (!p.audio) return () => {};
    const stop = context.sounds.play(p.audio, { volume: p.volume, fadeIn: p.fadeIn, loop: p.loop });
    if (p.seconds > 0) context.after(p.seconds, () => stop(p.fadeOut));
    return () => stop(0.3);
  },
};

export const skyAction: ActionDefinition<{
  skyTop: string;
  skyHorizon: string;
  skyGlow: string;
  sunColor: string;
  transition: number;
  hold: number;
}> = {
  type: 'sky',
  label: 'Cielo y luz',
  description: 'El cielo y la luz cambian de color con una transición suave.',
  fields: [
    { key: 'skyTop', label: 'Cielo arriba', kind: 'color' },
    { key: 'skyHorizon', label: 'Horizonte y niebla', kind: 'color' },
    { key: 'skyGlow', label: 'Resplandor', kind: 'color' },
    { key: 'sunColor', label: 'Luz', kind: 'color' },
    { key: 'transition', label: 'Transición', kind: 'number', min: 0, max: 60, step: 0.5, unit: 's' },
    { key: 'hold', label: 'Vuelve a los (0: se queda)', kind: 'number', min: 0, max: 600, step: 1, unit: 's' },
  ],
  defaults: { skyTop: '#2a1f45', skyHorizon: '#b98bb8', skyGlow: PALETTE.candle, sunColor: '#e9b8d8', transition: 6, hold: 0 },
  duration: (p) => (p.hold > 0 ? p.transition + p.hold + p.transition : Infinity),
  run(context, p) {
    const target: Partial<Atmosphere> = { skyTop: p.skyTop, skyHorizon: p.skyHorizon, skyGlow: p.skyGlow, sunColor: p.sunColor };
    context.atmosphere.transition(target, p.transition);
    if (p.hold > 0) context.after(p.transition + p.hold, () => context.atmosphere.restore(p.transition));
    return () => {};
  },
};
