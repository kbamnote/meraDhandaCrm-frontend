/**
 * The Daily Tasks views, the calendar and My Scoreboard.
 *
 * Management asked for All, Carry Forward, Completed, Balance, Cancelled and
 * Pending. They overlap: Balance is everything left, so a carried or a stuck
 * task is in it as well. What must hold is that nothing open can hide, and
 * that carrying a task never makes the day look bigger.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const { carryCalls, calendarCalls, scoreCalls } = vi.hoisted(() => ({ carryCalls: [], calendarCalls: [], scoreCalls: [] }));

const today = new Date().toISOString().slice(0, 10);

/* One of each kind, so every view has something to say. */
const yday = '2026-12-14';

const TASKS = [
  /* Carried in from an earlier day AND blocked: the case that started all
     of this, where the row said "Carried" and the tab said 0. */
  { id: 'c1', date: today, title: 'Fix the signboard mount', assignedTo: 'u1', status: 'pending', reason: 'Client away', carryCount: 1, originalDate: yday, carriedFromDate: yday },
  /* Carried, and going a good while longer. */
  { id: 'c2', date: today, title: 'Chase the vinyl supplier', assignedTo: 'u1', status: 'todo', carryCount: 3, originalDate: '2026-12-08', carriedFromDate: yday },
  /* The employee put this on their own list. */
  { id: 'm1', date: today, title: 'Tidied the plotter bay', assignedTo: 'u1', status: 'todo', selfAdded: true },

  { id: 't1', date: today, title: 'Print the flex banner', assignedTo: 'u1', status: 'todo', listId: 'L1', listTitle: 'Monday morning', listOrder: 0 },
  { id: 't2', date: today, title: 'Laminate the cards', assignedTo: 'u1', status: 'in_progress', listId: 'L1', listTitle: 'Monday morning', listOrder: 1 },
  { id: 't3', date: today, title: 'Cut the acrylic sheet', assignedTo: 'u1', status: 'pending', reason: 'Blade is blunt', listId: 'L1', listTitle: 'Monday morning', listOrder: 2 },
  { id: 't4', date: today, title: 'Order vinyl stock', assignedTo: 'u1', status: 'not_completed', reason: 'Supplier shut', listId: 'L1', listTitle: 'Monday morning', listOrder: 3 },
  { id: 't5', date: today, title: 'Deliver to ABC client', assignedTo: 'u1', status: 'completed', listId: 'L1', listTitle: 'Monday morning', listOrder: 4 },
  { id: 't6', date: today, title: 'Scrap the misprint', assignedTo: 'u1', status: 'cancelled', listId: 'L1', listTitle: 'Monday morning', listOrder: 5 },
];

const CARRIED = [
  { id: 'old1', date: '2026-12-01', title: 'Old signboard job', assignedTo: 'u1', status: 'pending', reason: 'Waiting on the client', carryCount: 2 },
];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (r, cb) => {
    cb({ val: () => (r.path === 'mpw/users' ? { u1: { name: 'Ravi', department: 'Production', role: 'staff', active: true } } : {}) });
    return () => {};
  },
  authSocket: () => {},
}));

let listResult = { tasks: TASKS, previousPending: CARRIED };
let listFails = false, listWait = null, listCalls = 0;

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    usersApi: { ...a.usersApi, list: vi.fn(async () => ({ users: [{ id: 'u1', name: 'Ravi', department: 'Production', active: true }] })) },
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async () => { listCalls += 1; if (listFails) throw new Error('timeout'); if (listWait) await listWait; return listResult; }),
      calendar: vi.fn(async (p) => { calendarCalls.push(p); return { days: { [today]: { all: 9, carried: 2, completed: 1, balance: 7, cancelled: 1, pending: 3 } } }; }),
      scoreboard: vi.fn(async (p) => { scoreCalls.push(p); return { all: 12, completed: 8, balance: 2, pending: 1, cancelled: 2, everCarried: 3, longestDays: 6, onTime: 6, timed: 8, minutes: 135, completionPct: 80, onTimePct: 75, avgRating: 4.5, passedToMe: 0 }; }),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
      carryForward: vi.fn(async (b) => { carryCalls.push(b); return { movedCount: 1 }; }),
      reportingGate: vi.fn(async () => ({ required: false })),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

const byId = (id) => TASKS.find((x) => x.id === id);
const countOf = (b) => Number(screen.getByTestId(`count-${b}`).textContent);
const open = (b) => fireEvent.click(screen.getByTestId(`bucket-${b}`));
const cardFor = (title) => screen.getByText(title).closest('.card');
const shown = () => document.body.textContent;

beforeEach(() => {
  carryCalls.length = 0; calendarCalls.length = 0; scoreCalls.length = 0;
  listResult = { tasks: TASKS, previousPending: CARRIED };
  listFails = false; listWait = null; listCalls = 0;
});

