import { useEffect, useState } from 'react';
import { viewportBounds } from './viewportBounds';

/** The keyboard can shrink and pan Safari's visual viewport without resizing the page. */
export function useVisualViewport(active: boolean) {
  const read = () => viewportBounds(document.documentElement.clientHeight || window.innerHeight, window.visualViewport);
  const [view, setView] = useState(read);
  useEffect(() => {
    if (!active) return;
    const vv = window.visualViewport;
    let frame = 0, settling = 0;
    const update = () => {
      const next = read();
      setView(previous => previous.top === next.top && previous.height === next.height && previous.bottom === next.bottom ? previous : next);
    };
    const schedule = () => { cancelAnimationFrame(frame); frame = requestAnimationFrame(update); };
    // iOS can report the final keyboard bounds after focus/resize, especially with the lower address bar.
    const settle = () => {
      cancelAnimationFrame(settling);
      const until = performance.now() + 700;
      const tick = () => { update(); if (performance.now() < until) settling = requestAnimationFrame(tick); };
      tick();
    };
    update(); settle();
    vv?.addEventListener('resize', schedule);
    vv?.addEventListener('scroll', schedule);
    vv?.addEventListener('scrollend', schedule);
    window.addEventListener('resize', schedule);
    window.addEventListener('scroll', schedule);
    document.addEventListener('focusin', settle);
    document.addEventListener('focusout', settle);
    return () => {
      cancelAnimationFrame(frame); cancelAnimationFrame(settling);
      vv?.removeEventListener('resize', schedule);
      vv?.removeEventListener('scroll', schedule);
      vv?.removeEventListener('scrollend', schedule);
      window.removeEventListener('resize', schedule);
      window.removeEventListener('scroll', schedule);
      document.removeEventListener('focusin', settle);
      document.removeEventListener('focusout', settle);
    };
  }, [active]);
  return view;
}
