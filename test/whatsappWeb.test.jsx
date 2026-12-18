/**
 * WhatsApp Web inside the CRM.
 *
 * WhatsApp answers X-Frame-Options: DENY, which forbids every site from
 * framing it — in an iframe it loads and stays blank white, verified in a
 * browser. The companion extension lifts that header for this site only and
 * marks the page; without the mark the panel would be blank, so WhatsApp
 * opens in a window of its own instead.
 */
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi, beforeEach, afterEach } from 'vitest';
import WhatsAppWebPage from '../src/pages/WhatsAppWebPage';
import { renderScreen } from './renderScreen';

const MARK = 'data-whatsapp-embed';

let open;
beforeEach(() => { open = vi.fn(() => ({})); window.open = open; });
afterEach(() => { document.documentElement.removeAttribute(MARK); vi.restoreAllMocks(); });

it('embeds WhatsApp when the extension says the browser will allow it', async () => {
  document.documentElement.setAttribute(MARK, 'on');
  renderScreen(WhatsAppWebPage);

  const frame = await screen.findByTitle('WhatsApp Web');
  expect(frame.getAttribute('src')).toBe('https://web.whatsapp.com');
});

it('never embeds without the extension, since the panel would be blank', async () => {
  renderScreen(WhatsAppWebPage);
  await screen.findByRole('button', { name: /Open WhatsApp Web/ });
  expect(document.querySelector('iframe')).toBeNull();
});

it('picks up an install that happened while the page was open', async () => {
  renderScreen(WhatsAppWebPage);
  await screen.findByRole('button', { name: /Open WhatsApp Web/ });
  document.documentElement.setAttribute(MARK, 'on');
  await waitFor(() => expect(screen.getByTitle('WhatsApp Web')).toBeTruthy(), { timeout: 2000 });
});

it('opens WhatsApp in its own named window', async () => {
  renderScreen(WhatsAppWebPage);
  fireEvent.click(await screen.findByRole('button', { name: /Open WhatsApp Web/ }));

  const [url, name, features] = open.mock.calls[0];
  expect(url).toBe('https://web.whatsapp.com');
  // Named, so a second click returns to the same window rather than signing
  // the first session out.
  expect(name).toBe('meradhandaWhatsAppWeb');
  expect(features).toMatch(/width=\d+,height=\d+/);
  // Not negotiable: with noopener set, window.open returns null even when the
  // window opens fine, so every success was reported to the user as a blocked
  // pop-up. The handle is the only thing that tells success from blocked.
  expect(features).not.toMatch(/noopener/);
});

it('does not cry pop-up blocked when the window actually opened', async () => {
  const handle = { focus: vi.fn() };
  window.open = vi.fn(() => handle);
  renderScreen(WhatsAppWebPage);
  fireEvent.click(await screen.findByRole('button', { name: /Open WhatsApp Web/ }));

  expect(screen.queryByRole('alert')).toBeNull();
  expect(screen.getByRole('status').textContent).toMatch(/Opened/);
});

it('raises the window already open instead of opening a second one', async () => {
  const handle = { focus: vi.fn() };
  window.open = vi.fn(() => handle);
  renderScreen(WhatsAppWebPage);
  const button = await screen.findByRole('button', { name: /Open WhatsApp Web/ });
  fireEvent.click(button);
  fireEvent.click(button);

  // Same name both times, so the browser reuses the window; focus brings it
  // forward when it is hidden behind the CRM.
  expect(window.open.mock.calls.every((c) => c[1] === window.open.mock.calls[0][1])).toBe(true);
  expect(handle.focus).toHaveBeenCalledTimes(2);
});

it('says so when the browser blocks the pop-up, and offers a plain link', async () => {
  window.open = vi.fn(() => null);   // what a pop-up blocker returns
  renderScreen(WhatsAppWebPage);
  fireEvent.click(await screen.findByRole('button', { name: /Open WhatsApp Web/ }));

  expect(screen.getByRole('alert').textContent).toMatch(/blocked the window/);
  expect(screen.getByRole('link', { name: /open WhatsApp Web in a new tab/i }).getAttribute('href'))
    .toBe('https://web.whatsapp.com');
});
