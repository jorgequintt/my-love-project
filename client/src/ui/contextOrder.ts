/** Physical objects come first, nearest to the controlled character. Other actions are fallbacks. */
export function orderContextActions<T extends { id: string; priority: number; distance?: () => number }>(actions: readonly T[]): T[] {
  const measured = actions.map(action => {
    const value = action.distance?.();
    return { action, distance: value !== undefined && Number.isFinite(value) && value >= 0 ? value : Infinity };
  });
  measured.sort((a, b) => a.distance - b.distance || b.action.priority - a.action.priority || a.action.id.localeCompare(b.action.id));
  return measured.map(item => item.action);
}
