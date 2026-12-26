/**
 * The daily to-do flow the shop asked for.
 *
 *   admin assigns in bulk for a date
 *     → employee answers: Completed / In Progress / Pending / Not Completed
 *     → Pending and Not Completed must say why
 *     → anything unfinished is on tomorrow's list on its own
 *     → and the employee can add work nobody assigned
 *
 * The trap in this vocabulary, written down because it will bite: `pending`
 * means STARTED AND BLOCKED, not "not yet begun". An untouched task is
 * `todo`, which is not one of the four answers.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

/*
 * The day is split into tabs now, so a test has to say which pile it is
 * looking at. The page opens on the first one that has anything in it.
 */
const goTo = async (b) => {
  await waitFor(() => expect(screen.getByTestId(`bucket-${b}`)).toBeTruthy());
  fireEvent.click(screen.getByTestId(`bucket-${b}`));
};


const { statusCalls, mineCalls } = vi.hoisted(() => ({ statusCalls: [], mineCalls: [] }));

const TASKS = [
  {
    id: 't1', date: '2026-12-11', title: 'Print flex banner', priority: 'normal',
    deadlineDate: '2026-12-11', deadlineTime: '18:00',
    assignedTo: 'u1', assignedToName: 'Ravi', assignedByName: 'Meenaz',
    status: 'todo', assignedAt: Date.now(),
  },
  {
    // Pushed along three mornings already, with the reason it was blocked.
    id: 't2', date: '2026-12-11', title: 'Mount acrylic letters', priority: 'normal',
    deadlineDate: '2026-12-11', deadlineTime: '18:00',
    assignedTo: 'u1', assignedToName: 'Ravi',
    status: 'todo', reason: 'Waiting on the vinyl', carryCount: 3,
    originalDate: '2026-12-08', carriedFromDate: '2026-12-10',
  },
  {
    id: 't3', date: '2026-12-11', title: 'Fixed the plotter feed roller', priority: 'normal',
    deadlineDate: '2026-12-11', deadlineTime: '18:00',
    assignedTo: 'u1', assignedToName: 'Ravi',
    status: 'completed', selfAdded: true,
  },
];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    uploadApi: { upload: vi.fn(async () => ({ url: 'u' })) },
    dailyTasksApi: {
      ...actual.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: TASKS, previousPending: [] })),
      updateStatus: vi.fn(async (id, body) => { statusCalls.push({ id, body }); return { id, ...body }; }),
      addMine: vi.fn(async (body) => { mineCalls.push(body); return { id: 'new', ...body }; }),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

const cardFor = (title) => screen.getByText(title).closest('.card');
const openUpdate = (title) => {
  fireEvent.click(within(cardFor(title)).getByText('Update Progress'));
  return screen.getByText('Update Task Progress').closest('form');
};

beforeEach(() => { statusCalls.length = 0; mineCalls.length = 0; });

describe('answering a task', () => {
  it('offers separate pending and on-hold answers', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    const form = openUpdate('Print flex banner');
    const opts = [...within(form).getByTestId('task-status').options].map((o) => o.value);
    // 'todo' is shown only because this task is still at it; it is not an
    // answer anyone picks.
    expect(opts.filter((o) => o !== 'todo'))
      .toEqual(['completed', 'in_progress', 'pending', 'on_hold', 'not_completed']);
  });

  it('will not take Pending without a reason', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    const form = openUpdate('Print flex banner');
    fireEvent.change(within(form).getByTestId('task-status'), { target: { value: 'pending' } });
    fireEvent.change(within(form).getByLabelText('Dependency reason'), { target: { value: 'vendor' } });
    fireEvent.submit(form);
    expect(statusCalls).toHaveLength(0);
  });

  it('takes Pending once the reason is there, and does not demand a date', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    const form = openUpdate('Print flex banner');
    fireEvent.change(within(form).getByTestId('task-status'), { target: { value: 'pending' } });
    fireEvent.change(within(form).getByLabelText('Dependency reason'), { target: { value: 'vendor' } });
    fireEvent.change(within(form).getByTestId('task-reason'), { target: { value: 'Waiting on the vinyl' } });
    fireEvent.submit(form);
    // A blocked job often has no honest finish date; forcing one produces a
    // made-up date, which is worse than none.
    await waitFor(() => expect(statusCalls).toHaveLength(1));
    expect(statusCalls[0].body.status).toBe('pending');
    expect(statusCalls[0].body.reason).toBe('Waiting on the vinyl');
    expect(statusCalls[0].body.dependencyReason).toBe('vendor');
    expect(statusCalls[0].body.expectedDate).toBe('');
  });

  it('asks the same of Not Completed', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    const form = openUpdate('Print flex banner');
    fireEvent.change(within(form).getByTestId('task-status'), { target: { value: 'not_completed' } });
    fireEvent.change(within(form).getByLabelText('Dependency reason'), { target: { value: 'internal' } });
    fireEvent.submit(form);
    expect(statusCalls).toHaveLength(0);
    fireEvent.change(within(form).getByTestId('task-reason'), { target: { value: 'Machine down' } });
    fireEvent.submit(form);
    await waitFor(() => expect(statusCalls).toHaveLength(1));
  });

  it('lets Completed through with nothing to explain', async () => {
    renderScreen(DailyTasksPage);
    await goTo('balance');
    await waitFor(() => expect(screen.getByText('Print flex banner')).toBeTruthy());
    const form = openUpdate('Print flex banner');
    fireEvent.change(within(form).getByTestId('task-status'), { target: { value: 'completed' } });
    fireEvent.submit(form);
    await waitFor(() => expect(statusCalls).toHaveLength(1));
    expect(statusCalls[0].body.status).toBe('completed');
  });
});

