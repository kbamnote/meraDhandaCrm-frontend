/**
 * Changing a task after it has gone out, and signing finished work off.
 *
 * Both are manager controls, and both exist because of the same problem:
 * a daily list nobody can correct, and a "completed" that only means the
 * employee said so, are two ways for the list to stop being believed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen.jsx';

const { calls } = vi.hoisted(() => ({ calls: { edit: [], review: [] } }));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));

const BASE = {
  id: 't1', title: 'Cut the acrylic', date: '2026-12-12',
  assignedTo: 'u2', assignedToName: 'Ravi', listId: 'L1', listTitle: 'Production', listOrder: 0,
  deadlineTime: '19:00', priority: 'normal',
};
let TASK = { ...BASE, status: 'todo' };

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: [TASK], previousPending: [] })),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
      edit: vi.fn(async (id, body) => { calls.edit.push({ id, body }); return { ...TASK, ...body }; }),
      review: vi.fn(async (id, body) => { calls.review.push({ id, body }); return TASK; }),
      periodDraft: vi.fn(async () => ({ period: 'week', from: '2026-12-06', to: '2026-12-12', draft: {}, submitted: null, taskCount: 0 })),
      periodReports: vi.fn(async () => ({ rows: [] })),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

beforeEach(() => { calls.edit = []; calls.review = []; TASK = { ...BASE, status: 'todo' }; });

// Finished work is listed only under Completed.
const openCompleted = () => {
  if (TASK.status === 'completed') screen.getAllByTestId('bucket-completed').forEach((b) => fireEvent.click(b));
};

// STAFF and OWNER share an id in the fixtures only by accident; be
// explicit, because the page filters a non-manager to their own tasks.
const showAsStaff = async () => {
  TASK = { ...TASK, assignedTo: STAFF.profile.id, assignedToName: "Test Owner" };
  renderScreen(DailyTasksPage, { auth: STAFF });
  openCompleted();
  await waitFor(() => expect(screen.getAllByText(/Cut the acrylic/).length).toBeGreaterThan(0));
};

const show = async (auth) => {
  renderScreen(DailyTasksPage, { auth });
  openCompleted();
  await waitFor(() => expect(screen.getAllByText(/Cut the acrylic/).length).toBeGreaterThan(0));
};

describe('editing a task', () => {
  it('is offered to a manager', async () => {
    await show(OWNER);
    expect(screen.getByTestId('task-edit')).toBeTruthy();
  });

  it('is not offered to the person it was assigned to', async () => {
    await showAsStaff();
    expect(screen.queryByTestId('task-edit')).toBeNull();
  });

  it('opens already filled in with what the task says', async () => {
    await show(OWNER);
    fireEvent.click(screen.getByTestId('task-edit'));
    await waitFor(() => expect(screen.getByTestId('edit-title')).toBeTruthy());
    expect(screen.getByTestId('edit-title').value).toBe('Cut the acrylic');
    expect(screen.getByTestId('edit-deadline-time').value).toBe('19:00');
  });

  it('sends the changed fields with the reason for the change', async () => {
    await show(OWNER);
    fireEvent.click(screen.getByTestId('task-edit'));
    await waitFor(() => expect(screen.getByTestId('edit-title')).toBeTruthy());
    fireEvent.change(screen.getByTestId('edit-title'), { target: { value: 'Cut 4x8 acrylic' } });
    fireEvent.change(screen.getByTestId('edit-note'), { target: { value: 'Customer changed the size' } });
    fireEvent.click(screen.getByTestId('edit-save'));
    await waitFor(() => expect(calls.edit.length).toBe(1));
    expect(calls.edit[0].body.title).toBe('Cut 4x8 acrylic');
    expect(calls.edit[0].body.note).toBe('Customer changed the size');
  });

  it('refuses to save an empty title', async () => {
    await show(OWNER);
    fireEvent.click(screen.getByTestId('task-edit'));
    await waitFor(() => expect(screen.getByTestId('edit-title')).toBeTruthy());
    fireEvent.change(screen.getByTestId('edit-title'), { target: { value: '   ' } });
    fireEvent.click(screen.getByTestId('edit-save'));
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.edit).toEqual([]);
  });

  it('shows what has already been changed, newest first', async () => {
    // A manager about to move a deadline for the third time should be able
    // to see that it has already moved twice.
    TASK = {
      ...BASE,
      status: 'todo',
      history: [
        { id: 'h1', at: 1000, byName: 'Abid', label: 'Deadline time', from: '17:00', to: '18:00' },
        { id: 'h2', at: 2000, byName: 'Abid', label: 'Deadline time', from: '18:00', to: '19:00' },
      ],
    };
    await show(OWNER);
    fireEvent.click(screen.getByTestId('task-edit'));
    await waitFor(() => expect(screen.getByTestId('edit-history')).toBeTruthy());
    const rows = screen.getByTestId('edit-history').textContent;
    expect(rows).toContain('18:00 → 19:00');
    expect(rows).toContain('17:00 → 18:00');
    expect(rows.indexOf('18:00 → 19:00')).toBeLessThan(rows.indexOf('17:00 → 18:00'));
  });

  it('warns that reassignment tells both people', async () => {
    await show(OWNER);
    fireEvent.click(screen.getByTestId('task-edit'));
    await waitFor(() => expect(screen.getByTestId('edit-assignee')).toBeTruthy());
    fireEvent.change(screen.getByTestId('edit-assignee'), { target: { value: 'u1' } });
    expect(screen.getByText(/both will be notified/i)).toBeTruthy();
  });

  it('marks a task that has been changed since it was assigned', async () => {
    TASK = { ...BASE, status: 'todo', history: [{ id: 'h1', at: 1, byName: 'Abid', label: 'Task', from: 'a', to: 'b' }] };
    await show(OWNER);
    expect(screen.getByTestId('task-edited')).toBeTruthy();
  });
});

describe('verifying finished work', () => {
  it('lets a staff lead review completed team work without management controls', async () => {
    const { dailyTasksApi } = await import('../src/services/api.js');
    const teamMembers = [{ id: 'u2', name: 'Ravi' }];
    dailyTasksApi.list.mockResolvedValueOnce({ tasks: [], previousPending: [], teamMembers });
    renderScreen(DailyTasksPage, { auth: STAFF });
    const teamTab = await screen.findByRole('button', { name: 'Team Tasks' });
    dailyTasksApi.list.mockResolvedValueOnce({ tasks: [{ ...BASE, status: 'completed' }], previousPending: [], teamMembers });
    fireEvent.click(teamTab);
    fireEvent.click(screen.getByTestId('bucket-completed'));
    expect(await screen.findByText('Cut the acrylic')).toBeTruthy();
    expect(dailyTasksApi.list).toHaveBeenLastCalledWith(expect.objectContaining({ scope: 'team' }));
    expect(screen.queryByTestId('task-edit')).toBeNull();
    expect(screen.queryByText('Update Progress')).toBeNull();
    fireEvent.click(screen.getByTestId('task-review'));
    fireEvent.click(screen.getByTestId('review-save'));
    await waitFor(() => expect(calls.review[0]).toEqual({ id: 't1', body: { decision: 'approved', note: '' } }));
  });

  it('is offered only once the task is completed', async () => {
    await show(OWNER);
    expect(screen.queryByTestId('task-review')).toBeNull();

    TASK = { ...BASE, status: 'completed' };
    await show(OWNER);
    expect(screen.getAllByTestId('task-review').length).toBeGreaterThan(0);
  });

  it('is not offered to the employee', async () => {
    TASK = { ...BASE, status: 'completed' };
    await showAsStaff();
    expect(screen.queryByTestId('task-review')).toBeNull();
  });

  it('approves with no note required', async () => {
    TASK = { ...BASE, status: 'completed' };
    await show(OWNER);
    fireEvent.click(screen.getAllByTestId('task-review')[0]);
    await waitFor(() => expect(screen.getByTestId('review-save')).toBeTruthy());
    fireEvent.click(screen.getByTestId('review-save'));
    await waitFor(() => expect(calls.review.length).toBe(1));
    expect(calls.review[0].body).toEqual({ decision: 'approved', note: '' });
  });

  it('will not send work back without saying what is wrong', async () => {
    // A reviewer who can reject work without saying why stops being
    // trusted within about a week.
    TASK = { ...BASE, status: 'completed' };
    await show(OWNER);
    fireEvent.click(screen.getAllByTestId('task-review')[0]);
    await waitFor(() => expect(screen.getByTestId('review-reopen')).toBeTruthy());
    fireEvent.click(screen.getByTestId('review-reopen'));
    fireEvent.click(screen.getByTestId('review-save'));
    await new Promise((r) => setTimeout(r, 10));
    expect(calls.review).toEqual([]);
  });

  it('sends it back with the note', async () => {
    TASK = { ...BASE, status: 'completed' };
    await show(OWNER);
    fireEvent.click(screen.getAllByTestId('task-review')[0]);
    await waitFor(() => expect(screen.getByTestId('review-reopen')).toBeTruthy());
    fireEvent.click(screen.getByTestId('review-reopen'));
    fireEvent.change(screen.getByTestId('review-note'), { target: { value: 'The cut is 2mm short' } });
    fireEvent.click(screen.getByTestId('review-save'));
    await waitFor(() => expect(calls.review.length).toBe(1));
    expect(calls.review[0].body).toEqual({ decision: 'reopened', note: 'The cut is 2mm short' });
  });

  it('shows an approved task as approved', async () => {
    TASK = { ...BASE, status: 'completed', reviewState: 'approved' };
    await show(OWNER);
    expect(screen.getAllByTestId('task-approved').length).toBeGreaterThan(0);
  });

  it('shows how many times work has been sent back', async () => {
    TASK = { ...BASE, status: 'in_progress', reopenCount: 2, reviewNote: 'Still short' };
    await show(OWNER);
    expect(screen.getByTestId('task-reopened').textContent).toContain('2');
  });
});

describe('adding to a list already on screen', () => {
  it('is offered to a manager on an open list', async () => {
    await show(OWNER);
    expect(screen.getByTestId('task-list-add')).toBeTruthy();
  });

  it('is not offered to staff', async () => {
    await showAsStaff();
    expect(screen.queryByTestId('task-list-add')).toBeNull();
  });

  it('joins the list it was opened from', async () => {
    // A second assignment would show up as a separate heading, so one
    // morning's work would read as two lists.
    await show(OWNER);
    fireEvent.click(screen.getByTestId('task-list-add'));
    await waitFor(() => expect(screen.getByTestId('addto-title')).toBeTruthy());
    // The heading appears on the list and again in the modal.
    expect(screen.getAllByText(/Production/).length).toBeGreaterThan(1);
  });
});
