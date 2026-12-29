import { lazy, Suspense, useState } from 'react';
import { readFileSync } from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter, Routes, Route, Link } from 'react-router-dom';
import ErrorBoundary, { isMissingFile, page } from '../src/components/common/ErrorBoundary.jsx';

vi.mock('../src/context/AuthContext.jsx', () => ({ useAuth: () => ({ profile: { role: 'owner' }, tenant: null, user: { uid: 'u' } }) }));
vi.mock('../src/components/layout/Sidebar.jsx', () => ({ default: () => <nav><Link to="/good">good</Link><Link to="/bad">bad</Link><Link to="/old">old</Link></nav> }));
vi.mock('../src/components/layout/Topbar.jsx', () => ({ default: () => null }));
vi.mock('../src/components/layout/ChatWidget.jsx', () => ({ default: () => { throw new Error('chat panel broke'); } }));
for (const name of ['PhotoViewer', 'JobAlertPopup', 'PaymentReminderPopup', 'LeaveReturnBanner']) vi.doMock(`../src/components/common/${name}.jsx`, () => ({ default: () => null }));
vi.mock('../src/utils/prefetch.js', () => ({ prefetchCoreRoutes: () => {}, prefetchRoute: () => {} }));

const gone = () => new TypeError('Failed to fetch dynamically imported module: https://x/assets/ChatPage-abc.js');
let reload;
beforeEach(() => { sessionStorage.clear(); reload = vi.spyOn(page, 'reload').mockImplementation(() => {}); vi.spyOn(console, 'error').mockImplementation(() => {}); });
afterEach(() => { cleanup(); vi.restoreAllMocks(); });

const missing = () => { const Page = lazy(() => Promise.reject(gone())); return <ErrorBoundary><Suspense fallback="wait"><Page /></Suspense></ErrorBoundary>; };

it('reloads by itself when a page file is gone, but only once', async () => {
  render(missing());
  await vi.waitFor(() => expect(reload).toHaveBeenCalledTimes(1));
  cleanup();
  render(missing());
  fireEvent.click(await screen.findByRole('button', { name: 'Reload' }));
  expect(reload).toHaveBeenCalledTimes(2);
});

it('does not reload without internet, or for an ordinary fault', async () => {
  const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false);
  render(missing());
  await screen.findByRole('alert');
  online.mockRestore(); cleanup();
  const Bad = () => { throw new Error('x is undefined'); };
  render(<ErrorBoundary><Bad /></ErrorBoundary>);
  expect(screen.getByRole('alert').textContent).toContain('x is undefined');
  expect(reload).not.toHaveBeenCalled();
});

it('knows each browser\'s words for a missing file', () => {
  for (const words of ['Failed to fetch dynamically imported module: a.js', 'error loading dynamically imported module: a.js', 'Importing a module script failed.', 'Unable to preload CSS for /a.css']) expect(isMissingFile(new Error(words))).toBe(true);
  expect(isMissingFile(new Error('Network Error'))).toBe(false);
});

it('keeps the menu when a page or the chat panel breaks, and the next page opens', async () => {
  const { default: AppLayout } = await import('../src/components/layout/AppLayout.jsx');
  const Bad = () => { const [on, set] = useState(false); if (on) throw new Error('broke on click'); return <button onClick={() => set(true)}>press</button>; };
  const Old = lazy(() => new Promise(() => {}));
  render(<MemoryRouter initialEntries={['/bad']}><Routes><Route element={<AppLayout />}><Route path="/bad" element={<Bad />} /><Route path="/old" element={<Old />} /><Route path="/good" element={<p>good page</p>} /></Route></Routes></MemoryRouter>);
  fireEvent.click(screen.getByText('press'));
  expect(screen.getByRole('alert').textContent).toContain('broke on click');
  fireEvent.click(screen.getByText('old'));
  expect(screen.queryByRole('alert')).toBeNull();
  fireEvent.click(screen.getByText('good'));
  expect(screen.getByText('good page')).toBeTruthy();
});

it('tells Chrome not to translate, and never answers a page file with the home page', () => {
  const html = readFileSync('index.html', 'utf8');
  expect(html).toMatch(/<html[^>]*translate="no"/);
  expect(html).toContain('<meta name="google" content="notranslate" />');
  const { source } = JSON.parse(readFileSync('vercel.json', 'utf8')).rewrites[0];
  const rule = new RegExp(`^${source}$`);
  expect(rule.test('/assets/ChatPage-old.js')).toBe(false);
  for (const path of ['/', '/daily-tasks', '/accounting/parties', '/pay/abc']) expect(rule.test(path)).toBe(true);
});
