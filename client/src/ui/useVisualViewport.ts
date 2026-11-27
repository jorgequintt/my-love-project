import { useEffect, useState } from 'react';

/**
 * Lo que se ve de la página con el teclado abierto (JU-21): en iOS 15 el teclado no achica la página, solo tapa la parte
 * de abajo; `visualViewport` dice cuánto queda a la vista (y si la página se corrió hacia arriba).
 */
export function useVisualViewport(active: boolean) {
  const read = () => {
    const vv = window.visualViewport;
    return vv ? { top: vv.offsetTop, height: vv.height } : { top: 0, height: window.innerHeight };
  };
  const [view, setView] = useState(read);
  useEffect(() => {
    if (!active) return;
    const vv = window.visualViewport;
    const update = () => setView(read());
    update();
    vv?.addEventListener('resize', update);
    vv?.addEventListener('scroll', update);
    window.addEventListener('resize', update);
    return () => {
      vv?.removeEventListener('resize', update);
      vv?.removeEventListener('scroll', update);
      window.removeEventListener('resize', update);
    };
  }, [active]);
  return view;
}