describe('work that came from somewhere else', () => {
  it('says how many days a task has been pushed along', async ({ onTestFinished }) => {
    vi.setSystemTime(new Date('2026-12-15T12:00:00+05:30'));
    onTestFinished(() => vi.useRealTimers());
    renderScreen(DailyTasksPage);
    // It came from an earlier day, so it is in the carried pile.
    await goTo('carried');
    await waitFor(() => expect(screen.getByText('Mount acrylic letters')).toBeTruthy());
    const badge = within(cardFor('Mount acrylic letters')).getByTestId('task-carried');
    /*
     * Seven days, not three carries.
     *
     * This task was first asked for on the 8th and the carry-forward has
     * run three times since. The count answers "how many times did someone
     * press the button", which nobody is asking. The days answer "how long
     * has this been going", which is the question — and they only differ
     * like this because the carry-forward did not run every day.
     */
    expect(badge.textContent).toMatch(/7 (days|din)/);
    // And why it stalled, so nobody has to re-type it every morning.
    expect(within(cardFor('Mount acrylic letters')).getByText(/Waiting on the vinyl/)).toBeTruthy();
  });

  it('marks what the employee added themselves', async () => {
    renderScreen(DailyTasksPage);
    // Self-added and finished, so it is in the done pile.
    await goTo('completed');
    await waitFor(() => expect(screen.getByText('Fixed the plotter feed roller')).toBeTruthy());
    expect(within(cardFor('Fixed the plotter feed roller')).getByTestId('task-self')).toBeTruthy();
  });

  it('lets anyone add to their own day, not just a manager', async () => {
    // STAFF, deliberately: work nobody assigned still has to reach the list.
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('add-my-task')).toBeTruthy());
    fireEvent.click(screen.getByTestId('add-my-task'));
    fireEvent.change(await screen.findByTestId('my-task-title'), { target: { value: 'Served a walk-in order' } });
    fireEvent.click(screen.getByTestId('my-task-save'));
    await waitFor(() => expect(mineCalls).toHaveLength(1));
    expect(mineCalls[0].title).toBe('Served a walk-in order');
    // The server pins the assignee to the caller; the form never sends one.
    expect(mineCalls[0].assignedTo).toBeUndefined();
  });

  it('logs completed technical support through the self-assigned form', async () => {
    renderScreen(DailyTasksPage);
    fireEvent.click(await screen.findByTestId('add-my-task'));
    for (const [label, value] of [
      ['Work type', 'technical_support'],
      [/Work title/, 'Restore plotter output'],
      [/Project/, 'Shop signage'],
      [/Requesting department/, 'Production'],
      [/Work description/, 'Repaired the print queue'],
      [/Actual time spent/, '45'],
      ['Completion status', 'completed'],
    ]) {
      fireEvent.change(screen.getByLabelText(label), { target: { value } });
    }
    fireEvent.click(screen.getByTestId('my-task-save'));
    await waitFor(() => expect(mineCalls[0]).toMatchObject({
      workType: 'technical_support', title: 'Restore plotter output',
      description: 'Repaired the print queue', project: 'Shop signage',
      requestingDepartment: 'Production', actualMinutes: '45', status: 'completed',
    }));
  });
});
