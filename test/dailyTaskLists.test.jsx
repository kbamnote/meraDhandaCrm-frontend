/**
 * A day's work is a NAMED LIST, not ten loose tasks.
 *
 * The manager picks the date, names the list ("Today's Tasks — IT &
 * Development"), types the tasks one per line, and every person assigned
 * sees that one heading with those tasks under it. The tasks stay
 * individually answerable — the heading is a heading, not a unit of work.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const { bulkCalls } = vi.hoisted(() => ({ bulkCalls: [] }));

// Deliberately out of order, and one task with no listOrder at all, to pin
// down that the employee reads them as the manager wrote them.
let completedPrevious = [];
const TASKS = [
  { id: 'b', date: '2026-12-11', title: 'Prepare flex print layout', assignedTo: 'u1', status: 'todo', listId: 'L1', listTitle: "Today's Tasks — IT & Development", listOrder: 1, deadlineDate: '2026-12-11', deadlineTime: '18:00' },
  { id: 'self', date: '2026-12-11', title: 'Fixed the plotter feed roller', assignedTo: 'u1', status: 'completed', selfAdded: true, deadlineDate: '2026-12-11', deadlineTime: '18:00' },
  { id: 'c', date: '2026-12-11', title: 'Check stock for vinyl roll', assignedTo: 'u1', status: 'completed', listId: 'L1', listTitle: "Today's Tasks — IT & Development", listOrder: 2, deadlineDate: '2026-12-11', deadlineTime: '18:00' },
  { id: 'a', date: '2026-12-11', title: 'Follow up with ABC client', assignedTo: 'u1', status: 'todo', listId: 'L1', listTitle: "Today's Tasks — IT & Development", listOrder: 0, deadlineDate: '2026-12-11', deadlineTime: '18:00' },
  { id: 'x', date: '2026-12-11', title: 'Task from before lists existed', assignedTo: 'u1', status: 'todo', listId: 'L1', listTitle: "Today's Tasks — IT & Development", deadlineDate: '2026-12-11', deadlineTime: '18:00' },
];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (r, cb) => {
    const val = r.path === 'mpw/users'
      ? { u1: { name: 'Ravi', department: 'Production', role: 'staff', active: true } }
      : {};
    cb({ val: () => val });
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    uploadApi: { upload: vi.fn() },
    usersApi: { ...a.usersApi, list: vi.fn(async () => ({ users: [{ id: 'u1', name: 'Ravi', department: 'Production', active: true }] })) },
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: TASKS, previousPending: [], completedPrevious, ledger })),
      bulkAssign: vi.fn(async (body) => { bulkCalls.push(body); return { createdCount: body.tasks.length, tasks: [] }; }),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
    },
  };
});

const { default: DailyTasksPage, groupTasksByList } = await import('../src/pages/DailyTasksPage.jsx');

beforeEach(() => { bulkCalls.length = 0; completedPrevious = []; ledger = null; });
let ledger = null;

describe('grouping a day', () => {
  it('reads the tasks back in the order the manager typed them', () => {
    const [assigned] = groupTasksByList(TASKS);
    expect(assigned.tasks.map((t) => t.title)).toEqual([
      'Follow up with ABC client',
      'Prepare flex print layout',
      'Check stock for vinyl roll',
      // No listOrder, so it lands at the end rather than the front — a
      // null sorting as 0 would have put it first.
      'Task from before lists existed',
    ]);
  });

  it('keeps work with no list instead of dropping it, and puts it last', () => {
    const groups = groupTasksByList(TASKS);
    expect(groups).toHaveLength(2);
    expect(groups[1].listId).toBeNull();
    expect(groups[1].tasks.map((t) => t.id)).toEqual(['self']);
    // Nothing lost in the grouping.
    expect(groups.flatMap((g) => g.tasks)).toHaveLength(TASKS.length);
  });

  it('survives a day with no tasks at all', () => {
    expect(groupTasksByList([])).toEqual([]);
    expect(groupTasksByList(undefined)).toEqual([]);
  });
});

describe('what the employee sees', () => {
  it('heads the day with the list name and how much of it is done', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByText('Follow up with ABC client')).toBeTruthy());
    const groups = screen.getAllByTestId('task-list-group');
    expect(within(groups[0]).getByTestId('task-list-title').textContent)
      .toBe("Today's Tasks — IT & Development");
    /*
     * Four, not three.
     *
     * The to-do tab is showing three of this list's tasks and the fourth is
     * finished, sitting in the done pile. The heading is about the LIST, so
     * it counts the list: heading it "0 of 3" would be false about the work
     * and would read as if the finished one had been lost.
     */
    expect(within(groups[0]).getByTestId('task-list-progress').textContent).toBe('1 of 4 done');
  });

  it('keeps what the employee added themselves under its own heading', async () => {
    renderScreen(DailyTasksPage);
    // It is finished, so it is one tab over.
    await waitFor(() => expect(screen.getByTestId('bucket-completed')).toBeTruthy());
    fireEvent.click(screen.getByTestId('bucket-completed'));
    await waitFor(() => expect(screen.getByText('Fixed the plotter feed roller')).toBeTruthy());
    const groups = screen.getAllByTestId('task-list-group');
    expect(groups.some((g) => /Added by me/.test(within(g).getByTestId('task-list-title').textContent))).toBe(true);
  });
});

