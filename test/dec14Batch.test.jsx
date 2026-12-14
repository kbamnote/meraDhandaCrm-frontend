/**
 * The 14 December batch, on the screen: picking tasks to delete, the
 * extra dashboard ranges, and the admins-only group switch.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const deleted = [];
const dashCalls = [];
let confirmAnswer = true;

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

const TASKS = [
  { id: 't1', date: '2026-12-14', title: 'Print flex banner', status: 'todo', priority: 'urgent',
    assignedTo: 'u1', assignedToName: 'Ravi', subtasks: [], attachments: [] },
  { id: 't2', date: '2026-12-14', title: 'Cut vinyl', status: 'todo', priority: 'normal',
    assignedTo: 'u2', assignedToName: 'Sana', subtasks: [], attachments: [] },
];

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dailyTasksApi: {
      ...actual.dailyTasksApi,
      reportingGate: vi.fn(async () => ({ enabled: false, blocked: false })),
      list: vi.fn(async () => ({ tasks: TASKS, previousPending: [] })),
      dashboard: vi.fn(async (params) => {
        dashCalls.push(params);
        return { summary: {}, employees: [], departments: [] };
      }),
      bulkDelete: vi.fn(async (ids) => { deleted.push(ids); return { deleted: ids.length, missing: [] }; }),
      staff: vi.fn(async () => []),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

beforeEach(() => {
  deleted.length = 0; dashCalls.length = 0; confirmAnswer = true;
  vi.spyOn(window, 'confirm').mockImplementation(() => confirmAnswer);
});

describe('picking tasks to delete', () => {
  it('shows no delete bar until something is ticked', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    expect(screen.queryByTestId('bulk-bar')).toBeNull();
  });

  it('counts what is ticked', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('task-pick')[0]);
    await waitFor(() => expect(screen.getByTestId('bulk-count').textContent).toMatch(/1 selected/));
  });

  it('Select All takes the whole visible list', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('task-pick')[0]);
    await waitFor(() => expect(screen.getByTestId('bulk-select-all')).toBeTruthy());
    fireEvent.click(screen.getByTestId('bulk-select-all'));
    await waitFor(() => expect(screen.getByTestId('bulk-count').textContent).toMatch(/2 selected/));
  });

  it('sends the ticked ids and nothing else', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('task-pick')[1]);
    await waitFor(() => expect(screen.getByTestId('bulk-delete')).toBeTruthy());
    fireEvent.click(screen.getByTestId('bulk-delete'));
    await waitFor(() => expect(deleted.length).toBe(1));
    expect(deleted[0]).toEqual(['t2']);
  });

  it('deletes nothing when the confirmation is declined', async () => {
    // The one action that can empty somebody's whole day.
    confirmAnswer = false;
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('task-pick')[0]);
    await waitFor(() => expect(screen.getByTestId('bulk-delete')).toBeTruthy());
    fireEvent.click(screen.getByTestId('bulk-delete'));
    await new Promise((r) => setTimeout(r, 30));
    expect(deleted).toEqual([]);
  });

  it('names whose work it is in the confirmation', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('task-pick')[0]);
    await waitFor(() => expect(screen.getByTestId('bulk-delete')).toBeTruthy());
    fireEvent.click(screen.getByTestId('bulk-delete'));
    await waitFor(() => expect(window.confirm).toHaveBeenCalled());
    expect(window.confirm.mock.calls[0][0]).toMatch(/Ravi/);
  });

  it('clears the selection', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('task-pick').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('task-pick')[0]);
    await waitFor(() => expect(screen.getByTestId('bulk-clear')).toBeTruthy());
    fireEvent.click(screen.getByTestId('bulk-clear'));
    await waitFor(() => expect(screen.queryByTestId('bulk-bar')).toBeNull());
  });
});

describe('the dashboard ranges', () => {
  const openDash = async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/Management Dashboard/)).toBeTruthy());
    fireEvent.click(screen.getByText(/Management Dashboard/));
  };

  it('offers quarterly, yearly and custom alongside the old three', async () => {
    await openDash();
    await waitFor(() => expect(screen.getByTestId('period-quarterly')).toBeTruthy());
    ['daily', 'weekly', 'monthly', 'quarterly', 'yearly', 'custom']
      .forEach((p) => expect(screen.getByTestId(`period-${p}`)).toBeTruthy());
  });

  it('shows the two date boxes only for a custom range', async () => {
    // Two dead date boxes the rest of the time is just clutter.
    await openDash();
    await waitFor(() => expect(screen.getByTestId('period-custom')).toBeTruthy());
    expect(screen.queryByTestId('period-from')).toBeNull();
    fireEvent.click(screen.getByTestId('period-custom'));
    await waitFor(() => expect(screen.getByTestId('period-from')).toBeTruthy());
    expect(screen.getByTestId('period-to')).toBeTruthy();
  });

  it('sends both ends when they are filled in', async () => {
    await openDash();
    await waitFor(() => expect(screen.getByTestId('period-custom')).toBeTruthy());
    fireEvent.click(screen.getByTestId('period-custom'));
    await waitFor(() => expect(screen.getByTestId('period-from')).toBeTruthy());
    fireEvent.change(screen.getByTestId('period-from'), { target: { value: '2026-01-05' } });
    fireEvent.change(screen.getByTestId('period-to'), { target: { value: '2026-03-09' } });
    await waitFor(() => {
      const last = dashCalls[dashCalls.length - 1];
      expect(last.period).toBe('custom');
      expect(last.from).toBe('2026-01-05');
      expect(last.to).toBe('2026-03-09');
    });
  });

  it('asks the server again when the period changes', async () => {
    await openDash();
    await waitFor(() => expect(dashCalls.length).toBeGreaterThan(0));
    const before = dashCalls.length;
    fireEvent.click(screen.getByTestId('period-yearly'));
    await waitFor(() => expect(dashCalls.length).toBeGreaterThan(before));
    expect(dashCalls[dashCalls.length - 1].period).toBe('yearly');
  });
});

describe('the dashboard export row', () => {
  const openDash = async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/Management Dashboard/)).toBeTruthy());
    fireEvent.click(screen.getByText(/Management Dashboard/));
  };

  it('offers Excel, PDF and Print on the dashboard', async () => {
    await openDash();
    // Two rows — one under the department table, one under the employee table.
    await waitFor(() => expect(screen.getAllByTestId('report-excel').length).toBe(2));
    expect(screen.getAllByTestId('report-print').length).toBe(2);
  });

  it('disables the buttons when there is nothing to export', async () => {
    // A spreadsheet with only headers looks like the data was lost.
    await openDash();
    await waitFor(() => expect(screen.getAllByTestId('report-excel').length).toBe(2));
    screen.getAllByTestId('report-excel').forEach((b) => expect(b.disabled).toBe(true));
  });
});