// All lists everything but the finished ones.
const ready = (n = 9) => waitFor(() => expect(countOf('all')).toBe(n));

describe('when the list does not arrive', () => {
  it('says so, never "no tasks", and Retry brings the list', async () => {
    listFails = true;
    renderScreen(DailyTasksPage);
    const box = await screen.findByTestId('tasks-failed');
    expect(screen.queryByTestId('bucket-empty')).toBeNull();
    expect(screen.getByTestId('count-all').textContent).toBe('–');
    listFails = false;
    fireEvent.click(within(box).getByRole('button'));
    await ready();
    expect(screen.queryByTestId('tasks-failed')).toBeNull();
  });

  it('asks for the calendar once, and only after the list is in', async () => {
    let arrive;
    listWait = new Promise((r) => { arrive = r; });
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(listCalls).toBe(1));
    expect(calendarCalls).toHaveLength(0);
    arrive();
    await ready();
    await waitFor(() => expect(calendarCalls).toHaveLength(1));
    await new Promise((r) => setTimeout(r, 150));
    expect(calendarCalls).toHaveLength(1);
  });
});

describe('the views', () => {
  it('counts each one without being asked to open it', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    expect(countOf('carried')).toBe(3);    // c1, c2 and the one still on its old date
    expect(countOf('completed')).toBe(1);
    expect(countOf('cancelled')).toBe(1);
    expect(countOf('pending')).toBe(3);    // blocked tasks only; legacy not-completed is separate
    expect(countOf('not_completed')).toBe(1);
    expect(countOf('balance')).toBe(8);
  });

  it('accounts for every task: cancelled and balance make up All, and completed stands alone', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    expect(countOf('cancelled') + countOf('balance')).toBe(countOf('all'));
    expect(countOf('completed')).toBe(1);
  });

  it('counts a task once, and not the copy the system closed for it', async () => {
    listResult = {
      tasks: [byId('t1'), { ...byId('c1') }, { ...byId('t6'), id: 'dup', cancelledAsDuplicateOf: 'x' }],
      previousPending: [{ ...byId('c1') }],
    };
    renderScreen(DailyTasksPage);
    await ready(2);
    expect(countOf('cancelled')).toBe(0);
  });

  it('opens on the whole day, with the oldest carried work first', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    expect(screen.getByTestId('bucket-all').getAttribute('aria-pressed')).toBe('true');
    open('carried');
    const body = shown();
    expect(body.indexOf('Old signboard job')).toBeLessThan(body.indexOf('Chase the vinyl supplier'));
    expect(body.indexOf('Chase the vinyl supplier')).toBeLessThan(body.indexOf('Fix the signboard mount'));
  });

  it('keeps carried and stuck work in Balance, where it can be found', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    open('balance');
    for (const title of ['Fix the signboard mount', 'Old signboard job', 'Cut the acrylic sheet', 'Tidied the plotter bay']) {
      expect(screen.getByText(title)).toBeTruthy();
    }
    expect(screen.queryByText('Deliver to ABC client')).toBeNull();
    expect(screen.queryByText('Scrap the misprint')).toBeNull();
  });

  it('lists finished work under Completed and nowhere else', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    for (const view of ['all', 'carried', 'in_progress', 'on_hold', 'not_completed', 'balance', 'cancelled', 'pending']) {
      open(view);
      expect(screen.queryByText('Deliver to ABC client')).toBeNull();
    }
    open('completed');
    expect(screen.getByText('Deliver to ABC client')).toBeTruthy();
    expect(screen.queryByText('Print the flex banner')).toBeNull();
  });

  it('says all is done, rather than that there was no work', async () => {
    listResult = { tasks: [byId('t5')], previousPending: [] };
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('completed')).toBe(1));
    expect(screen.getByTestId('bucket-empty').textContent).toMatch(/Completed section/);
  });

  it('treats finished work passed to me the same way', async () => {
    listResult = { tasks: [{ ...byId('t1'), passedToMe: true }, { ...byId('t5'), passedToMe: true }], previousPending: [] };
    renderScreen(DailyTasksPage);
    const box = () => screen.getByTestId('passed-to-me').textContent;
    await waitFor(() => expect(box()).toContain('Print the flex banner'));
    expect(box()).not.toContain('Deliver to ABC client');
    open('completed');
    expect(box()).toContain('Deliver to ABC client');
    expect(box()).not.toContain('Print the flex banner');
  });

  it('keeps finished and called-off work apart', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    open('completed');
    expect(screen.getByText('Deliver to ABC client')).toBeTruthy();
    expect(screen.queryByText('Scrap the misprint')).toBeNull();
    open('cancelled');
    expect(screen.getByText('Scrap the misprint')).toBeTruthy();
    expect(screen.queryByText('Deliver to ABC client')).toBeNull();
  });

  it('says for how many days each one has been carried', async ({ onTestFinished }) => {
    vi.setSystemTime(new Date('2026-12-15T12:00:00+05:30'));
    onTestFinished(() => vi.useRealTimers());
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(3));
    open('carried');
    // Seven days since the 8th, not the three times it was carried.
    expect(within(cardFor('Chase the vinyl supplier')).getByTestId('task-carried').textContent).toMatch(/7 (days|din)/);
    expect(within(cardFor('Fix the signboard mount')).getByTestId('task-carried').textContent).toMatch(/1 (day|din)/);
  });

  it('shows overdue badges only for open work past its deadline in India', async ({ onTestFinished }) => {
    vi.setSystemTime(new Date('2026-12-15T00:01:00+05:30'));
    onTestFinished(() => vi.useRealTimers());
    listResult = {
      tasks: [
        { ...byId('t1'), date: '2026-12-15', deadlineDate: '2026-12-15', deadlineTime: '00:00' },
        { ...byId('t2'), date: '2026-12-15', deadlineDate: '2026-12-15', deadlineTime: '00:01' },
        { ...byId('t5'), date: '2026-12-15', deadlineDate: '2026-12-13' },
        { ...byId('t6'), date: '2026-12-15', deadlineDate: '2026-12-13' },
      ],
      previousPending: [],
    };
    renderScreen(DailyTasksPage);
    await ready(3);
    open('completed');
    expect(screen.queryByText(/Overdue/)).toBeNull();
    open('all');
    expect(within(cardFor('Print the flex banner')).getByText(/Overdue/)).toBeTruthy();
    expect(screen.getAllByText(/Overdue/)).toHaveLength(1);
  });

  it('says in its own words that a view is empty', async () => {
    listResult = { tasks: [byId('t1'), byId('t5')], previousPending: [] };
    renderScreen(DailyTasksPage);
    await ready(1);
    open('carried');
    expect(screen.getByTestId('bucket-empty').textContent).toMatch(/carr/i);
  });

  it('says what "pending" means, because people read it as "not started"', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    open('pending');
    expect(screen.getByTestId('pending-help').textContent).toMatch(/blocked/i);
  });
});

