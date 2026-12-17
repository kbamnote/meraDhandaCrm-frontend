import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, expect, it, vi } from 'vitest';
import CommunicationsPage from '../src/pages/CommunicationsPage';
import ProjectsPage from '../src/pages/ProjectsPage';
import { renderScreen, STAFF } from './renderScreen';

const mocks = vi.hoisted(() => ({
  conversations: vi.fn(), emailStatus: vi.fn(), emailMessages: vi.fn(),
  whatsAppStatus: vi.fn(), whatsAppThreads: vi.fn(), register: vi.fn(), save: vi.fn(), list: vi.fn(),
}));

vi.mock('../src/services/api', async (original) => ({
  ...await original(),
  chatApi: { conversations: mocks.conversations },
  companyEmailApi: { status: mocks.emailStatus, messages: mocks.emailMessages },
  officialWhatsAppApi: { status: mocks.whatsAppStatus, threads: mocks.whatsAppThreads },
  dailyTasksApi: { projectRegister: mocks.register, saveProject: mocks.save, list: mocks.list },
}));

beforeEach(() => {
  vi.clearAllMocks();
  mocks.conversations.mockResolvedValue([{ unread: 2 }, { unread: 3 }]);
  mocks.emailStatus.mockResolvedValue({ connected: true });
  mocks.emailMessages.mockResolvedValue({ messages: [{ uid: 1, subject: 'Approved artwork' }] });
  mocks.whatsAppStatus.mockResolvedValue({ connected: true, canManage: true, userId: 'u1' });
  mocks.whatsAppThreads.mockResolvedValue({ threads: [
    { id: 'mine', contactName: 'My customer', assignedTo: 'u1' },
    { id: 'other', contactName: 'Other customer', assignedTo: 'u2' },
  ] });
  mocks.register.mockResolvedValue({ canManage: true, departments: ['IT'], entries: [
    { id: 'b1', type: 'brand', name: 'Press', archived: false },
    { id: 'p1', type: 'project', name: 'Calendar', brandId: 'b1', department: 'IT', archived: false },
  ] });
  mocks.list.mockResolvedValue({ tasks: [], counts: [], hasMore: false });
  mocks.save.mockResolvedValue({ id: 'p1' });
});

it('only requests channels that staff can access', async () => {
  mocks.emailStatus.mockResolvedValueOnce({ connected: false, canConnect: true, accounts: [] });
  renderScreen(CommunicationsPage, { auth: STAFF });
  expect(await screen.findByText('5')).toBeTruthy();
  expect(screen.getByRole('link', { name: 'Open Company Email' })).toBeTruthy();
  expect(screen.queryByRole('link', { name: 'Open Official WhatsApp' })).toBeNull();
  expect(mocks.emailMessages).not.toHaveBeenCalled();
  expect(mocks.whatsAppStatus).not.toHaveBeenCalled();
});

it('links the assigned WhatsApp conversation and keeps the email preview visible', async () => {
  renderScreen(CommunicationsPage);
  await screen.findByText('Other customer');
  fireEvent.click(screen.getByLabelText('Assigned to me'));
  expect(screen.queryByText('Other customer')).toBeNull();
  expect(screen.getByRole('link', { name: /My customer/ }).getAttribute('href')).toBe('/official-whatsapp?id=mine');
  expect(await screen.findByText('Approved artwork')).toBeTruthy();
});

it('edits the project independently from its archive status and filters reports by its ID', async () => {
  renderScreen(ProjectsPage);
  const edit = await screen.findAllByRole('button', { name: 'Edit' });
  fireEvent.click(edit[1]);
  fireEvent.change(screen.getByLabelText('Name'), { target: { value: '2027 Calendar' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
  await waitFor(() => expect(mocks.save).toHaveBeenCalledWith({
    type: 'project', name: '2027 Calendar', brandId: 'b1', department: 'IT',
  }, 'p1'));
  fireEvent.change(screen.getByLabelText('Filter by project'), { target: { value: 'p1' } });
  expect(mocks.list).toHaveBeenLastCalledWith(expect.objectContaining({ projectId: 'p1', projectReport: '1' }));
});