describe('what the manager fills in', () => {
  it('sends the list title with the batch, and shows the format on screen', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    fireEvent.click(await screen.findByText(/Assign Tasks/));

    // The format is shown, not merely described in a placeholder nobody
    // reads once they have started typing.
    expect(screen.getByTestId('format-example').textContent).toMatch(/1\. Follow up with ABC client/);

    fireEvent.change(screen.getByTestId('assign-list-title'), { target: { value: "Today's Tasks — IT & Development" } });
    fireEvent.change(screen.getByTestId('assign-paste'), {
      target: { value: '1. Follow up with ABC client\n2. Prepare flex print layout\n- Check stock for vinyl roll' },
    });
    fireEvent.click(screen.getByText(/Parse Lines into Task List/));

    await waitFor(() => expect(screen.getByDisplayValue('Follow up with ABC client')).toBeTruthy());
    fireEvent.click(await screen.findByText(/^Ravi/));
    fireEvent.click(screen.getByText("Assign Tasks & Notify"));

    await waitFor(() => expect(bulkCalls).toHaveLength(1));
    expect(bulkCalls[0].listTitle).toBe("Today's Tasks — IT & Development");
    // Three lines in, three tasks out, numbering and bullets stripped.
    expect(bulkCalls[0].tasks.map((t) => t.title)).toEqual([
      'Follow up with ABC client', 'Prepare flex print layout', 'Check stock for vinyl roll',
    ]);
  });
});


describe('compact task calendar', () => {
  it('can minimise and restore the calendar without hiding the task list', async () => {
    renderScreen(DailyTasksPage);
    await screen.findByTestId('task-calendar');
    fireEvent.click(screen.getByRole('button', { name: 'Minimise calendar' }));
    expect(screen.queryByTestId('task-calendar')).toBeNull();
    expect(screen.getByTestId('bucket-tabs')).toBeTruthy();
    fireEvent.click(screen.getByRole('button', { name: 'Show calendar' }));
    expect(screen.getByTestId('task-calendar')).toBeTruthy();
  });
});

it('hides the chart and the calendar separately, and no longer shows the six boxes', async () => {
  ledger = { date: '2026-12-20', cards: [{ totalWorkload: 5, assigned: 5, incomingCarry: 0, newlyAssigned: 5, completed: 2, pending: 1, closingBalance: 3, cancelled: 0, tasks: [] }] };
  const { container } = renderScreen(DailyTasksPage);
  await screen.findByTestId('task-chart');
  expect([...container.querySelectorAll('.daily-report-facts')].every((el) => el.closest('details'))).toBe(true);
  fireEvent.click(screen.getByRole('button', { name: 'Minimise calendar' }));
  expect(screen.queryByTestId('task-calendar')).toBeNull();
  expect(screen.getByTestId('task-chart')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Hide chart' }));
  expect(screen.queryByTestId('task-chart')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show calendar' }));
  expect(screen.getByTestId('task-calendar')).toBeTruthy();
  expect(screen.queryByTestId('task-chart')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'Show chart' }));
  expect(screen.getByTestId('task-chart')).toBeTruthy();
});

it('shows a carried task completed today in Completed instead of losing it', async () => {
  completedPrevious = [{ id: 'old-finished', date: '2026-12-10', assignedTo: 'u1', title: 'Carried work just completed', status: 'completed' }];
  renderScreen(DailyTasksPage);
  fireEvent.click(await screen.findByTestId('bucket-completed'));
  await screen.findByText('Carried work just completed');
  fireEvent.click(screen.getByTestId('bucket-all'));
  expect(screen.queryByText('Carried work just completed')).toBeNull();
  fireEvent.click(screen.getByTestId('bucket-completed'));
  expect(screen.getByText('Carried work just completed')).toBeTruthy();
  fireEvent.click(screen.getByTestId('bucket-carried'));
  expect(screen.queryByText('Carried work just completed')).toBeNull();
});
