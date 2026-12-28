import { readFileSync } from 'node:fs';
import { expect, it } from 'vitest';

// A menu link with no route is sent home by the catch-all, with no error.
it('every link in the menu has a page', () => {
  const app = readFileSync('src/App.jsx', 'utf8');
  const list = app.slice(app.indexOf('const STUB_ROUTES = ['), app.indexOf('\n];', app.indexOf('const STUB_ROUTES = [')));
  const routes = new Set([
    ...[...list.matchAll(/^ {2}\['([^']+)'/gm)].map(m => `/${m[1]}`),
    ...[...app.matchAll(/<Route path="([^"]+)"/g)].map(m => (m[1].startsWith('/') ? m[1] : `/${m[1]}`)),
  ]);
  const links = [...readFileSync('src/config/menu.js', 'utf8').matchAll(/\bto: '([^'?]+)/g)].map(m => m[1]);
  expect(links.length).toBeGreaterThan(30);
  expect(links.filter(link => !routes.has(link))).toEqual([]);
});
