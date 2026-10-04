import { ClimbGame } from './climb/ClimbGame';
import { CookGame } from './cook/CookGame';
import { CountGame } from './count/CountGame';
import { CutGame } from './cut/CutGame';
import { GrabGame } from './grab/GrabGame';
import { PondGame } from './pond/PondGame';
import { RockGame } from './rock/RockGame';
import { RunGame } from './run/RunGame';
import { SimonGame } from './simon/SimonGame';
import type { MinigameRegistry } from './types';

export const MINIGAME_COMPONENTS: MinigameRegistry = {
  simon: SimonGame,
  run: RunGame,
  cut: CutGame,
  count: CountGame,
  grab: GrabGame,
  pond: PondGame,
  climb: ClimbGame,
  rock: RockGame,
  cook: CookGame,
};
