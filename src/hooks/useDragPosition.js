/**
 * Lets a window docked at the bottom right be dragged by its header.
 *
 * The place is kept as distances from the right and bottom edges, so the window
 * still opens upwards from where it was put. It is remembered on this computer
 * and always held inside the screen.
 */
import { useCallback, useEffect, useLayoutEffect, useRef, useState } from 'react';

const read = (key) => {
  try {
    const p = JSON.parse(localStorage.getItem(key));
    return Number.isFinite(p?.right) && Number.isFinite(p?.bottom) ? p : null;
  } catch { return null; }
};
const write = (key, p) => {
  try { if (p) localStorage.setItem(key, JSON.stringify(p)); else localStorage.removeItem(key); } catch { /* not remembered, still moves */ }
};
const between = (n, max) => Math.min(Math.max(0, n), Math.max(0, max));

export default function useDragPosition(key, dock, resizeOn) {
  const box = useRef(null);
  const dragged = useRef(false);
  const [place, setPlace] = useState(() => read(key));

  const fit = useCallback((p) => {
    const r = box.current?.getBoundingClientRect();
    if (!p || !r) return p;
    return {
      right: between(p.right, window.innerWidth - r.width),
      bottom: between(p.bottom, window.innerHeight - r.height),
    };
  }, []);

  // What is shown is always fitted; what was chosen is kept, so opening a tall
  // window near the top does not forget where the small one was put.
  const [shown, setShown] = useState(null);
  useLayoutEffect(() => {
    const refit = () => setShown(fit(place));
    refit();
    window.addEventListener('resize', refit);
    return () => window.removeEventListener('resize', refit);
  }, [fit, place, resizeOn]);

  const stop = useRef(null);
  useEffect(() => () => stop.current?.(), []);

  const onPointerDown = (e) => {
    dragged.current = false;
    if (e.button || e.target.closest('button, a, input, textarea')) return;
    const r = box.current.getBoundingClientRect();
    const from = { x: e.clientX, y: e.clientY, right: window.innerWidth - r.right, bottom: window.innerHeight - r.bottom };
    let last = null;
    const move = (m) => {
      const dx = m.clientX - from.x;
      const dy = m.clientY - from.y;
      if (!dragged.current && Math.hypot(dx, dy) < 5) return;
      dragged.current = true;
      last = fit({ right: from.right - dx, bottom: from.bottom - dy });
      setShown(last);
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', end);
      window.removeEventListener('pointercancel', end);
      stop.current = null;
      if (last) { setPlace(last); write(key, last); }
      setTimeout(() => { dragged.current = false; }, 0);
    };
    stop.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', end);
    window.addEventListener('pointercancel', end);
  };

  return {
    ref: box,
    style: shown || dock,
    moved: !!shown,
    header: {
      onPointerDown,
      // The click that ends a drag is not a click on what was under it.
      onClickCapture: (e) => { if (dragged.current) { dragged.current = false; e.stopPropagation(); e.preventDefault(); } },
    },
    reset: () => { setPlace(null); write(key, null); },
  };
}
