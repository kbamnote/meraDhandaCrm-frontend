import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen';
import DailyReportCards, { LedgerTotals } from '../src/components/tasks/DailyReportCards';
import TaskDuplicateReview from '../src/components/tasks/TaskDuplicateReview';
import StaffDashboard from '../src/pages/dashboards/StaffDashboard';
const mocks = vi.hoisted(() => ({ report: vi.fn(), candidates: vi.fn(), resolve: vi.fn(), pdf: vi.fn(), download: vi.fn(), legacy: vi.fn() }));
vi.mock('../src/services/realtime', () => ({ socket: { on() {}, off() {} } }));
vi.mock('../src/components/common/pdfMakeLoader', () => ({ loadPdfMake: async () => ({ createPdf: mocks.pdf }) }));
vi.mock('../src/services/api', async () => ({ ...(await vi.importActual('../src/services/api')), dailyTasksApi: { reportCards: mocks.report, duplicateCandidates: mocks.candidates, resolveDuplicate: mocks.resolve }, meApi: { attendance: async () => [], leaves: async () => [], payroll: async () => [], tasks: mocks.legacy } }));
const card = { userId: 'a', name: 'Employee', date: '2026-12-20', department: 'IT', assigned: 10, totalWorkload: 10, newlyAssigned: 3, incomingCarry: 7, completed: 5, completedNew: 2, completedCarry: 3, todo: 1, inProgress: 1, pending: 1, onHold: 1, cancelled: 1, closingBalance: 4, balance: 4, notCompleted: 0, unknown: 0, olderThan3Days: 2, score: 55.6, tasks: [{ id: 'copy', originalTaskId: 'original', title: 'Prepare artwork', originDate: '2026-12-19', assignmentDate: '2026-12-19', assignmentAt: 1797687000000, assignedByName: 'Manager', originalDeadlineDate: '2026-12-19', revisedDeadlineDate: '2026-12-20', status: 'on_hold', carriedDays: 1, dependencyReason: 'client', reason: 'Proof approval pending', remarks: 'Customer contacted', history: [{ at: 1797687000000, byName: 'Manager', field: 'status', from: 'todo', to: 'on_hold', note: 'Awaiting approval' }] }] };
const ledger = { date: card.date, scoreRule: 'Shared daily ledger', cards: [card] };
beforeEach(() => { vi.clearAllMocks(); mocks.report.mockResolvedValue(ledger); mocks.pdf.mockReturnValue({ download: mocks.download }); mocks.resolve.mockResolvedValue({ ok: true }); mocks.candidates.mockResolvedValue({ candidates: [{ title: 'Prepare artwork', assignedTo: 'a', assignmentDate: card.date, tasks: [{ id: 'first', status: 'todo' }, { id: 'second', status: 'pending' }] }] }); });
describe('shared task ledger UI', () => {
  it('prints exactly the displayed workload categories into the PDF', async () => {
    renderScreen(LedgerTotals, { props: { ledger } });
    for (const [label, value] of [['Carry forward', 7], ['New today', 3], ['Total workload', 10], ['Completed', 5], ['To do', 1], ['In progress', 1], ['Pending', 1], ['Balance', 4], ['On Hold:', 1], ['Cancelled:', 1]]) expect(screen.getByText(label, { selector: 'span' }).parentElement.textContent).toContain(String(value));
    fireEvent.click(screen.getByRole('button', { name: 'Download daily PDF' }));
    await waitFor(() => expect(mocks.pdf).toHaveBeenCalled());
    const content = JSON.stringify(mocks.pdf.mock.calls[0][0]);
    expect(content).toContain('"Total Workload",{"text":"10",'); expect(content).toContain('"Closing Balance",{"text":"4",'); expect(content).not.toContain('Original task ID'); expect(content).not.toContain('Status history');
  });
  it('exposes original identity, dependency and recorded history in task details', async () => {
    renderScreen(DailyReportCards, { props: { initialDate: card.date, ownId: 'a', management: false } });
    await screen.findByText('Prepare artwork');
    fireEvent.click(screen.getByText('Full details'));
    expect(screen.getByText(/Original task ID:/)).toBeTruthy(); expect(screen.getByText(/Client Dependency/)).toBeTruthy(); expect(screen.getByText(/Awaiting approval/)).toBeTruthy();
  });
  it('requires explicit verification and sends canonical/duplicate IDs without deleting history', async () => {
    renderScreen(TaskDuplicateReview, { props: { date: card.date } });
    fireEvent.click(screen.getByRole('button', { name: 'Review duplicates' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Verify these tasks' }));
    fireEvent.change(screen.getByLabelText('Keep task'), { target: { value: 'first' } });
    fireEvent.change(screen.getByLabelText('Duplicate task'), { target: { value: 'second' } });
    fireEvent.change(screen.getByLabelText('Verification reason'), { target: { value: 'Same work was entered twice' } });
    fireEvent.click(screen.getByRole('checkbox'));
    fireEvent.click(screen.getByRole('button', { name: 'Confirm resolution' }));
    await waitFor(() => expect(mocks.resolve).toHaveBeenCalledWith({ canonicalId: 'first', duplicateId: 'second', mode: 'close', reason: 'Same work was entered twice', verified: true }));
  });
  it('uses the same ledger for the personal dashboard instead of legacy task names', async () => {
    renderScreen(StaffDashboard);
    expect(await screen.findByText('Daily workload · 2026-12-20')).toBeTruthy();
    expect(mocks.legacy).not.toHaveBeenCalled(); expect(mocks.report).toHaveBeenCalled();
  });
});

it.each(['pdf', 'detailed'])('renders the %s report with ten tasks', async (format) => {
  const statuses = ['completed', 'completed', 'completed', 'pending', 'on_hold', 'in_progress', 'cancelled', 'completed', 'completed', 'todo'];
  const sample = { ...ledger, cards: [{ ...card, tasks: statuses.map((status, i) => ({ ...card.tasks[0], id: `task-${i}`, originalTaskId: `original-${i}`, title: `Sample task ${i+1}: verify and document the assigned work`, status, originDate: i < 7 ? '2026-12-19' : card.date, carriedDays: i < 7 ? 1 : 0, completedAt: status === 'completed' ? 1797780000000 : null })) }] };
  const { downloadDailyReportCards } = await import('../src/components/tasks/DailyReportCards');
  await downloadDailyReportCards(sample, format);
  const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
  const pdf = require('pdfmake/build/pdfmake'); pdf.vfs = require('pdfmake/build/vfs_fonts');
  const document = mocks.pdf.mock.calls.at(-1)[0];
  const buffer = await new Promise(resolve => pdf.createPdf(document).getBuffer(resolve));
  expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  // The daily report is one page for an ordinary day's work.
  if (format === 'pdf') expect(buffer.toString('latin1').match(/\/Type \/Page\b/g)).toHaveLength(1);
  if (process.env.FEATURE_REPORT_QA_PDF) (await import('node:fs')).writeFileSync(`${process.env.FEATURE_REPORT_QA_PDF}-${format}.pdf`, buffer);
}, 15000);

describe('daily report PDF', () => {
  const texts = node => (typeof node === 'string' ? [node] : Array.isArray(node) ? node.flatMap(texts) : node && typeof node === 'object' ? Object.values(node).flatMap(texts) : []);
  it('is the simple format: one table of counts and one of tasks, with extra figures only when there are any', async () => {
    const { buildDailyReportPdf } = await import('../src/components/tasks/DailyReportCards');
    const pdf = buildDailyReportPdf({ ...ledger, filters: { assignedTo: 'a' } });
    expect(pdf.content.filter(node => node.table)).toHaveLength(2);
    expect(pdf.content.some(node => node.pageBreak)).toBe(false);
    const all = texts(pdf.content);
    for (const label of ["Yesterday's Carry Forward", 'Closing Balance', 'New task completion', 'Backlog clearance', 'Prepare artwork', 'Assigned', 'Deadline']) expect(all).toContain(label);
    expect(all.join(' ')).not.toMatch(/legacy|Original task ID|Status history/);
    const two = buildDailyReportPdf({ ...ledger, cards: [card, { ...card, userId: 'b', name: 'Second' }, { ...card, userId: 'c', name: 'Nobody', tasks: [] }] });
    expect(texts(two.content)).toContain('Nobody');
    expect(two.content.filter(node => node.pageBreak)).toHaveLength(2);
  });
  it('the detailed one keeps the summary on page one and leaves out empty old-record rows', async () => {
    const { buildDetailedReportPdf } = await import('../src/components/tasks/DailyReportCards');
    const pdf = buildDetailedReportPdf({ ...ledger, filters: { assignedTo: 'a', department: 'IT', projectId: '', brandId: '', status: '' } });
    const firstBreak = pdf.content.findIndex(node => node.pageBreak === 'before');
    const pageOne = texts(pdf.content.slice(0, firstBreak));
    for (const label of ["Yesterday's Carry Forward", 'Closing Balance', 'New task completion', 'Backlog clearance', 'Overdue open tasks', 'Client / vendor dependency']) expect(pageOne).toContain(label);
    expect(pageOne.join(' ')).toContain('Employee: Employee · Department: IT');
    expect(pageOne.join(' ')).not.toMatch(/[{}]/);
    const all = texts(pdf.content);
    expect(all).not.toContain('Not completed (legacy)'); expect(all.join(' ')).not.toContain('Routine responsibilities, not counted');
    for (const title of ['Completed Tasks (0)', 'To Do (0)', 'In Progress (0)', 'Pending / Blocked (0)', 'On Hold (1)', 'Cancelled (0)']) expect(all).toContain(title);
  });
  it('adds up several employees by the server rule: no percentage where a status is not recorded', async () => {
    const { combineCards } = await import('../src/components/tasks/DailyReportCards');
    const one = { newlyAssigned: 2, completedNew: 1, incomingCarry: 0, completedCarry: 0, tasks: [] };
    const two = { newlyAssigned: 1, completedNew: 1, incomingCarry: 3, completedCarry: 1, unknown: 1, tasks: [{ status: 'unknown', isNewlyAssigned: false }] };
    expect(combineCards([one, two])).toMatchObject({ newlyAssigned: 3, newTaskCompletionPercentage: 66.7, backlogClearancePercentage: null });
    expect(combineCards([one])).toMatchObject({ newTaskCompletionPercentage: 50, backlogClearancePercentage: null });
  });
});