describe('the list heading', () => {
  it('counts the whole list, not just the open view', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    open('pending');
    const grp = screen.getAllByTestId('task-list-group')[0];
    expect(within(grp).getByTestId('task-list-progress').textContent).toBe('1 of 6 done');
  });
});

describe('carrying work forward', () => {
  it('moves only the work still sitting on an older date', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    expect(screen.queryByTestId('carry-all')).toBeNull();
    open('carried');
    fireEvent.click(screen.getByTestId('carry-all'));
    await waitFor(() => expect(carryCalls.length).toBe(1));
    expect(carryCalls[0].taskIds).toEqual(['old1']);
  });

  it('does not offer it when everything carried is already on today', async () => {
    listResult = { tasks: TASKS, previousPending: [] };
    renderScreen(DailyTasksPage);
    await ready(8);
    open('carried');
    expect(screen.queryByTestId('carry-all')).toBeNull();
  });
});

describe('the calendar', () => {
  it('shows how much of each day is done, and follows the chosen view', async () => {
    renderScreen(DailyTasksPage);
    const cell = await screen.findByTestId(`cal-${today}`);
    await waitFor(() => expect(cell.textContent).toMatch(/1\/8$/));   // the cancelled one is not owed
    open('pending');
    await waitFor(() => expect(cell.textContent).toMatch(/3$/));
  });

  it('opens a day when it is picked', async () => {
    renderScreen(DailyTasksPage);
    await ready();
    const { dailyTasksApi } = await import('../src/services/api.js');
    const first = `${today.slice(0, 7)}-01`;
    fireEvent.click(screen.getByTestId(`cal-${first}`));
    await waitFor(() => expect(dailyTasksApi.list.mock.calls.at(-1)[0].date).toBe(first));
  });

  it('turns the month and asks for that month only', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(calendarCalls.length).toBeGreaterThan(0));
    fireEvent.click(screen.getByLabelText(/Previous month|Pichhla mahina/));
    const [y, m] = today.split('-').map(Number);
    const before = new Date(Date.UTC(y, m - 2, 1)).toISOString().slice(0, 7);
    await waitFor(() => expect(calendarCalls.at(-1)).toEqual({ month: before }));
  });
});

describe('My Scoreboard', () => {
  it('shows my own month, and lets a manager open somebody else\'s', async () => {
    renderScreen(DailyTasksPage);
    fireEvent.click(screen.getByText(/My Scoreboard/));
    await waitFor(() => expect(screen.getByTestId('score-completed').textContent).toMatch(/80%.*(8 of 10|10 mein se 8)/));
    expect(scoreCalls.at(-1).assignedTo).toBeUndefined();
    expect(screen.getByTestId('score-longest').textContent).toMatch(/6/);
    expect(screen.getByTestId('score-time').textContent).toMatch(/2h 15m/);
  });
});
