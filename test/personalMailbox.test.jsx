import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import CompanyEmailPage from '../src/pages/CompanyEmailPage';
import { renderScreen, STAFF } from './renderScreen';

const companyEmailApi = vi.hoisted(() => ({
  status: vi.fn(), connect: vi.fn(), disconnect: vi.fn(), messages: vi.fn(), message: vi.fn(), reply: vi.fn(),
}));
vi.mock('../src/services/api', async (original) => ({ ...await original(), companyEmailApi }));

const personal = { id: 'personal-1', kind: 'personal', address: 'design@example.com', provider: 'hostinger', canSend: true };
const shared = { id: 'shared', kind: 'shared', address: 'office@example.com', canSend: false };

// The page now opens on the provider's own webmail, because that is the one
// that can still send — the CRM's own mail view sits behind "In CRM". These
// tests are about that view, so they switch to it first.
const openCrmView = async () => fireEvent.click(await screen.findByRole('button', { name: 'In CRM' }));

beforeEach(() => {
  vi.resetAllMocks();
  companyEmailApi.messages.mockResolvedValue({ messages: [], uidValidity: '5' });
  companyEmailApi.connect.mockResolvedValue({ connected: true });
});

it('allows a staff member to connect a work address and load its inbox', async () => {
  companyEmailApi.status.mockResolvedValueOnce({ accounts: [], canConnect: true })
    .mockResolvedValueOnce({ accounts: [personal], canConnect: true });
  renderScreen(CompanyEmailPage, { auth: STAFF });
  await openCrmView();
  fireEvent.change(await screen.findByLabelText('Work email'), { target: { value: personal.address } });
  fireEvent.change(screen.getByLabelText('Mailbox password'), { target: { value: 'mock-mailbox-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Connect my email' }));
  expect(companyEmailApi.connect).toHaveBeenCalledWith({ email: personal.address, provider: 'hostinger', password: 'mock-mailbox-password' });
  await waitFor(() => expect(companyEmailApi.messages).toHaveBeenCalledWith('inbox', 0, personal.id));
  expect(screen.queryByLabelText('Mailbox password')).toBeNull();
});

it('opens on the provider webmail, which the browser reaches directly', async () => {
  companyEmailApi.status.mockResolvedValue({ accounts: [personal], canConnect: true });
  renderScreen(CompanyEmailPage);
  // Hostinger does not refuse to be framed, so it loads in place.
  const frame = await screen.findByTitle('Hostinger Mail');
  expect(frame.getAttribute('src')).toBe('https://mail.hostinger.com');
  // and the CRM never asks for the mailbox password to show it
  expect(screen.queryByLabelText('Mailbox password')).toBeNull();
  // with a way out if signing in inside the frame misbehaves
  expect(screen.getByRole('link', { name: 'Open in new tab' }).getAttribute('href')).toBe('https://mail.hostinger.com');
});

it('offers Titan as a link, since Titan refuses to be framed', async () => {
  companyEmailApi.status.mockResolvedValue({ accounts: [{ ...personal, provider: 'titan' }], canConnect: true });
  renderScreen(CompanyEmailPage);
  expect((await screen.findByRole('link', { name: 'Open Titan Mail' })).getAttribute('href')).toBe('https://app.titan.email');
  expect(screen.queryByTitle('Titan Mail')).toBeNull();
});

it('defaults to the employee mailbox and lets authorized users open the shared mailbox', async () => {
  companyEmailApi.status.mockResolvedValue({ accounts: [personal, shared], canConnect: true });
  renderScreen(CompanyEmailPage);
  await openCrmView();
  const mailbox = await screen.findByLabelText('Mailbox');
  expect(mailbox.value).toBe(personal.id);
  fireEvent.change(mailbox, { target: { value: shared.id } });
  await waitFor(() => expect(companyEmailApi.messages).toHaveBeenLastCalledWith('inbox', 0, shared.id));
});
