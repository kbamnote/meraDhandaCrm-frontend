import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen';
import DailyReportCards, { downloadDailyReportCards } from '../src/components/tasks/DailyReportCards';
import InternshipJourney, { downloadInternshipCertificate } from '../src/components/employee/InternshipJourney';
import StaffPage from '../src/pages/StaffPage';
import { BulkAssignTab } from '../src/pages/DailyTasksPage';
const api = vi.hoisted(() => ({ reportCards: vi.fn(), coverage: vi.fn(), bulkAssign: vi.fn(), performance: vi.fn(), certificate: vi.fn(), convert: vi.fn(), list: vi.fn(), pdf: vi.fn(), download: vi.fn() }));
vi.mock('../src/services/api', async load => { const actual = await load(); return { ...actual, dailyTasksApi: { ...actual.dailyTasksApi, reportCards: api.reportCards, assignmentCoverage: api.coverage, bulkAssign: api.bulkAssign, projectRegister: async () => ({ entries: [] }), availability: async () => ({ people: {} }) }, employeesApi: { ...actual.employeesApi, list: api.list, internshipPerformance: api.performance, releaseInternshipCertificate: api.certificate, convertIntern: api.convert } }; });
vi.mock('../src/components/common/pdfMakeLoader', () => ({ loadPdfMake: async () => ({ createPdf: api.pdf }) }));
const report = { date: '2026-12-20', scoreRule: 'Daily task completion score; historical task evidence only.', cards: [{ userId: 'u1', name: 'Sample Staff', date: '2026-12-20', assigned: 10, completed: 3, todo: 7, balance: 7, newlyAssigned: 10, incomingCarry: 0, nextDayCarry: 7, olderThan3Days: 2, pending: 0, inProgress: 0, notCompleted: 0, cancelled: 0, unknown: 0, score: 30, newTaskCompletionPercentage: 30, backlogClearancePercentage: null, tasks: [{ id: 't1', title: 'Sample unfinished task', status: 'todo', originDate: '2026-12-15', carriedDays: 5, reason: 'Waiting for details' }] }] };
const intern = { person: { id: 'intern', name: 'Sample Intern', employeeId: 'EMP-I', designation: 'IT Intern' }, recordVersion: 6, canReleaseInternship: true, internshipSummary: { isIntern: true, startDate: '2025-01-01', endDate: '2025-03-31', durationMonths: 3 }, internshipCertificates: [] };
const performance = { from: '2025-01-01', to: '2025-03-31', assigned: 10, completed: 8, balance: 2, cancelled: 0, score: 80, averageQuality: 4, dailyReportsSubmitted: 20, attendance: { present: 20, late: 1 } };
const released = { id: 'CERT-1', employeeName: 'Sample Intern', employeeId: 'EMP-I', startDate: '2025-01-01', endDate: '2025-03-31', company: { name: 'Sample Company' }, releasedAt: Date.parse('2025-04-01'), releasedByName: 'Admin', text: 'The intern completed the recorded internship.', performanceRemarks: 'Reviewed and approved by management.', performance };
beforeEach(() => { Object.values(api).forEach(mock => mock.mockReset()); api.reportCards.mockResolvedValue(report); api.coverage.mockResolvedValue({ counts: {} }); api.performance.mockResolvedValue({ ...intern.internshipSummary, performance }); api.certificate.mockResolvedValue(released); api.convert.mockResolvedValue({ ok: true }); api.pdf.mockReturnValue({ download: api.download }); });

it('shows a dated report card, separate completion figures, ageing and details; changing date fetches that date', async () => {
  renderScreen(DailyReportCards, { props: { initialDate: '2026-12-20', ownId: 'u1', management: true, people: [] } });
  expect(await screen.findByText('New tasks: 30% · Backlog: N/A')).toBeTruthy();
  expect(screen.queryByText(/Daily task score/)).toBeNull();
  expect(screen.getByText('Sample unfinished task')).toBeTruthy(); expect(screen.getAllByText('Waiting for details').length).toBeGreaterThan(0);
  fireEvent.change(screen.getByLabelText('Report date'), { target: { value: '2026-12-19' } });
  await waitFor(() => expect(api.reportCards).toHaveBeenLastCalledWith({ date: '2026-12-19' }));
});

it('exports a report PDF and a genuine Word DOCX document', async () => {
  await downloadDailyReportCards(report, 'pdf');
  expect(JSON.stringify(api.pdf.mock.calls[0][0])).toContain('Closing Balance');
  let blob; const objectUrl = vi.spyOn(URL, 'createObjectURL').mockImplementation(value => { blob = value; return 'blob:report'; });
  const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
  await downloadDailyReportCards({ ...report, cards: [{ ...report.cards[0], name: '<script>alert(1)</script>' }] }, 'word');
  const contents = await new Promise(resolve => { const reader = new FileReader(); reader.onload = () => resolve(new Uint8Array(reader.result)); reader.readAsArrayBuffer(blob); });
  expect(String.fromCharCode(...contents.slice(0, 2))).toBe('PK');
  expect(new TextDecoder().decode(contents)).toContain('word/document.xml');
  if (process.env.FEATURE_REPORT_QA_PDF) (await import('node:fs')).writeFileSync(`${process.env.FEATURE_REPORT_QA_PDF}-daily.docx`, contents);
  objectUrl.mockRestore(); click.mockRestore();
});

