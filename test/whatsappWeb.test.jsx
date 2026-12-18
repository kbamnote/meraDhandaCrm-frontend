/**
 * WhatsApp Web opens in a window of its own.
 *
 * Company Email embeds Hostinger's webmail in the page, and the same was
 * wanted here. It is not possible: WhatsApp Web answers X-Frame-Options: DENY,
 * which forbids every site from framing it. Loaded in an iframe anyway it
 * stays blank white — verified in a browser, not inferred from the header.
 * So the page opens it instead, and these tests hold that behaviour in place.
 */
import { fireEvent, screen } from '@testing-library/react';
import { expect, it, vi, beforeEach, afterEach } from 'vitest';
import WhatsAppWebPage from '../src/pages/WhatsAppWebPage';
import { renderScreen } from './renderScreen';

let open;
beforeEach(() => { open = vi.fn(() => ({})); window.open = open; });
afterEach(() => { vi.restoreAllMocks(); });

it('opens WhatsApp Web in its own named window', async () => {
  renderScreen(WhatsAppWebPage);
  fireEvent.click(await screen.findByRole('button', { name: /Open WhatsApp Web/ }));

  expect(open).toHaveBeenCalledTimes(1);
  const [url, name, features] = open.mock.calls[0];
  expect(url).toBe('https://web.whatsapp.com');
  // Named, so a second click returns to the same window. Opening a second
  // WhatsApp would sign the first one out.
  expect(name).toBe('meradhandaWhatsAppWeb');
  expect(features).toMatch(/width=\d+,height=\d+/);
});

it('never puts WhatsApp in a frame, which the browser would refuse', async () => {
  renderScreen(WhatsAppWebPage);
  await screen.findByRole('button', { name: /Open WhatsApp Web/ });
  expect(document.querySelector('iframe')).toBeNull();
});

it('says so when the browser blocks the pop-up, and offers a plain link', async () => {
  window.open = vi.fn(() => null);   // what a pop-up blocker returns
  renderScreen(WhatsAppWebPage);
  fireEvent.click(await screen.findByRole('button', { name: /Open WhatsApp Web/ }));

  expect(screen.getByRole('alert').textContent).toMatch(/blocked the window/);
  expect(screen.getByRole('link', { name: /open WhatsApp Web in a new tab/i }).getAttribute('href'))
    .toBe('https://web.whatsapp.com');
});
