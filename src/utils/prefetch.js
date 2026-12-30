/**
 * Fetches a page's code before it is opened: when the pointer reaches its menu
 * link, and for the most used pages once the screen has settled. The click
 * then has nothing left to download but the data.
 *
 * App.jsx hands over its own table of pages, so every page is covered.
 */
let loaders = {};
const asked = new Set();

export function setPageLoaders(table) { loaders = table; }

export function prefetchRoute(path) {
  const page = String(path || '').split('?')[0].replace(/^\//, '');
  const load = loaders[page];
  if (!load || asked.has(page)) return;
  asked.add(page);
  load().catch(() => asked.delete(page)); // offline for a moment: try again next time
}

const MOST_USED = ['/daily-tasks', '/job-cards', '/accounting/sales', '/accounting/parties'];
// Long enough for the open page to have asked for its own data first.
const SETTLED_MS = 4000;

export function prefetchCoreRoutes() {
  const run = () => MOST_USED.forEach(prefetchRoute);
  const timer = setTimeout(() => { if (window.requestIdleCallback) window.requestIdleCallback(run, { timeout: 3000 }); else run(); }, SETTLED_MS);
  return () => clearTimeout(timer);
}
