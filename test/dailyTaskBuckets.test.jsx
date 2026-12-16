/**
 * The day, split four ways.
 *
 * The screen used to be one long list with a status dropdown over it. The
 * dropdown went back to the server on every change, so a manager could not
 * see how many tasks were stuck without first asking for only the stuck
 * ones — and then the rest of the day was gone from the screen.
 *
 * What these tests pin down is the part that is easy to get wrong: a tab
 * strip that hides work is worse than the long list it replaced.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const { carryCalls } = vi.hoisted(() => ({ carryCalls: [] }));

const today = new Date().toISOString().slice(0, 10);

/* One of each kind, so every tab has something to say. */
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

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    usersApi: { ...a.usersApi, list: vi.fn(async () => ({ users: [{ id: 'u1', name: 'Ravi', department: 'Production', active: true }] })) },
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async () => listResult),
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
  carryCalls.length = 0;
  listResult = { tasks: TASKS, previousPending: CARRIED };
});

describe('the four piles', () => {
  it('counts each pile without being asked to open it', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('todo')).toBe(2));
    // The whole point of the change: you can read what is carried, stuck
    // and self-added WITHOUT opening any of them.
    expect(countOf('carried')).toBe(3);   // c1, c2 and the stranded one
    expect(countOf('pending')).toBe(2);
    expect(countOf('mine')).toBe(1);
    expect(countOf('done')).toBe(2);
  });

  it('puts work from an earlier day in the carried pile, whatever its status', async () => {
    /*
     * The bug this replaces: four rows badged "Carried" while the Carried
     * tab read 0, because it was counting work STRANDED on an old date and
     * the carry-forward had already moved all of it to today.
     */
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(3));
    open('carried');
    await waitFor(() => expect(shown()).toMatch(/Fix the signboard mount/));
    expect(shown()).toMatch(/Chase the vinyl supplier/);
    // And it is NOT left behind in the pile its status would suggest.
    open('pending');
    await waitFor(() => expect(shown()).not.toMatch(/Fix the signboard mount/));
  });

  it('puts the oldest carried work at the top', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(3));
    open('carried');
    await waitFor(() => expect(shown()).toMatch(/Chase the vinyl supplier/));
    const body = shown();
    // Old signboard job (1 Dec) before Chase (8 Dec) before Fix (14 Dec).
    expect(body.indexOf('Old signboard job')).toBeLessThan(body.indexOf('Chase the vinyl supplier'));
    expect(body.indexOf('Chase the vinyl supplier')).toBeLessThan(body.indexOf('Fix the signboard mount'));
  });

  it('says how long each one has been going, in days', async ({ onTestFinished }) => {
    vi.setSystemTime(new Date('2026-12-15T12:00:00+05:30'));
    onTestFinished(() => vi.useRealTimers());
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(3));
    open('carried');
    await waitFor(() => expect(shown()).toMatch(/Chase the vinyl supplier/));
    // Seven days since the 8th — not the three times it was carried.
    expect(within(cardFor('Chase the vinyl supplier')).getByTestId('task-carried').textContent)
      .toMatch(/7 days old/);
    // One day reads as a phrase, because "1 days old" is not English.
    expect(within(cardFor('Fix the signboard mount')).getByTestId('task-carried').textContent)
      .toMatch(/since yesterday/);
  });

  it('shows overdue badges only for open work past its deadline in India', async ({ onTestFinished }) => {
    vi.setSystemTime(new Date('2026-12-15T00:01:00+05:30'));
    onTestFinished(() => vi.useRealTimers());
    listResult = {
      tasks: [
        { ...byId('t1'), deadlineDate: '2026-12-15', deadlineTime: '00:00' },
        { ...byId('t2'), deadlineDate: '2026-12-15', deadlineTime: '00:01' },
        { ...byId('t5'), deadlineDate: '2026-12-13' },
        { ...byId('t6'), deadlineDate: '2026-12-13' },
      ],
      previousPending: [],
    };
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('todo')).toBe(2));
    open('todo');
    expect(within(cardFor('Print the flex banner')).getByText(/Overdue/)).toBeTruthy();
    expect(within(cardFor('Laminate the cards')).queryByText(/Overdue/)).toBeNull();
    open('done');
    expect(screen.getByText('Scrap the misprint')).toBeTruthy();
    expect(screen.queryByText(/Overdue/)).toBeNull();
  });

  it('gives work the employee added themselves its own pile', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('mine')).toBe(1));
    open('mine');
    await waitFor(() => expect(shown()).toMatch(/Tidied the plotter bay/));
    // Not also sitting in to-do, where it would be lost among the rest.
    open('todo');
    await waitFor(() => expect(shown()).not.toMatch(/Tidied the plotter bay/));
  });

  it('sorts each task into exactly one pile', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('todo')).toBe(2));
    const total = ['carried', 'todo', 'pending', 'mine', 'done'].reduce((n, b) => n + countOf(b), 0);
    expect(total).toBe(TASKS.length + CARRIED.length);
  });

  it('puts started-and-blocked work with work that did not happen', async () => {
    // Both answers mean "it did not get done, and here is why", and both
    // are what a manager needs to read. Splitting them would bury one.
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('pending')).toBe(2));
    open('pending');
    await waitFor(() => expect(shown()).toMatch(/Cut the acrylic sheet/));
    expect(shown()).toMatch(/Order vinyl stock/);
  });

  it('shows one pile at a time', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('todo')).toBe(2));
    open('todo');
    await waitFor(() => expect(shown()).toMatch(/Print the flex banner/));
    expect(shown()).not.toMatch(/Deliver to ABC client/);
    open('done');
    await waitFor(() => expect(shown()).toMatch(/Deliver to ABC client/));
    expect(shown()).not.toMatch(/Print the flex banner/);
  });
});

