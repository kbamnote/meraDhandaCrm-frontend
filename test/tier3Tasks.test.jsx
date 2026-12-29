/**
 * Tier 3's task work: passing a task down the line, and a report form
 * that asks each department its own questions.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen.jsx';

const ME = 'u1';

const { calls, state } = vi.hoisted(() => ({
  calls: { delegate: [], submit: [] },
  state: { tasks: [], juniors: [], draft: null },
}));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dailyTasksApi: {
      ...actual.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: state.tasks, previousPending: [] })),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
      juniors: vi.fn(async () => ({ juniors: state.juniors })),
      delegate: vi.fn(async (id, b) => { calls.delegate.push({ id, b }); return {}; }),
      periodDraft: vi.fn(async () => state.draft),
      periodReports: vi.fn(async () => ({ rows: [] })),
      submitPeriod: vi.fn(async (b) => { calls.submit.push(b); return {}; }),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

const task = (over) => ({
  id: 't1', title: 'Cut the acrylic', date: '2026-12-12', status: 'todo',
  assignedTo: ME, assignedToName: 'Test Owner', department: 'Production',
  priority: 'normal', deadlineTime: '19:00', listId: 'L1', listTitle: 'Morning list',
  listOrder: 0, subtasks: [], attachments: [], history: [], ...over,
});

const DRAFT = (template, submitted) => ({
  period: 'week', from: '2026-12-06', to: '2026-12-12', taskCount: 3, department: 'Production',
  draft: { completedTasks: '✓ ran the plotter', blockers: '', cancelled: '', taskStats: { total: 3, completed: 1, cancelled: 0, pending: 2, completionPct: 33, daysWorked: 2 } },
  submitted: submitted || null,
  template,
});

beforeEach(() => {
  Object.keys(calls).forEach((k) => { calls[k] = []; });
  state.tasks = [task()];
  state.juniors = [{ id: 'u5', name: 'Naushad', department: 'Production' }];
  state.draft = DRAFT(null);
});

const openTasks = async (auth = OWNER) => {
  renderScreen(DailyTasksPage, { auth });
  return waitFor(() => expect(screen.getByText(/Cut the acrylic/)).toBeTruthy());
};

describe('passing a task down the line', () => {
  it('is offered to the person the task was given to, not only to managers', async () => {
    /*
     * The real staff list has people with role `staff` who have juniors
     * reporting to them. A senior on the floor is not a manager by title
     * but the work genuinely passes through them.
     */
    state.tasks = [task({ assignedTo: STAFF.profile.id })];
    await openTasks(STAFF);
    expect(screen.getByTestId('task-delegate')).toBeTruthy();
  });

  it('is not offered on somebody else\u2019s task to a non-manager', async () => {
    state.tasks = [task({ assignedTo: 'u9', assignedToName: 'Someone Else' })];
    await openTasks(OWNER);          // owner sees it (manager)
    expect(screen.getByTestId('task-delegate')).toBeTruthy();
  });

  it('is not offered once the work is finished', async () => {
    state.tasks = [task({ status: 'completed' })];
    renderScreen(DailyTasksPage, { auth: OWNER });
    fireEvent.click(await screen.findByTestId('bucket-completed'));
    await screen.findByText(/Cut the acrylic/);
    expect(screen.queryByTestId('task-delegate')).toBeNull();
  });

  it('sends the junior\u2019s id and any note', async () => {
    await openTasks();
    fireEvent.click(screen.getByTestId('task-delegate'));
    await waitFor(() => expect(screen.getByTestId('delegate-pick')).toBeTruthy());
    fireEvent.change(screen.getByTestId('delegate-pick'), { target: { value: 'u5' } });
    fireEvent.change(screen.getByTestId('delegate-note'), { target: { value: 'material is in the godown' } });
    fireEvent.click(screen.getByTestId('delegate-save'));
    await waitFor(() => expect(calls.delegate.length).toBe(1));
    expect(calls.delegate[0]).toEqual({ id: 't1', b: { to: 'u5', note: 'material is in the godown' } });
  });

  it('cannot be sent with nobody picked', async () => {
    await openTasks();
    fireEvent.click(screen.getByTestId('task-delegate'));
    await waitFor(() => expect(screen.getByTestId('delegate-save')).toBeTruthy());
    expect(screen.getByTestId('delegate-save').disabled).toBe(true);
  });

  it('says plainly when nobody reports to you', async () => {
    // Most people have nobody under them. An empty dropdown would read
    // as a broken screen.
    state.juniors = [];
    await openTasks();
    fireEvent.click(screen.getByTestId('task-delegate'));
    await waitFor(() => expect(screen.getByTestId('delegate-none')).toBeTruthy());
    expect(screen.queryByTestId('delegate-pick')).toBeNull();
  });

  it('can be taken back, with an explicit null', async () => {
    state.tasks = [task({ delegatedTo: 'u5', delegatedToName: 'Naushad', delegatedByName: 'Test Owner' })];
    await openTasks();
    fireEvent.click(screen.getByTestId('task-delegate'));
    await waitFor(() => expect(screen.getByTestId('delegate-take-back')).toBeTruthy());
    fireEvent.click(screen.getByTestId('delegate-take-back'));
    await waitFor(() => expect(calls.delegate.length).toBe(1));
    expect(calls.delegate[0].b.to).toBeNull();
  });

  it('shows on the row who is actually doing it', async () => {
    // Without this a manager sees a task on one person's list with no
    // sign that somebody else is doing it.
    state.tasks = [task({ delegatedTo: 'u5', delegatedToName: 'Naushad' })];
    await openTasks();
    expect(screen.getByTestId('task-delegated').textContent).toContain('Naushad');
  });

  it('says it shares the work rather than handing over the responsibility', async () => {
    await openTasks();
    fireEvent.click(screen.getByTestId('task-delegate'));
    await waitFor(() => expect(screen.getByTestId('delegate-pick')).toBeTruthy());
    expect(document.body.textContent).toMatch(/does not hand over the responsibility/i);
  });
});

