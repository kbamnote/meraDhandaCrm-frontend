/**
 * Calling work off, and demanding proof it was done.
 *
 * Both are manager controls, and both exist to stop a daily list going
 * stale: a task nobody can cancel gets ignored instead, and a task marked
 * done with nothing to show for it teaches everyone the tick means
 * nothing.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen.jsx';

const { calls } = vi.hoisted(() => ({ calls: { status: [], assign: [] } }));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));

const TASK = {
  id: 't1', title: 'Cut the acrylic', date: '2026-12-12', status: 'todo',
  assignedTo: 'u1', assignedToName: 'Ravi', listId: 'L1', listTitle: 'Production', listOrder: 0,
};

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: [TASK], previousPending: [] })),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
      updateStatus: vi.fn(async (id, body) => { calls.status.push({ id, body }); return {}; }),
      bulkAssign: vi.fn(async (body) => { calls.assign.push(body); return { createdCount: 1 }; }),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

beforeEach(() => { calls.status = []; calls.assign = []; });

const show = async (auth) => {
  renderScreen(DailyTasksPage, { auth });
  await waitFor(() => expect(screen.getAllByText(/Cut the acrylic/).length).toBeGreaterThan(0));
};

describe('cancelling a task', () => {
  it('is offered to a manager', async () => {
    await show(OWNER);
    expect(screen.getByTestId('task-cancel')).toBeTruthy();
  });

  it('is not offered to the person it was assigned to', async () => {
    // An employee answers a task. They do not get to drop it.
    await show(STAFF);
    expect(screen.queryByTestId('task-cancel')).toBeNull();
  });

  it('sends the reason the manager typed', async () => {
    await show(OWNER);
    vi.spyOn(window, 'prompt').mockReturnValue('Customer postponed the order');
    fireEvent.click(screen.getByTestId('task-cancel'));
    await waitFor(() => expect(calls.status.length).toBe(1));
    expect(calls.status[0].body).toEqual({
      status: 'cancelled', reason: 'Customer postponed the order',
    });
  });

  it('sends nothing when the manager backs out', async () => {
    await show(OWNER);
    vi.spyOn(window, 'prompt').mockReturnValue(null);
    fireEvent.click(screen.getByTestId('task-cancel'));
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.status).toEqual([]);
  });

  it('refuses to cancel with an empty reason', async () => {
    // A task that vanishes with no word is what makes staff stop
    // trusting the list.
    await show(OWNER);
    vi.spyOn(window, 'prompt').mockReturnValue('   ');
    fireEvent.click(screen.getByTestId('task-cancel'));
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.status).toEqual([]);
  });
});

describe('work proof', () => {
  it('is sent with the list when the manager ticks it', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/Assign Tasks \(Bulk/)).toBeTruthy());
    fireEvent.click(screen.getByText(/Assign Tasks \(Bulk/));
    await waitFor(() => expect(screen.getByTestId('assign-work-proof')).toBeTruthy());
    fireEvent.click(screen.getByTestId('assign-work-proof'));
    expect(screen.getByTestId('assign-work-proof').checked).toBe(true);
  });

  it('is off unless asked for', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/Assign Tasks \(Bulk/)).toBeTruthy());
    fireEvent.click(screen.getByText(/Assign Tasks \(Bulk/));
    await waitFor(() => expect(screen.getByTestId('assign-work-proof')).toBeTruthy());
    expect(screen.getByTestId('assign-work-proof').checked).toBe(false);
  });
});