describe('where the screen opens', () => {
  it('opens on work carried over, because it is already late', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-carried').getAttribute('aria-pressed')).toBe('true'));
    expect(shown()).toMatch(/Old signboard job/);
  });

  it('opens on the to-do pile when nothing was carried over', async () => {
    listResult = { tasks: TASKS, previousPending: [] };
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-todo').getAttribute('aria-pressed')).toBe('true'));
  });

  it('opens on a pile that has something, not an empty one', async () => {
    /*
     * A day whose work is all finished must not open on an empty "To do"
     * reading "Nothing left to start" — that is indistinguishable from the
     * page having failed to load.
     */
    listResult = { tasks: [byId('t5')], previousPending: [] };   // the finished one
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-done').getAttribute('aria-pressed')).toBe('true'));
    expect(shown()).toMatch(/Deliver to ABC client/);
  });

  it('keeps the tab the person picked, even mid-load', async () => {
    // The tabs are on screen before the data is, so a click can land
    // first. It must not be undone when the day finally arrives.
    renderScreen(DailyTasksPage);
    open('done');
    await waitFor(() => expect(shown()).toMatch(/Deliver to ABC client/));
    expect(screen.getByTestId('bucket-done').getAttribute('aria-pressed')).toBe('true');
  });
});

describe('what each pile says when it is empty', () => {
  it('says so in its own words rather than "no tasks"', async () => {
    // Nothing carried at all: no stranded rows, and nothing from an
    // earlier day among today's.
    listResult = { tasks: [byId('t1'), byId('t5')], previousPending: [] };
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(0));
    open('carried');
    await waitFor(() => expect(screen.getByTestId('bucket-empty')).toBeTruthy());
    expect(screen.getByTestId('bucket-empty').textContent).toMatch(/carried over/i);
  });
});

describe('the list heading', () => {
  it('counts the whole list, not just the open tab', async () => {
    /*
     * "Monday morning" has six tasks. One is finished; the sixth was
     * called off, which is not the same as finished and is not counted as
     * done. The to-do tab shows two of the six.
     *
     * Heading it "0 of 2 done" would be false about the list and would
     * read as if four tasks had gone missing.
     */
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('todo')).toBe(2));
    open('todo');
    await waitFor(() => expect(shown()).toMatch(/Print the flex banner/));
    const grp = screen.getAllByTestId('task-list-group')[0];
    expect(within(grp).getByTestId('task-list-progress').textContent).toBe('1 of 6 done');
  });
});

describe('carrying work forward', () => {
  it('moves only the work still sitting on an older date', async () => {
    /*
     * The carried pile mixes two things: rows still stranded on an old
     * date, and rows already moved to today that merely say where they
     * came from. Only the first kind has anywhere to go — asking the
     * server to carry today's work to today is a no-op at best.
     */
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(3));
    fireEvent.click(screen.getByTestId('carry-all'));
    await waitFor(() => expect(carryCalls.length).toBe(1));
    expect(carryCalls[0].taskIds).toEqual(['old1']);
  });

  it('does not offer it when everything carried is already on today', async () => {
    listResult = { tasks: TASKS, previousPending: [] };
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('carried')).toBe(2));
    expect(screen.queryByTestId('carry-all')).toBeNull();
  });

  it('does not offer it on the other tabs', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('carry-all')).toBeTruthy());
    open('todo');
    await waitFor(() => expect(screen.queryByTestId('carry-all')).toBeNull());
  });
});

describe('the word "pending"', () => {
  it('says what it means, because people read it as "not started"', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(countOf('pending')).toBe(2));
    open('pending');
    await waitFor(() => expect(screen.getByTestId('pending-help')).toBeTruthy());
    expect(screen.getByTestId('pending-help').textContent).toMatch(/blocked/i);
  });
});