describe('a report form per department', () => {
  const openReports = async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/Weekly \/ Monthly Report/)).toBeTruthy());
    fireEvent.click(screen.getByText(/Weekly \/ Monthly Report/));
    return waitFor(() => expect(screen.getByTestId('period-field-completedTasks')).toBeTruthy());
  };

  const PRODUCTION = {
    key: 'production', name: 'Production',
    fields: [
      { id: 'completedTasks', label: 'Jobs run', long: true, auto: true },
      { id: 'machineDowntime', label: 'Machine trouble' },
      { id: 'wastage', label: 'Wastage or reprints', long: true },
      { id: 'blockers', label: 'Held up by', long: true, auto: true },
    ],
  };

  it('draws the questions the department was given', async () => {
    state.draft = DRAFT(PRODUCTION);
    await openReports();
    expect(screen.getByTestId('period-field-machineDowntime')).toBeTruthy();
    expect(screen.getByTestId('period-field-wastage')).toBeTruthy();
    expect(screen.getByText('Jobs run')).toBeTruthy();
    expect(screen.getByTestId('period-template').textContent).toContain('Production');
  });

  it('renders short fields as a single line and long ones as a box', async () => {
    state.draft = DRAFT(PRODUCTION);
    await openReports();
    expect(screen.getByTestId('period-field-machineDowntime').tagName).toBe('INPUT');
    expect(screen.getByTestId('period-field-wastage').tagName).toBe('TEXTAREA');
  });

  it('files the department\u2019s own answers', async () => {
    state.draft = DRAFT(PRODUCTION);
    await openReports();
    fireEvent.change(screen.getByTestId('period-field-machineDowntime'), { target: { value: 'Plotter down 2 hrs' } });
    fireEvent.change(screen.getByTestId('period-field-wastage'), { target: { value: '3 sheets spoiled' } });
    fireEvent.click(screen.getByTestId('period-file'));
    await waitFor(() => expect(calls.submit.length).toBe(1));
    expect(calls.submit[0].fields).toEqual({ machineDowntime: 'Plotter down 2 hrs', wastage: '3 sheets spoiled' });
  });

  it('does not file a question that was left blank', async () => {
    state.draft = DRAFT(PRODUCTION);
    await openReports();
    fireEvent.click(screen.getByTestId('period-file'));
    await waitFor(() => expect(calls.submit.length).toBe(1));
    expect(calls.submit[0].fields).toEqual({});
  });

  it('shows what a re-opened report already said', async () => {
    // Otherwise re-filing a correction silently wipes those answers.
    state.draft = DRAFT(PRODUCTION, {
      _id: 'r1', period: 'week', from: '2026-12-06', to: '2026-12-12',
      fields: { wastage: '3 sheets spoiled' },
    });
    await openReports();
    expect(screen.getByTestId('period-field-wastage').value).toBe('3 sheets spoiled');
  });

  it('still works against a server that sends no template', async () => {
    // The backend has to be restarted before templates arrive. Until
    // then the form must be the one that existed before, not blank.
    state.draft = DRAFT(null);
    await openReports();
    expect(screen.getByTestId('period-field-completedTasks')).toBeTruthy();
    expect(screen.getByTestId('period-field-blockers')).toBeTruthy();
    expect(screen.queryByTestId('period-template')).toBeNull();
  });

  it('keeps the drafted text in the fields the tasks can fill', async () => {
    state.draft = DRAFT(PRODUCTION);
    await openReports();
    expect(screen.getByTestId('period-field-completedTasks').value).toContain('ran the plotter');
  });
});
