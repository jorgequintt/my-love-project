export type ViewportBounds = { top: number; height: number; bottom: number };

/** Keep overlays inside the layout viewport even while Safari pans during keyboard animation. */
export function viewportBounds(layoutHeight: number, viewport?: { offsetTop: number; height: number } | null): ViewportBounds {
  const top = Math.max(0, Math.min(viewport?.offsetTop ?? 0, layoutHeight));
  const end = Math.max(top, Math.min(layoutHeight, top + (viewport?.height ?? layoutHeight)));
  return { top, height: end - top, bottom: layoutHeight - end };
}
