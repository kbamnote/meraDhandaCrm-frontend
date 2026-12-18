import { readFileSync } from 'node:fs';
/**
 * Company Email opens the provider's own webmail.
 *
 * The CRM's own mail client was removed: the server's host blocks every
 * outgoing mail port, so it could never reply. The webmail runs in the
 * browser, which reaches the mail host directly, so sending works again and
 * no mailbox password is typed into the CRM or stored by it.
 */
import { screen } from '@testing-library/react';
import { expect, it } from 'vitest';
import CompanyEmailPage from '../src/pages/CompanyEmailPage';
import { renderScreen } from './renderScreen';

it('opens the webmail in the page, which the browser reaches directly', async () => {
  renderScreen(CompanyEmailPage);
  // Hostinger does not refuse to be framed, so it loads in place.
  const frame = await screen.findByTitle('Hostinger Mail');
  expect(frame.getAttribute('src')).toBe('https://mail.hostinger.com');
});

it('never asks for a mailbox password', async () => {
  renderScreen(CompanyEmailPage);
  await screen.findByTitle('Hostinger Mail');
  expect(screen.queryByLabelText(/password/i)).toBeNull();
});

it('offers a way out if signing in inside the frame misbehaves', async () => {
  renderScreen(CompanyEmailPage);
  const link = await screen.findByRole('link', { name: 'Open in new tab' });
  expect(link.getAttribute('href')).toBe('https://mail.hostinger.com');
});

// The frame is sized entirely in CSS. Dropped in a rewrite, the page still
// renders and every test above still passes — the iframe just falls back to
// its intrinsic 300x150 and the panel looks broken. That happened, so it is
// worth a test that reads the import rather than the render.
it('each page imports the stylesheet that sizes its frame', () => {
  const read = (f) => readFileSync(new URL(f, import.meta.url), 'utf8');

  expect(read('../src/pages/CompanyEmailPage.jsx')).toMatch(/import '\.\/companyEmail\.css'/);
  // WhatsApp borrows the frame rules from companyEmail.css and takes its own
  // from communications.css, so it needs both.
  const whatsapp = read('../src/pages/WhatsAppWebPage.jsx');
  expect(whatsapp).toMatch(/import '\.\/companyEmail\.css'/);
  expect(whatsapp).toMatch(/import '\.\/communications\.css'/);
});
