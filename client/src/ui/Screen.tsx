import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { screen } from './theme';

/**
 * Pantalla completa que sigue al área visible. Con el teclado abierto, iOS no achica la página: la desplaza
 * y tapa la parte de abajo. Ajustarse al visualViewport mantiene a la vista el campo donde se escribe.
 */
export function Screen({ style, children }: { style?: CSSProperties; children: ReactNode }) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const viewport = window.visualViewport;
    const node = ref.current;
    if (!viewport || !node) return;
    const fit = () => {
      node.style.height = `${viewport.height}px`;
      node.style.transform = `translateY(${viewport.offsetTop}px)`;
    };
    fit();
    viewport.addEventListener('resize', fit);
    viewport.addEventListener('scroll', fit);
    return () => {
      viewport.removeEventListener('resize', fit);
      viewport.removeEventListener('scroll', fit);
    };
  }, []);

  return (
    <div ref={ref} style={{ ...screen, bottom: 'auto', height: '100%', ...style }}>
      {children}
    </div>
  );
}
