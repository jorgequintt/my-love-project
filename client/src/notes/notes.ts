import type { Seat } from '@shared/protocol.ts';
import type { KeepStore } from '../keep/store';

/**
 * Notitas y cartas en lo que queda (SC-26 a SC-28, SC-60, SC-61).
 * - 'notita': { texto, voz?, x, z, recogida?, recogidaAt? } — quien la escribió es quien la creó.
 * - 'carta' (el buzón): { titulo, texto, voz?, abierta? } — es para el otro.
 */
export type Note = { key: string; by: Seat; at: number; text: string; voice: string | null; x: number; z: number; collected: boolean; collectedAt: number | null };
export type Letter = { key: string; by: Seat; at: number; title: string; text: string; voice: string | null; opened: boolean };

// Los títulos de las cartas «para cuando…» (SC-60 *borrador*); también se puede escribir uno propio.
export const LETTER_TITLES = ['Para cuando me extrañes', 'Para cuando no puedas dormir', 'Para cuando estés aburrida', 'Para cuando estés triste', 'Para cuando estés feliz'];

export function allNotes(keep: KeepStore): Note[] {
  return Object.entries(keep.all('notita')).map(([key, thing]) => ({
    key,
    by: thing.createdBy,
    at: thing.createdAt,
    text: String(thing.fields.texto ?? ''),
    voice: typeof thing.fields.voz === 'string' ? thing.fields.voz : null,
    x: Number(thing.fields.x) || 0,
    z: Number(thing.fields.z) || 0,
    collected: thing.fields.recogida === true,
    collectedAt: typeof thing.fields.recogidaAt === 'number' ? thing.fields.recogidaAt : null,
  }));
}

/** Las que siguen en el mundo (sin recoger). */
// Las notitas en el mundo (y el cofre donde se guardan): apagadas (Jorge, 27 nov: «Quitemos las notitas»). El buzón con
// sus cartas sigue. Lo ya guardado no se borra.
export const NOTES = false;

export const worldNotes = (keep: KeepStore) => (NOTES ? allNotes(keep).filter((note) => !note.collected) : []);

/** Las del cofre: las recogidas, de la más nueva a la más vieja. */
export const collectedNotes = (keep: KeepStore) =>
  allNotes(keep)
    .filter((note) => note.collected)
    .sort((a, b) => (b.collectedAt ?? b.at) - (a.collectedAt ?? a.at));

function allLetters(keep: KeepStore): Letter[] {
  return Object.entries(keep.all('carta'))
    .map(([key, thing]) => ({
      key,
      by: thing.createdBy,
      at: thing.createdAt,
      title: String(thing.fields.titulo ?? 'Una carta'),
      text: String(thing.fields.texto ?? ''),
      voice: typeof thing.fields.voz === 'string' ? thing.fields.voz : null,
      opened: thing.fields.abierta === true,
    }))
    .sort((a, b) => b.at - a.at);
}

/** Las cartas que le escribieron a quien juega en este teléfono. */
export const lettersFor = (keep: KeepStore, seat: Seat) => allLetters(keep).filter((letter) => letter.by !== seat);
/** Las que escribió. */
export const lettersBy = (keep: KeepStore, seat: Seat) => allLetters(keep).filter((letter) => letter.by === seat);
