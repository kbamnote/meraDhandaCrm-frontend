import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const bulkCalls = [];
const statusCalls = [];
const carryCalls = [];

vi.mock('../src/services/realtime.js', () => ({
  db: {},
  socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (r, cb) => {
    if (r.path === 'mpw/users') {
      cb({
        val: () => ({
          u1: { name: 'Ravi', role: 'designer', department: 'Design', active: true },
          u2: { name: 'Neha', role: 'sales', department: 'Sales', active: true },
        }),
      });
    } else {
      cb({ val: () => ({}) });
    }
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dailyTasksApi: {
      list: vi.fn(async () => ({
        tasks: [
          {
            id: 'dt1',
            date: '2026-12-10',
            title: 'Print flex banner',
            priority: 'urgent',
            deadlineDate: '2026-12-10',
            deadlineTime: '17:00',
            assignedTo: 'u1',
            assignedToName: 'Ravi',
            department: 'Design',
            status: 'pending',
            assignedAt: Date.now(),
          },
        ],
        previousPending: [
          {
            id: 'dt0',
            date: '2026-12-09',
            title: 'Old pending proof',
            priority: 'normal',
            deadlineDate: '2026-12-09',
            deadlineTime: '19:00',
            assignedTo: 'u1',
            assignedToName: 'Ravi',
            department: 'Design',
            status: 'on_hold',
            reason: 'Client approval awaited',
            expectedDate: '2026-12-10',
          },
        ],
      })),
      bulkAssign: vi.fn(async (body) => { bulkCalls.push(body); return { createdCount: 2, tasks: [] }; }),
      updateStatus: vi.fn(async (id, body) => { statusCalls.push({ id, body }); return { id, ...body }; }),
      feedback: vi.fn(async () => ({})),
      carryForward: vi.fn(async (body) => { carryCalls.push(body); return { carriedCount: 1 }; }),
      submitReport: vi.fn(async () => ({ id: 'dr1' })),
      dashboard: vi.fn(async () => ({
        summary: { period: 'daily', from: '2026-12-10', to: '2026-12-10', total: 2, completed: 1, inProgress: 0, pending: 1, onHold: 0, overdue: 0, completionPct: 50 },
        employees: [{ userId: 'u1', name: 'Ravi', department: 'Design', total: 2, completed: 1, pending: 1, onHold: 0, overdue: 0, completionPct: 50, totalMinutes: 45, avgRating: 4.5, reportSubmitted: true }],
        departments: [{ department: 'Design', total: 2, completed: 1, pending: 1, overdue: 0, completionPct: 50 }],
      })),
    },
  };
});

const { default: DailyTasksPage, parseTaskLines } = await import('../src/pages/DailyTasksPage.jsx');

beforeEach(() => {
  bulkCalls.length = 0;
  statusCalls.length = 0;
  carryCalls.length = 0;
});

describe('Daily Tasks Module', () => {
  it('parses pasted task lines cleanly', () => {
    const out = parseTaskLines('1. Call client\n- Check vinyl stock\n* [ ] Print cards\n\n2) Dispatch order');
    expect(out).toEqual(['Call client', 'Check vinyl stock', 'Print cards', 'Dispatch order']);
  });

  it('shows today tasks and previous pending tasks with carry forward', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    expect(screen.getByText('Old pending proof')).toBeTruthy();
    fireEvent.click(screen.getByText(/Carry Forward All to Today/));
    await waitFor(() => expect(carryCalls.length).toBe(1));
  });

  it('supports copy & paste bulk assignment to multiple employees', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    fireEvent.click(screen.getByText(/Assign Tasks \(Bulk/));
    const ta = screen.getByPlaceholderText(/Follow up with ABC/);
    fireEvent.change(ta, { target: { value: '1. Design brochure\n2. Send proof' } });
    fireEvent.click(screen.getByText(/Parse Lines into Task List/));
    fireEvent.click(screen.getByText('Select All'));
    fireEvent.click(screen.getByText('Assign Tasks & Notify'));
    await waitFor(() => expect(bulkCalls.length).toBe(1));
    expect(bulkCalls[0].tasks.map((t) => t.title)).toEqual(['Design brochure', 'Send proof']);
    expect(bulkCalls[0].assignees).toEqual(['u2', 'u1']);
  });

  it('renders management dashboard with employee and department metrics', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    fireEvent.click(screen.getByText(/Management Dashboard/));
    await waitFor(() => expect(screen.getByText(/Employee-wise Performance/)).toBeTruthy());
    expect(screen.getAllByText('50%').length).toBeGreaterThan(0);
  });
});
