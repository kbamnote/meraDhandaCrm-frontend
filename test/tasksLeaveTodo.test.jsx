/**
 * An admin's own to-do list, photos only where asked, the assign date, leave
 * beside the names, the full report, and the leave-return answer.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { act, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { OWNER, STAFF, renderScreen } from './renderScreen.jsx';

const h = vi.hoisted(() => ({ bulk: [], todos: [], added: [], answers: [], sheets: [], leave: null, people: {}, listeners: {} }));
const today = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const task = (o) => ({ id: 't1', date: today, title: 'Print banner', priority: 'normal', deadlineDate: today, deadlineTime: '23:59',
  assignedTo: 'u1', assignedToName: 'Ravi', status: 'todo', ...o });
const TASKS = [task(), task({ id: 't2', title: 'Fit the board', workProofRequired: true }),
  task({ id: 't3', title: 'Old board', attachments: [{ url: 'http://x/old.png', name: 'old.png' }] })];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, ref: (_d, p) => ({ path: p }), authSocket: () => {},
  socket: { on: (e, f) => { (h.listeners[e] ||= new Set()).add(f); }, off: (e, f) => { h.listeners[e]?.delete(f); }, emit() {} },
  onValue: (r, cb) => {
    cb({ val: () => (/users/.test(r.path) ? { s1: { name: 'Asha', role: 'designer', active: true }, s2: { name: 'Bilal', role: 'operator', active: true } } : {}) });
    return () => {};
  },
}));
vi.mock('../src/components/common/reportExport.jsx', async () => ({
  ...(await vi.importActual('../src/components/common/reportExport.jsx')),
  downloadExcel: vi.fn(async (name, grid) => { h.sheets.push({ name, grid }); }),
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dailyTasksApi: {
      ...actual.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: TASKS, previousPending: [] })),
      reportCards: vi.fn(async () => ({ date: today, cards: [{ userId: 'u1', tasks: TASKS }] })),
      bulkAssign: vi.fn(async (b) => { h.bulk.push(b); return { created: 1, tasks: [] }; }),
      availability: vi.fn(async () => ({ date: today, people: h.people })),
      dashboard: vi.fn(async () => ({ from: today, to: today, summary: { from: today, to: today }, employees: [], departments: [] })),
    },
    todosApi: {
      list: vi.fn(async () => ({ todos: h.todos })),
      add: vi.fn(async (b) => { h.added.push(b); return {}; }),
      update: vi.fn(async () => ({})), remove: vi.fn(async () => ({})), clearDone: vi.fn(async () => ({})),
    },
    meApi: {
      ...actual.meApi,
      leaveReturn: vi.fn(async () => ({ leave: h.leave })),
      answerLeaveReturn: vi.fn(async (id, b) => { h.answers.push({ id, ...b }); return {}; }),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');
const { default: LeaveReturnBanner } = await import('../src/components/common/LeaveReturnBanner.jsx');
const { todosApi, dailyTasksApi } = await import('../src/services/api.js');
const { reportGrid, gridCsv } = await import('../src/components/tasks/taskReport.js');
const { currentShift, shopDate } = await import('../src/utils/attendanceShift.js');

beforeEach(() => {
  h.bulk.length = 0; h.added.length = 0; h.answers.length = 0; h.sheets.length = 0;
  h.todos = []; h.leave = null; h.people = {};
  localStorage.setItem('mpw_lang', 'en');
  vi.clearAllMocks();
});
const tab = (name) => fireEvent.click(screen.getByRole('button', { name }));

describe('my to-do list', () => {
  it('is offered to an admin and not to staff', async () => {
    renderScreen(DailyTasksPage, { auth: STAFF });
    await waitFor(() => expect(dailyTasksApi.list).toHaveBeenCalled());
    expect(screen.queryByText(/^(My To-Do|Meri To-Do)$/)).toBeNull();
    expect(todosApi.list).not.toHaveBeenCalled();
  });

  it('adds one line per thing to do, and refreshes when changed on another screen', async () => {
    renderScreen(DailyTasksPage, { auth: OWNER });
    tab(/^(My To-Do|Meri To-Do)$/);
    const box = await screen.findByTestId('my-todo');
    fireEvent.change(within(box).getByRole('textbox'), { target: { value: '1. Call the bank\n- Pay rent\n\n' } });
    fireEvent.submit(box.querySelector('form'));
    await waitFor(() => expect(h.added).toEqual([{ titles: ['Call the bank', 'Pay rent'], dueDate: undefined, urgent: false }]));
    h.todos = [{ id: 'a', title: 'Call the bank', done: false }];
    await act(async () => { h.listeners['todos:change'].forEach((f) => f({})); });
    expect(await screen.findByText('Call the bank')).toBeTruthy();
  });
});

describe('photos', () => {
  it.each([['Print banner', false, false], ['Fit the board', true, false], ['Old board', false, true]])('%s', async (title, upload, shows) => {
    renderScreen(DailyTasksPage);
    await waitFor(() => screen.getByTestId('bucket-balance'));
    fireEvent.click(screen.getByTestId('bucket-balance'));
    fireEvent.click(within((await screen.findByText(title)).closest('.card')).getByText('Update Progress'));
    const form = (await screen.findByText('Update Task Progress')).closest('form');
    expect(!!form.querySelector('input[type="file"]')).toBe(upload);
    expect(!!within(form).queryByText(/old\.png/)).toBe(shows);
  });
});

describe('assigning', () => {
  const open = async () => {
    fireEvent.click(await screen.findByText(/Assign Tasks \(Bulk/));
    return screen.findByTestId('assign-date');
  };

  it('starts on today even when the list was showing another day', async () => {
    renderScreen(DailyTasksPage);
    const day = document.querySelector('input[type="date"]');
    if (day) fireEvent.change(day, { target: { value: '2026-01-05' } });
    expect((await open()).value).toBe(today);
  });

  it('asks for a photo task by task, shows leave, and checks before giving work to someone away', async () => {
    h.people = { s1: { state: 'leave', from: today, to: today, returnsOn: '2099-01-02', response: null },
      s2: { state: 'returning', from: '2026-01-01', to: '2026-01-01', returnsOn: today, response: { status: 'accepted' } } };
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(DailyTasksPage);
    await open();
    await waitFor(() => expect(screen.getAllByTestId('leave-badge').length).toBe(4));
    const area = screen.getByTestId('assign-date').closest('form').querySelector('textarea');
    fireEvent.change(area, { target: { value: 'Print flex\nTake site photo' } });
    const parse = screen.queryByRole('button', { name: /parse/i });
    if (parse) fireEvent.click(parse);
    await waitFor(() => expect(screen.getAllByTestId('row-photo').length).toBeGreaterThan(1));
    fireEvent.click(screen.getAllByTestId('row-photo')[1]);
    fireEvent.click(screen.getAllByText('Asha').at(-1));
    const form = screen.getByTestId('assign-date').closest('form');
    fireEvent.submit(form);
    expect(confirm).toHaveBeenCalledOnce();
    expect(h.bulk.length).toBe(0);
    confirm.mockReturnValue(true);
    fireEvent.submit(form);
    await waitFor(() => expect(h.bulk.length).toBe(1));
    expect(h.bulk[0].date).toBe(today);
    expect(h.bulk[0].tasks.map((x) => [x.title, x.workProofRequired])).toEqual([['Print flex', false], ['Take site photo', true]]);
  });
});

describe('full report', () => {
  it('downloads every task of the period', async () => {
    renderScreen(DailyTasksPage);
    fireEvent.click(await screen.findByText(/Dashboard|Performance/i, { selector: 'button, button *' }));
    fireEvent.click(within(await screen.findByTestId('full-report')).getByText('Excel'));
    await waitFor(() => expect(h.sheets.length).toBe(1));
    expect(h.sheets[0].grid.rows.length).toBe(3);
    expect(dailyTasksApi.reportCards).toHaveBeenLastCalledWith({ date: today });
  });

  it('leaves out duplicates, and never lets typed text run as a formula', () => {
    const grid = reportGrid([task({ remarks: '=1+1', description: 'a, "b"' }), task({ id: 'd', cancelledAsDuplicateOf: 't1' })]);
    expect(grid.rows.length).toBe(1);
    expect(gridCsv(grid)).toContain(`,'=1+1,`);
    expect(gridCsv(grid)).toContain('"a, ""b"""');
  });
});

describe('coming back from leave', () => {
  const leave = { leaveId: 'l1', state: 'leave', from: today, to: today, returnsOn: '2099-01-02', response: null };
  it('says nothing to someone not on leave', async () => {
    renderScreen(LeaveReturnBanner);
    await act(async () => {});
    expect(screen.queryByTestId('leave-return')).toBeNull();
  });
  it('takes an accept', async () => {
    h.leave = leave;
    renderScreen(LeaveReturnBanner);
    fireEvent.click(await screen.findByText(/^Accept/));
    await waitFor(() => expect(h.answers).toEqual([{ id: 'l1', status: 'accepted' }]));
    expect(screen.queryByTestId('leave-return')).toBeNull();
  });
  it('takes a note', async () => {
    h.leave = leave;
    renderScreen(LeaveReturnBanner);
    fireEvent.click(await screen.findByText(/note|Note/));
    fireEvent.change(screen.getByRole('textbox'), { target: { value: ' One hour late ' } });
    fireEvent.click(screen.getByText(/^(Send|Bhejein)$/));
    await waitFor(() => expect(h.answers).toEqual([{ id: 'l1', status: 'note', note: 'One hour late' }]));
  });
});

describe('which day a punch belongs to', () => {
  const ist = (d, x) => Date.parse(`${d}T${x}:00+05:30`);
  it('uses the shop day, and keeps last night’s open shift until 6 AM', () => {
    expect(shopDate(ist('2026-12-24', '05:00'))).toBe('2026-12-24');
    const open = { date: '2026-12-23', checkIn: ist('2026-12-23', '10:00') };
    expect(currentShift([open], ist('2026-12-24', '01:00'))).toBe(open);
    expect(currentShift([open], ist('2026-12-24', '09:30'))).toBeUndefined();
  });
});
