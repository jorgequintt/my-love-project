import type { CSSProperties, ReactNode } from 'react';
import { screen } from './theme';
import { useVisualViewport } from './useVisualViewport';

/** Full-screen sheets follow the visible area, including Safari's keyboard and viewport pan. */
export function Screen({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  const view = useVisualViewport(true);
  return (
    <div style={{ ...screen, bottom: 'auto', top: view.top, height: view.height, paddingBottom: view.bottom > 80 ? 0 : screen.paddingBottom, ...style }}>
      {children}
    </div>
  );
}
