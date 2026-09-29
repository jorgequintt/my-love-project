import { DigGame } from './dig/DigGame';
import { RockGame } from './rock/RockGame';
import { RunGame } from './run/RunGame';
import { SimonGame } from './simon/SimonGame';
import type { MinigameRegistry } from './types';

export const MINIGAME_COMPONENTS: MinigameRegistry = {
  simon: SimonGame,
  run: RunGame,
  dig: DigGame,
  rock: RockGame,
};
