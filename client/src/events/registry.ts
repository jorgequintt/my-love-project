import { newId, type EventAction } from '@shared/world/types.ts';
import { chimeAction, photoAction, skyAction, soundAction, textAction } from './actions/basic';
import { lightsAction } from './actions/lights';
import { firefliesAction, petalsAction } from './actions/particles';
import type { ActionDefinition } from './types';

/**
 * Todos los tipos de acción que puede tener un evento. Para inventar uno nuevo (los que diseñemos juntos en el chat):
 * crear su definición en `actions/` —campos para el editor, valores por defecto, duración y qué hace al correr—
 * y agregarla a esta lista. El editor y la experiencia la toman solos.
 */
export const ACTIONS: ActionDefinition[] = [textAction, photoAction, soundAction, chimeAction, skyAction, lightsAction, petalsAction, firefliesAction] as unknown as ActionDefinition[];

export const actionDefinition = (type: string) => ACTIONS.find((action) => action.type === type);

export function createAction(type: string, at = 0): EventAction {
  const definition = actionDefinition(type)!;
  return { id: newId('a'), type, at, params: structuredClone(definition.defaults) };
}

// Parámetros completos: los guardados, sobre los valores por defecto (por si el tipo ganó campos nuevos).
export function actionParams(action: EventAction) {
  const definition = actionDefinition(action.type);
  return { ...(definition?.defaults ?? {}), ...action.params };
}
