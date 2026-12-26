import { fireEvent, screen, waitFor } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import CompanyEmailPage, { forgetMail } from '../src/pages/CompanyEmailPage';
import { companyEmailApi } from '../src/services/api';
import { renderScreen, STAFF } from './renderScreen';

const account = { id: 'mail-1', kind: 'personal', address: 'employee@example.com', provider: 'hostinger', canSend: true };
const mail = { uid: 7, subject: 'Project update', from: { email: 'manager@example.com' }, to: { email: account.address }, replyTo: { email: 'manager@example.com' }, text: 'Please review the project.', attachments: [] };
afterEach(() => { vi.restoreAllMocks(); forgetMail(); });

it('connects a work mailbox and displays emails inside the CRM', async () => {
  const status = vi.spyOn(companyEmailApi, 'status').mockResolvedValueOnce({ accounts: [], canConnect: true }).mockResolvedValue({ accounts: [account], canConnect: true });
  const connect = vi.spyOn(companyEmailApi, 'connect').mockResolvedValue({ connected: true });
  const messages = vi.spyOn(companyEmailApi, 'messages').mockResolvedValue({ messages: [mail], uidValidity: '10' });
  vi.spyOn(companyEmailApi, 'message').mockResolvedValue(mail);
  renderScreen(CompanyEmailPage, { auth: STAFF });
  await screen.findByRole('button', { name: 'Connect my email' });
  expect(document.querySelector('iframe')).toBeNull();
  fireEvent.change(screen.getByLabelText('Work email'), { target: { value: account.address } });
  fireEvent.change(screen.getByLabelText('Mailbox password'), { target: { value: 'test-mailbox-password' } });
  fireEvent.click(screen.getByRole('button', { name: 'Connect my email' }));
  await screen.findByRole('button', { name: /^(?!Star|Unstar).*Project update/ });
  expect(connect).toHaveBeenCalledWith({ email: account.address, password: 'test-mailbox-password', provider: 'hostinger' });
  expect(status).toHaveBeenCalledTimes(2);
  expect(messages).toHaveBeenCalledWith('inbox', 0, account.id, expect.anything());
  fireEvent.click(screen.getByRole('button', { name: /^(?!Star|Unstar).*Project update/ }));
  await screen.findByText(mail.text);
  expect(companyEmailApi.message).toHaveBeenCalledWith(7, 'inbox', '10', account.id);
  expect(screen.queryByLabelText('Mailbox password')).toBeNull();
});

it('keeps the form available and shows an authentication error instead of returning to a provider login', async () => {
  vi.spyOn(companyEmailApi, 'status').mockResolvedValue({ accounts: [], canConnect: true });
  vi.spyOn(companyEmailApi, 'connect').mockRejectedValue(new Error('The email provider rejected the mailbox credentials.'));
  renderScreen(CompanyEmailPage);
  await screen.findByLabelText('Mailbox password');
  fireEvent.change(screen.getByLabelText('Work email'), { target: { value: account.address } });
  fireEvent.change(screen.getByLabelText('Mailbox password'), { target: { value: 'incorrect' } });
  fireEvent.click(screen.getByRole('button', { name: 'Connect my email' }));
  expect((await screen.findByRole('alert')).textContent).toContain('The email provider rejected the mailbox credentials.');
  expect(screen.getByRole('button', { name: 'Connect my email' }).disabled).toBe(false);
});

it('reads and replies inside the CRM using the selected mailbox', async () => {
  vi.spyOn(companyEmailApi, 'status').mockResolvedValue({ accounts: [account], canConnect: true });
  vi.spyOn(companyEmailApi, 'messages').mockResolvedValue({ messages: [mail], uidValidity: '10' });
  vi.spyOn(companyEmailApi, 'message').mockResolvedValue(mail);
  const reply = vi.spyOn(companyEmailApi, 'reply').mockResolvedValue({ sentCopySaved: true });
  renderScreen(CompanyEmailPage);
  fireEvent.click(await screen.findByRole('button', { name: /^(?!Star|Unstar).*Project update/ }));
  await screen.findByText(mail.text);
  fireEvent.change(screen.getByLabelText(/Reply to/), { target: { value: 'Reviewed and updated.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Send reply' }));
  await waitFor(() => expect(reply).toHaveBeenCalledWith(7, { text: 'Reviewed and updated.', uidValidity: '10', accountId: account.id }));
});

it('keeps reading available when SMTP is blocked', async () => {
  vi.spyOn(companyEmailApi, 'status').mockResolvedValue({ accounts: [{ ...account, canSend: false }], canConnect: true });
  vi.spyOn(companyEmailApi, 'messages').mockResolvedValue({ messages: [mail], uidValidity: '10' });
  vi.spyOn(companyEmailApi, 'message').mockResolvedValue(mail);
  renderScreen(CompanyEmailPage);
  fireEvent.click(await screen.findByRole('button', { name: /^(?!Star|Unstar).*Project update/ }));
  await screen.findByText(mail.text);
  expect(screen.queryByRole('button', { name: 'Send reply' })).toBeNull();
  expect(screen.getByText(/Sending is unavailable/)).toBeTruthy();
  expect(screen.queryByRole('button', { name: 'Compose' })).toBeNull();
});

it('writes a new email from the selected mailbox, and keeps the text when sending fails', async () => {
  vi.spyOn(companyEmailApi, 'status').mockResolvedValue({ accounts: [account], canConnect: true });
  vi.spyOn(companyEmailApi, 'messages').mockResolvedValue({ messages: [mail], uidValidity: '10' });
  const send = vi.spyOn(companyEmailApi, 'send').mockRejectedValueOnce(new Error('Try again in a minute.')).mockResolvedValue({ sentCopySaved: true });
  renderScreen(CompanyEmailPage);
  fireEvent.click(await screen.findByRole('button', { name: 'Compose' }));
  const button = screen.getByRole('button', { name: 'Send email' });
  expect(screen.getByText('From employee@example.com')).toBeTruthy();
  expect(button.disabled).toBe(true);
  fireEvent.change(screen.getByLabelText('To'), { target: { value: 'customer@example.org' } });
  fireEvent.change(screen.getByLabelText('Subject'), { target: { value: 'Rates' } });
  fireEvent.change(screen.getByLabelText('Message'), { target: { value: 'Hello' } });
  fireEvent.click(button);
  expect((await screen.findByRole('alert')).textContent).toContain('Try again in a minute.');
  expect(screen.getByLabelText('Message').value).toBe('Hello');
  const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
  fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
  expect(confirm).toHaveBeenCalled();
  fireEvent.click(screen.getByRole('button', { name: 'Send email' }));
  await waitFor(() => expect(screen.queryByLabelText('Message')).toBeNull());
  expect(send).toHaveBeenCalledTimes(2);
  expect(send).toHaveBeenLastCalledWith({ to: 'customer@example.org', subject: 'Rates', text: 'Hello', accountId: account.id });
});
