import { gladeLights } from '../../world/gladeLights';
import type { ActionDefinition } from '../types';

// Encender las luces del claro: hasta este momento están apagadas (ver gladeLights.ts).
export const lightsAction: ActionDefinition<{ duration: number; onBeat: boolean }> = {
  type: 'lights',
  label: 'Encender las luces',
  description: 'Las luces del claro están apagadas y se encienden de a una, de adentro hacia afuera y al compás, como llamas que prenden; la glorieta al final. Para el lugar del baile.',
  fields: [
    { key: 'duration', label: 'De la primera a la última', kind: 'number', min: 3, max: 60, step: 0.5, unit: 's' },
    { key: 'onBeat', label: 'Al compás de la canción', kind: 'toggle' },
  ],
  defaults: { duration: 14, onBeat: true },
  duration: (p) => p.duration + 1,
  run(context, p) {
    gladeLights.start = context.startedAt;
    gladeLights.at = context.at;
    gladeLights.duration = p.duration;
    gladeLights.onBeat = p.onBeat;
    return () => {
      if (gladeLights.resetOnStop) gladeLights.start = null;
    };
  },
};
