import { fireEvent, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { renderScreen } from './renderScreen';

const api = vi.hoisted(() => ({
  status: vi.fn(), threads: vi.fn(), thread: vi.fn(),
  assignees: vi.fn(), assign: vi.fn(), reply: vi.fn(),
}));
vi.mock('../src/services/realtime', () => ({
  socket: { on() {}, off() {} }, authSocket: () => {},
}));
vi.mock('../src/services/api', async (original) => ({
  ...await original(), officialWhatsAppApi: api,
}));

const { default: OfficialWhatsAppPage } = await import('../src/pages/OfficialWhatsAppPage');
const conversation = {
  id: 'thread-1', contactName: 'Pilot customer', phone: '1234567891', version: 4,
  assignedTo: 'employee-1', assigneeName: 'First Employee', lastInboundAt: Date.now(),
  activity: [{ type: 'assignment', byName: 'Manager', toName: 'First Employee', reason: 'Initial assignment', at: Date.now() }],
};

beforeEach(() => {
  vi.clearAllMocks();
  api.status.mockResolvedValue({ connected: true, canManage: true, userId: 'manager' });
  api.threads.mockResolvedValue({ threads: [conversation], hasMore: false });
  api.thread.mockResolvedValue({
    thread: conversation, messages: [{ id: 'incoming-1', direction: 'inbound', kind: 'text', timestamp: Date.now(), text: 'Fixture message' }], hasMore: false,
  });
  api.assignees.mockResolvedValue([{ id: 'employee-2', name: 'Second Employee' }]);
  api.assign.mockResolvedValue({ assigned: true, notified: true });
});

describe('official WhatsApp conversation handoffs', () => {
  const open = () => renderScreen(OfficialWhatsAppPage, { route: '/official-whatsapp?id=thread-1' });

  it('takes over for the signed-in manager with the current assignment version and reason', async () => {
    open();
    fireEvent.change(await screen.findByLabelText('Handoff reason'), { target: { value: 'Manager follow-up' } });
    fireEvent.click(screen.getByRole('button', { name: 'Take over' }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('thread-1', {
      assigneeId: 'manager', version: 4, reason: 'Manager follow-up',
    }));
    expect(screen.getByText(/Initial assignment/)).toBeTruthy();
  });

  it('transfers to the selected employee', async () => {
    open();
    await screen.findByRole('option', { name: 'Second Employee' });
    fireEvent.change(screen.getByLabelText('Assign to'), { target: { value: 'employee-2' } });
    fireEvent.change(screen.getByLabelText('Handoff reason'), { target: { value: 'Route to account owner' } });
    fireEvent.click(screen.getByRole('button', { name: 'Transfer conversation' }));
    await waitFor(() => expect(api.assign).toHaveBeenCalledWith('thread-1', {
      assigneeId: 'employee-2', version: 4, reason: 'Route to account owner',
    }));
  });

  it('lets an assigned employee reply without giving them management controls', async () => {
    api.status.mockResolvedValue({ connected: true, canManage: false, userId: 'employee-1' });
    open();
    expect(await screen.findByLabelText('Reply')).toBeTruthy();
    expect(screen.queryByLabelText('Handoff reason')).toBeNull();
    expect(api.assignees).not.toHaveBeenCalled();
  });
});
