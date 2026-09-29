import { DigGame } from './dig/DigGame';
import { RockGame } from './rock/RockGame';
import { SimonGame } from './simon/SimonGame';
import type { MinigameRegistry } from './types';

export const MINIGAME_COMPONENTS: MinigameRegistry = {
  simon: SimonGame,
  dig: DigGame,
  rock: RockGame,
};
