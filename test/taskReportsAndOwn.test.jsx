/** Printing the day, one person's month, and an admin keeping their own list up to date. */
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { OWNER, renderScreen } from './renderScreen';

const made = vi.hoisted(() => ({ docs: [], excel: [] }));
vi.mock('../src/components/common/pdfMakeLoader', () => ({
  loadPdfMake: async () => ({ createPdf: (doc) => ({ print: (_o, page) => made.docs.push({ doc, page }), download: (name) => made.docs.push({ doc, name }) }) }),
}));
vi.mock('../src/components/common/reportExport', async (actual) => ({ ...(await actual()), downloadExcel: async (name, grid) => { made.excel.push({ name, grid }); } }));
const { default: DailyReportCards } = await import('../src/components/tasks/DailyReportCards');
const { default: EmployeeMonthReport } = await import('../src/components/tasks/EmployeeMonthReport');
const { default: MyTodoList } = await import('../src/components/tasks/MyTodoList');
const { dailyTasksApi, employeesApi, todosApi } = await import('../src/services/api');

const page = { close: vi.fn() };
beforeEach(() => { made.docs.length = 0; made.excel.length = 0; vi.spyOn(window, 'open').mockReturnValue(page); });
afterEach(() => vi.restoreAllMocks());
const text = (doc) => JSON.stringify(doc.content);

it('prints the daily report into a window opened by the click', async () => {
  vi.spyOn(dailyTasksApi, 'reportCards').mockResolvedValue({ date: '2026-12-26', cards: [{ userId: 'u1', name: 'Ramesh', date: '2026-12-26', assigned: 0, tasks: [] }] });
  renderScreen(DailyReportCards, { auth: OWNER, props: { initialDate: '2026-12-26', management: true, ownId: 'me' } });
  await screen.findByText(/Ramesh · 2026-12-26/);
  fireEvent.click(screen.getByTestId('daily-print'));
  await waitFor(() => expect(made.docs).toHaveLength(1));
  expect(made.docs[0].page).toBe(page);
  expect(text(made.docs[0].doc)).toContain('Daily Task Report');
});

const MONTH = {
  userId: 'u1', person: { name: 'Ramesh', designation: 'Designer', department: 'Design', employeeId: 'E1' },
  draft: { taskStats: { total: 2, completed: 1, pending: 1, cancelled: 0, completionPct: 50, daysWorked: 9 } },
  tasks: [{ id: 't1', title: 'Print banners', status: 'completed', originalDate: '2026-11-03' }, { id: 't2', title: 'Fix the logo', status: 'pending', reason: 'Client is away', originalDate: '2026-11-05' }],
  routine: [{ id: 'r1', title: 'Clean the machine', status: 'completed' }],
};
const people = [{ uid: 'u1', name: 'Ramesh' }, { uid: 'u2', name: 'Sita' }];
const choose = () => {
  fireEvent.change(screen.getByLabelText('Employee'), { target: { value: 'u1' } });
  fireEvent.change(screen.getByLabelText('Month'), { target: { value: '2026-11' } });
};

it('downloads the chosen employee and month, with every task and the attendance', async () => {
  const draft = vi.spyOn(dailyTasksApi, 'periodDraft').mockResolvedValue(MONTH);
  vi.spyOn(employeesApi, 'month').mockResolvedValue({ attendance: { totals: { present: 20, late: 3, halfDay: 0, leave: 1, absent: 2, hours: 200 } } });
  renderScreen(EmployeeMonthReport, { auth: OWNER, props: { people } });
  expect(screen.getByTestId('month-pdf').disabled).toBe(true); // nobody chosen yet
  choose();
  fireEvent.click(screen.getByTestId('month-pdf'));
  await waitFor(() => expect(made.docs).toHaveLength(1));
  expect(draft).toHaveBeenCalledWith({ period: 'month', date: '2026-11-01', userId: 'u1', details: 1 });
  expect(made.docs[0].name).toBe('Monthly_Report_Ramesh_2026-11.pdf');
  for (const words of ['Print banners', 'Client is away', 'Clean the machine', 'Hours worked', 'November 2026']) expect(text(made.docs[0].doc)).toContain(words);
  fireEvent.click(screen.getByTestId('month-excel'));
  await waitFor(() => expect(made.excel[0].grid.rows).toHaveLength(3));
});

it('never hands over another person\'s month under the chosen name', async () => {
  vi.spyOn(dailyTasksApi, 'periodDraft').mockResolvedValue({ ...MONTH, userId: 'me' });
  vi.spyOn(employeesApi, 'month').mockRejectedValue(new Error('403'));
  renderScreen(EmployeeMonthReport, { auth: OWNER, props: { people } });
  choose();
  fireEvent.click(screen.getByTestId('month-print'));
  await waitFor(() => expect(page.close).toHaveBeenCalled());
  expect(made.docs).toHaveLength(0);
});

it('an admin can change a task on their own list', async () => {
  vi.spyOn(todosApi, 'list').mockResolvedValue({ todos: [{ id: 'a', title: 'Call bank', done: false, urgent: false, dueDate: null }] });
  const update = vi.spyOn(todosApi, 'update').mockResolvedValue({});
  renderScreen(MyTodoList, { auth: OWNER, props: { today: '2026-12-26' } });
  fireEvent.click(await screen.findByRole('button', { name: /^Edit.*: Call bank/ }));
  const form = within(screen.getByTestId('todo-edit'));
  fireEvent.change(form.getByDisplayValue('Call bank'), { target: { value: 'Call the bank about the loan' } });
  fireEvent.click(form.getByRole('checkbox'));
  fireEvent.click(form.getByRole('button', { name: /^Save/ }));
  await waitFor(() => expect(update).toHaveBeenCalledWith('a', { title: 'Call the bank about the loan', dueDate: null, urgent: true }));
  await waitFor(() => expect(screen.queryByTestId('todo-edit')).toBeNull());
});