it('shows interns only in the Interns section with joining date and duration', async () => {
  api.list.mockResolvedValue([{ id: 'regular', name: 'Regular Staff', active: true }, { id: 'intern', name: 'Sample Intern', active: true, internship: intern.internshipSummary }]);
  renderScreen(StaffPage); await screen.findByText('Regular Staff'); expect(screen.queryByText('Sample Intern')).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Interns/ }));
  expect(screen.getByText('Sample Intern')).toBeTruthy(); expect(screen.getByText('3 month(s)')).toBeTruthy(); expect(screen.getByText('2025-01-01')).toBeTruthy(); expect(screen.queryByText('Regular Staff')).toBeNull();
});

it('allows an admin to release a reviewed certificate and convert an intern with a reason', async () => {
  const onSaved = vi.fn(async () => {});
  renderScreen(InternshipJourney, { props: { data: intern, onSaved } });
  await screen.findByText('80 / 100');
  fireEvent.change(screen.getByLabelText('Management performance remarks'), { target: { value: 'Management reviewed the internship evidence.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Release certificate & performance report' }));
  await waitFor(() => expect(api.certificate).toHaveBeenCalledWith('intern', expect.objectContaining({ recordVersion: 6, performanceRemarks: 'Management reviewed the internship evidence.' })));
  fireEvent.change(screen.getByLabelText('Reason / approval notes'), { target: { value: 'Management approved regular employment.' } });
  fireEvent.click(screen.getByRole('button', { name: 'Convert to regular staff' }));
  await waitFor(() => expect(api.convert).toHaveBeenCalledWith('intern', expect.objectContaining({ employmentType: 'Full-time', reason: 'Management approved regular employment.', recordVersion: 6 })));
});

it('HR/self-service can view evidence and released certificates without admin action controls', async () => {
  renderScreen(InternshipJourney, { props: { data: { ...intern, canReleaseInternship: false, internshipCertificates: [released] }, onSaved: async () => {} } });
  await screen.findByText('80 / 100');
  expect(screen.queryByRole('button', { name: 'Convert to regular staff' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Release certificate & performance report' })).toBeNull();
  expect(screen.getByRole('button', { name: 'Download certificate & performance PDF' })).toBeTruthy();
});

it('colors only already-assigned staff and complete teams green and refreshes after assignment', async () => {
  let counts = { u1: 2, u3: 1 };
  api.coverage.mockImplementation(async () => ({ counts: { ...counts } }));
  api.bulkAssign.mockImplementation(async () => { counts.u2 = 1; return { createdCount: 1 }; });
  renderScreen(BulkAssignTab, { props: { staffList: [{ uid: 'u1', name: 'One', department: 'Design' }, { uid: 'u2', name: 'Two', department: 'Design' }, { uid: 'u3', name: 'Three', department: 'IT' }], departments: ['Design', 'IT'], onAssigned: () => {} } });
  await screen.findByText('✓ Already assigned: 2 task(s)');
  expect(screen.getByTestId('assignment-person-u1').className).toContain('assignment-done');
  expect(screen.getByTestId('assignment-person-u2').className).not.toContain('assignment-done');
  expect(screen.getByRole('button', { name: 'Assign to IT team' }).className).toBe('assignment-done');
  expect(screen.getByRole('button', { name: 'Assign to Design team' }).className).toBe('');
  fireEvent.click(screen.getByTestId('assignment-person-u2').querySelector('input'));
  fireEvent.change(screen.getByPlaceholderText('Task 1 title *'), { target: { value: 'New task' } });
  fireEvent.click(screen.getByRole('button', { name: 'Assign Tasks & Notify' }));
  await waitFor(() => expect(screen.getByTestId('assignment-person-u2').className).toContain('assignment-done'));
  expect(screen.getByRole('button', { name: 'Assign to Design team' }).className).toBe('assignment-done');
  api.coverage.mockResolvedValue({ counts: {} });
  fireEvent.change(screen.getByTestId('assign-date'), { target: { value: '2026-12-01' } });
  await waitFor(() => expect(screen.getByTestId('assignment-person-u1').className).not.toContain('assignment-done'));
});

it('renders real daily-report and certificate/performance PDFs', async () => {
  const { createRequire } = await import('node:module'); const require = createRequire(import.meta.url);
  const pdf = require('pdfmake/build/pdfmake'); pdf.vfs = require('pdfmake/build/vfs_fonts');
  for (const [name, create] of [['daily', () => downloadDailyReportCards(report, 'pdf')], ['internship', () => downloadInternshipCertificate(released)]]) {
    api.pdf.mockClear(); await create();
    const buffer = await new Promise(resolve => pdf.createPdf(api.pdf.mock.calls[0][0]).getBuffer(resolve));
    expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
    if (process.env.FEATURE_REPORT_QA_PDF) (await import('node:fs')).writeFileSync(`${process.env.FEATURE_REPORT_QA_PDF}-${name}.pdf`, buffer);
  }
}, 15000);
