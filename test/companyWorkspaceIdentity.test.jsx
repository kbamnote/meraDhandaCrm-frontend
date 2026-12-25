import { afterEach, expect, it, vi } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import Sidebar from '../src/components/layout/Sidebar';
import ProfilePage from '../src/pages/ProfilePage';
import AuditLogPage from '../src/pages/AuditLogPage';
import CompanyEmailPage from '../src/pages/CompanyEmailPage';
import { auditApi, companyEmailApi, meApi, uploadApi } from '../src/services/api';

afterEach(() => vi.restoreAllMocks());

it('shows a round company identity with the employee ID and designation beside the logo', () => {
  renderScreen(Sidebar, { auth: { ...STAFF, profile: { ...STAFF.profile, employeeId: 'EMP-007', customRole: 'Graphic Designer' } } });
  expect(screen.getByAltText('Test Co logo').className).toBe('company-identity-logo');
  expect(screen.getByText('User ID: EMP-007')).toBeTruthy();
  expect(screen.getByText('Graphic Designer')).toBeTruthy();
});

it('uploads a valid profile photo to the existing self-service profile endpoint', async () => {
  const uploaded = vi.spyOn(uploadApi, 'upload').mockResolvedValue({ url: 'https://images.test/me.png' });
  const save = vi.spyOn(meApi, 'updateProfile').mockResolvedValue({ ...STAFF.profile, avatar: 'https://images.test/me.png' });
  const setProfile = vi.fn();
  renderScreen(ProfilePage, { auth: { ...STAFF, profile: { ...STAFF.profile, tenantId: null }, setProfile } });
  fireEvent.change(screen.getByTestId('avatar-input'), { target: { files: [new File(['photo'], 'me.png', { type: 'image/png' })] } });
  await waitFor(() => expect(save).toHaveBeenCalledWith({ avatar: 'https://images.test/me.png' }));
  expect(uploaded).toHaveBeenCalled();
  expect(setProfile).toHaveBeenCalledWith(expect.objectContaining({ avatar: 'https://images.test/me.png' }));
});

it('rejects non-image uploads before contacting storage', () => {
  const uploaded = vi.spyOn(uploadApi, 'upload');
  renderScreen(ProfilePage, { auth: { ...STAFF, profile: { ...STAFF.profile, tenantId: null } } });
  fireEvent.change(screen.getByTestId('avatar-input'), { target: { files: [new File(['pdf'], 'file.pdf', { type: 'application/pdf' })] } });
  expect(uploaded).not.toHaveBeenCalled();
});

it('opens a staff card and requests only that staff member’s audit records', async () => {
  vi.spyOn(auditApi, 'staff').mockResolvedValue({ staff: [{ id: 'u2', name: 'Ravi', customRole: 'Designer' }, { id: 'u3', name: 'Asha', customRole: 'Accounts' }] });
  const list = vi.spyOn(auditApi, 'list').mockResolvedValue([{ _id: 'event', actorId: 'u2', actorName: 'Ravi', action: 'user.update', summary: 'Changed work details' }]);
  renderScreen(AuditLogPage, { auth: OWNER, route: '/analytics?department=activity' });
  fireEvent.click(await screen.findByRole('button', { name: /Ravi/ }));
  await screen.findByText('Changed work details');
  expect(list).toHaveBeenLastCalledWith({ limit: 200, action: undefined, actorId: 'u2' });
  expect(screen.queryByRole('button', { name: /Asha/ })).toBeNull();
});

it('keeps staff activity restricted to administrators', () => {
  const list = vi.spyOn(auditApi, 'list');
  renderScreen(AuditLogPage, { auth: STAFF });
  expect(screen.getByText(/Only authorized administrators/)).toBeTruthy();
  expect(list).not.toHaveBeenCalled();
});

function mailbox() {
  vi.spyOn(companyEmailApi, 'status').mockResolvedValue({ connected: true, accounts: [{ id: 'mine', address: 'me@company.test', kind: 'personal', canSend: true }] });
  vi.spyOn(companyEmailApi, 'labels').mockResolvedValue({ labels: [{ id: 'work', name: 'Work', color: '#3b82f6' }] });
  vi.spyOn(companyEmailApi, 'message').mockResolvedValue({ uid: 7, subject: 'Hello', from: { email: 'customer@test.in' }, text: 'Message body' });
  return vi.spyOn(companyEmailApi, 'messages').mockResolvedValue({ uidValidity: '42', total: 1, messages: [{ uid: 7, subject: 'Hello', from: { email: 'customer@test.in' }, labelIds: [], starred: false }], previousOffset: null, nextOffset: null });
}

it('creates a custom mailbox label and searches the selected folder on the server', async () => {
  const messages = mailbox();
  const save = vi.spyOn(companyEmailApi, 'saveLabel').mockResolvedValue({ id: 'new', name: 'Invoices', color: '#3b82f6' });
  renderScreen(CompanyEmailPage, { auth: STAFF });
  await screen.findByText('Hello');
  fireEvent.click(screen.getByLabelText('Create label'));
  const dialog = screen.getByRole('dialog', { name: 'Create email label' });
  fireEvent.change(within(dialog).getByLabelText('Label name'), { target: { value: 'Invoices' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save label' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('mine', { name: 'Invoices', color: '#3b82f6' }));
  expect(await screen.findByRole('button', { name: 'Invoices' })).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Search email'), { target: { value: 'quotation' } });
  fireEvent.submit(screen.getByRole('search'));
  await waitFor(() => expect(messages).toHaveBeenLastCalledWith('inbox', 0, 'mine', { q: 'quotation', labelId: '', starred: undefined }));
});

it('stars a message and applies a label using its mailbox, folder and UID validity', async () => {
  mailbox();
  const metadata = vi.spyOn(companyEmailApi, 'messageMetadata').mockResolvedValue({ ok: true });
  renderScreen(CompanyEmailPage, { auth: STAFF });
  fireEvent.click(await screen.findByLabelText('Star email Hello'));
  await waitFor(() => expect(metadata).toHaveBeenCalledWith({ accountId: 'mine', folder: 'inbox', uid: 7, uidValidity: '42', starred: true }));
  fireEvent.click(screen.getByText('Hello'));
  await screen.findByText('Message body');
  const details = screen.getByLabelText('Open message');
  fireEvent.click(within(details).getByText('Labels'));
  fireEvent.click(within(details).getByLabelText('Work'));
  await waitFor(() => expect(metadata).toHaveBeenCalledWith({ accountId: 'mine', folder: 'inbox', uid: 7, uidValidity: '42', labelIds: ['work'] }));
});
