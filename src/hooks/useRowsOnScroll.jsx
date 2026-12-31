/**
 * Draws a long list a screenful at a time.
 *
 * Every bill on a page at once is thousands of buttons: slow to appear, and
 * redrawn on each letter typed in the search box. The first rows are drawn at
 * once and the next ones as the reader nears the end. Only the drawing is
 * held back: totals, search and exports still work on the whole list.
 *
 *   const [shown, more] = useRowsOnScroll(filtered, { startOver: q });
 *   {shown.map(...)}{more}
 *
 * startOver  a text that changes with the filters: back to the first rows.
 * atLeast    draw this many whatever happens, for a link to one row.
 */
import { useEffect, useState } from 'react';
import { flushSync } from 'react-dom';

const FIRST = 40;
const STEP = 80;
// Start on the next rows this far before the reader reaches them.
const AHEAD = '1500px 0px';

// The box the list scrolls in; null means the page itself.
function scrollerOf(el) {
  for (let box = el.parentElement; box && box !== document.body; box = box.parentElement) {
    if (/auto|scroll/.test(window.getComputedStyle(box).overflowY) && box.scrollHeight > box.clientHeight + 1) return box;
  }
  return null;
}

export default function useRowsOnScroll(rows, { startOver = '', atLeast = 0 } = {}) {
  const [state, setState] = useState({ count: FIRST, startOver });
  if (state.startOver !== startOver) setState({ count: FIRST, startOver });
  // Kept as state: a page can move the same list to another box.
  const [end, setEnd] = useState(null);

  // A browser that cannot tell where the reader is gets every row.
  const canWatch = !!window.IntersectionObserver;
  const limit = canWatch ? Math.max(state.count, atLeast) : rows.length;
  const hasMore = rows.length > limit;

  useEffect(() => {
    if (!hasMore || !end) return undefined;
    const watcher = new window.IntersectionObserver((seen) => {
      if (seen.some((x) => x.isIntersecting)) setState((s) => ({ ...s, count: limit + STEP }));
    }, { root: scrollerOf(end), rootMargin: AHEAD });
    watcher.observe(end);
    // Paper has no scrolling: a printed list is the whole list.
    const showAll = () => flushSync(() => setState((s) => ({ ...s, count: Infinity })));
    window.addEventListener('beforeprint', showAll);
    return () => { watcher.disconnect(); window.removeEventListener('beforeprint', showAll); };
  }, [end, hasMore, limit]);

  return [
    hasMore ? rows.slice(0, limit) : rows,
    hasMore ? <div ref={setEnd} aria-hidden="true" data-testid="more-rows" style={{ height: 1 }} /> : null,
  ];
}
