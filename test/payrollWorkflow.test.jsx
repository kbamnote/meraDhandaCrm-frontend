import { beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen';

const api = vi.hoisted(() => ({ workflowSettings: vi.fn(), workflowPreview: vi.fn(), workflowGenerate: vi.fn(), saveWorkflowSettings: vi.fn(), workflowCorrect: vi.fn(), workflowAction: vi.fn(), payrollSlips: vi.fn(), editSlip: vi.fn(), mePayroll: vi.fn(), pdf: vi.fn(), download: vi.fn(), print: vi.fn() }));
vi.mock('../src/services/api', async load => ({ ...(await load()), hrApi: { ...(await load()).hrApi, ...api }, meApi: { ...(await load()).meApi, payroll: api.mePayroll } }));
vi.mock('../src/components/common/SalaryAdmin', () => ({ default: () => <div>Salary / Advance administration</div> }));
vi.mock('../src/components/common/AdvanceApply', () => ({ default: () => null }));
vi.mock('../src/components/common/pdfMakeLoader', () => ({ loadPdfMake: async () => ({ createPdf: api.pdf }) }));
const { default: PayrollWorkspace } = await import('../src/components/common/PayrollWorkspace');
const { default: MySalaryPage } = await import('../src/pages/MySalaryPage');
const { downloadPayrollSlip, printPayrollSlip, slipLines } = await import('../src/components/common/PayrollSlip');

const SETTINGS = { cycleStartDay: 15, calculationDays: 26, dailyHours: 10, deductLateMinutes: false, components: [{ id: 'epf', label: 'Provident Fund (EPF)', kind: 'deduction', enabled: false, mode: 'fixed', value: 0 }] };
const SLIP = { id: 'salary1', workflowVersion: 2, version: 1, status: 'draft', month: '2026-12', from: '2026-11-15', to: '2026-12-14', userId: 'u1', name: 'Sample Employee', employeeId: 'TEST-001', designation: 'Office Staff', joiningDate: '2025-09-01', company: { name: 'Test Company', address: 'Test Address' }, base: 20000, calculationDays: 26, dailyHours: 10, paidEligibleDays: 24, unpaidDays: 2, extraPaidDays: 1, lateMinutes: 30, incentive: 500, otherDeduction: 0, advanceDeduction: 2000, perDay: 769.23, perHour: 76.92, perMinute: 1.28, extraDayPay: 769.23, deduction: 1538.46, lateDeduction: 38.46, gross: 21269.23, totalDeductions: 3576.92, net: 17692.31, components: [] };
const DATA = { period: { month: SLIP.month, from: SLIP.from, to: SLIP.to }, settings: SETTINGS, rows: [{ ...SLIP, persisted: SLIP }] };
beforeEach(() => {
  Object.values(api).forEach(mock => mock.mockReset());
  api.workflowSettings.mockResolvedValue({ settings: SETTINGS, canWrite: true, canApprove: true });
  api.workflowPreview.mockResolvedValue(DATA);
  api.workflowGenerate.mockResolvedValue({ created: 0, retained: 1 });
  api.saveWorkflowSettings.mockResolvedValue({ settings: SETTINGS });
  api.pdf.mockReturnValue({ download: api.download, print: api.print });
});

it('blocks review of stale drafts and refreshes using the saved version', async () => {
  api.workflowPreview.mockResolvedValue({ ...DATA, rows: [{ ...DATA.rows[0], stale: true, staleWhy: 'Working days 26 → 25' }] });
  api.workflowAction.mockResolvedValue({ ...SLIP, version: 2 });
  renderScreen(PayrollWorkspace);
  fireEvent.click(await screen.findByRole('button', { name: 'View slip' }));
  expect(screen.getByRole('button', { name: 'Mark reviewed' }).disabled).toBe(true);
  expect(screen.getByText(/draft was made: Working days 26 → 25/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Refresh attendance and repayments' }));
  await waitFor(() => expect(api.workflowAction).toHaveBeenCalledWith(SLIP.id, 'refresh', expect.objectContaining({ version: 1, reason: expect.any(String) })));
});

it('can reconcile an unpaid approval after a partial repayment', async () => {
  const approved = { ...SLIP, status: 'approved', version: 4 };
  api.workflowPreview.mockResolvedValue({ ...DATA, rows: [{ ...approved, persisted: approved }] });
  api.workflowAction.mockResolvedValue({ ...approved, status: 'draft', version: 5, advanceDeduction: 1900 });
  renderScreen(PayrollWorkspace);
  fireEvent.click(await screen.findByRole('button', { name: 'View slip' }));
  fireEvent.click(screen.getByRole('button', { name: 'Reconcile advance repayments' }));
  await waitFor(() => expect(api.workflowAction).toHaveBeenCalledWith(SLIP.id, 'reconcile', expect.objectContaining({ version: 4 })));
});

it('shows the 15–14 cycle, OFF settings, and retains existing salary drafts', async () => {
  renderScreen(PayrollWorkspace);
  await screen.findByText('Sample Employee');
  expect(screen.getByText(/2026-11-15 → 2026-12-14/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Payroll settings' }));
  expect(screen.getByRole('checkbox', { name: /Deduct late minutes/ }).checked).toBe(false);
  expect(screen.getByText(/Calculation basis: 26 days/)).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Salary calculation days'), { target: { value: '30' } });
  const toggle = screen.getByRole('checkbox', { name: 'Enable Provident Fund (EPF)' });
  expect(toggle.checked).toBe(false);
  expect(screen.getByLabelText('Provident Fund (EPF) value').disabled).toBe(true);
  fireEvent.click(toggle);
  fireEvent.change(screen.getByLabelText('Provident Fund (EPF) value'), { target: { value: '1200' } });
  fireEvent.click(screen.getByRole('button', { name: 'Save payroll settings' }));
  await waitFor(() => expect(api.saveWorkflowSettings).toHaveBeenCalled());
  expect(api.saveWorkflowSettings.mock.calls[0][0].calculationDays).toBe('30');
  expect(api.saveWorkflowSettings.mock.calls[0][0].components[0]).toMatchObject({ enabled: true, value: '1200' });
  fireEvent.click(screen.getByRole('button', { name: 'Generate salary drafts' }));
  await waitFor(() => expect(api.workflowGenerate).toHaveBeenCalledTimes(1));
});

it('saves an explicit opt-in for late-minute deductions and can turn it off again', async () => {
  renderScreen(PayrollWorkspace);
  await screen.findByText('Sample Employee');
  fireEvent.click(screen.getByRole('button', { name: 'Payroll settings' }));
  fireEvent.click(screen.getByRole('checkbox', { name: /Deduct late minutes/ }));
  fireEvent.click(screen.getByRole('button', { name: 'Save payroll settings' }));
  await waitFor(() => expect(api.saveWorkflowSettings).toHaveBeenCalledWith(expect.objectContaining({ deductLateMinutes: true })));
  api.workflowSettings.mockResolvedValue({ settings: { ...SETTINGS, deductLateMinutes: true }, canWrite: true, canApprove: true });
  fireEvent.click(screen.getByRole('button', { name: 'Refresh' }));
  await waitFor(() => expect(api.workflowSettings).toHaveBeenCalledTimes(3));
  fireEvent.click(screen.getByRole('button', { name: 'Payroll settings' }));
  const toggle = screen.getByRole('checkbox', { name: /Deduct late minutes/ });
  expect(toggle.checked).toBe(true);
  fireEvent.click(toggle);
  fireEvent.click(screen.getByRole('button', { name: 'Save payroll settings' }));
  await waitFor(() => expect(api.saveWorkflowSettings).toHaveBeenLastCalledWith(expect.objectContaining({ deductLateMinutes: false })));
});

it('submits corrections with reason and version and resets for fresh review', async () => {
  api.workflowCorrect.mockImplementation(async (_id, body) => ({ ...SLIP, ...body, version: 2, status: 'draft' }));
  renderScreen(PayrollWorkspace); await screen.findByText('Sample Employee');
  fireEvent.click(screen.getByRole('button', { name: 'View slip' }));
  const dialog = within(screen.getByRole('dialog'));
  fireEvent.click(dialog.getByRole('button', { name: 'Edit salary' }));
  expect(dialog.getByLabelText('Late minutes').value).toBe('30');
  const reason = dialog.getByLabelText('Reason for correction (required)');
  expect(reason.required).toBe(true);
  fireEvent.change(reason, { target: { value: 'Verified additional work day' } });
  fireEvent.change(dialog.getByLabelText('Extra paid days'), { target: { value: '2' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Save correction' }));
  await waitFor(() => expect(api.workflowCorrect).toHaveBeenCalledWith('salary1', expect.objectContaining({ version: 1, extraPaidDays: '2', reason: 'Verified additional work day' })));
});

it('changes the slip while a correction is typed, and saves nothing until told to', async () => {
  const saved = { ...SLIP, settingsSnapshot: { ...SETTINGS, deductLateMinutes: true } };
  api.workflowPreview.mockResolvedValue({ ...DATA, rows: [{ ...saved, persisted: saved }] });
  renderScreen(PayrollWorkspace); await screen.findByText('Sample Employee');
  fireEvent.click(screen.getByRole('button', { name: 'View slip' }));
  const dialog = within(screen.getByRole('dialog'));
  const net = () => screen.getByRole('dialog').querySelector('.payroll-net strong').textContent;
  const type = (label, value) => fireEvent.change(dialog.getByLabelText(label), { target: { value } });
  const locked = () => ['Print', 'Download PDF', 'Mark reviewed'].map(name => dialog.getByRole('button', { name }).disabled);
  fireEvent.click(dialog.getByRole('button', { name: 'Edit salary' }));
  expect(net()).toBe('₹17,692.31'); expect(locked()).toEqual([false, false, false]);

  type('Unpaid days (half day = 0.5)', '4');
  await waitFor(() => expect(net()).toBe('₹16,153.85'));
  expect(dialog.getByText('₹3,076.92')).toBeTruthy(); // absence, on its own line
  expect(dialog.getByText('PREVIEW · NOT SAVED YET')).toBeTruthy();
  expect(locked()).toEqual([true, true, true]);

  type('Unpaid days (half day = 0.5)', '');
  expect(dialog.getByRole('alert').textContent).toBe('Enter Unpaid days.');
  expect(net()).toBe('₹16,153.85');
  type('Unpaid days (half day = 0.5)', '27');
  expect(dialog.getByRole('alert').textContent).toBe('Unpaid days must be between 0 and 26.');

  fireEvent.click(dialog.getByRole('button', { name: 'Cancel correction' }));
  await waitFor(() => expect(net()).toBe('₹17,692.31'));
  expect(locked()).toEqual([false, false, false]);
  expect(api.workflowCorrect).not.toHaveBeenCalled();
});

it('says so when overtime hours add nothing', async () => {
  const open = async components => {
    const saved = { ...SLIP, settingsSnapshot: { ...SETTINGS, components } };
    api.workflowPreview.mockResolvedValue({ ...DATA, rows: [{ ...saved, persisted: saved }] });
    const { unmount } = renderScreen(PayrollWorkspace);
    fireEvent.click(await screen.findByRole('button', { name: 'View slip' }));
    fireEvent.click(screen.getByRole('button', { name: 'Edit salary' }));
    expect(screen.queryByText(/hours add nothing/)).toBeNull();
    fireEvent.change(screen.getByLabelText('Overtime hours'), { target: { value: '5' } });
    const warned = !!screen.queryByText(/hours add nothing/); unmount(); return warned;
  };
  expect(await open(SETTINGS.components)).toBe(true);
  expect(await open([{ id: 'overtime', label: 'Overtime', kind: 'earning', enabled: true, mode: 'hourly', value: 50 }])).toBe(false);
});

it('corrects a slip from before the workflow from today’s attendance, keeping its advance', async () => {
  const old = { id: 'old1', userId: 'u1', name: 'Sample Employee', month: '2026-10', base: 20000, gross: 20000, present: 6, absent: 20, workingDays: 26, deduction: 15384.6, advanceDeduction: 500, net: 4115.4 };
  const row = { ...SLIP, persisted: old, unpaidDays: 5, present: 21, deduction: 3846.15, advanceDeduction: 0 };
  api.workflowPreview.mockResolvedValue({ ...DATA, rows: [row] });
  api.payrollSlips.mockResolvedValue([]);
  api.editSlip.mockImplementation(async (_id, body) => ({ ...old, ...body, edited: true }));
  renderScreen(PayrollWorkspace);
  expect(await screen.findByText(/Attendance now says 5 unpaid days/)).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'View slip' }));
  fireEvent.click(screen.getByTestId('slip-edit-btn'));
  fireEvent.click(screen.getByRole('button', { name: 'Use attendance' }));
  expect(screen.getByRole('dialog').querySelector('.payroll-net strong').textContent).toBe('₹15,653.85'); // the slip follows
  expect(api.editSlip).not.toHaveBeenCalled();
  fireEvent.click(screen.getByTestId('slip-save'));
  await waitFor(() => expect(api.editSlip).toHaveBeenCalledWith('old1', expect.objectContaining({ gross: 20000, present: 21, absent: 5, deduction: 3846.15, advanceDeduction: 500, net: 15653.85 })));
});

it('locks approved salary and records payment before release', async () => {
  const approved = { ...SLIP, status: 'approved', version: 3 };
  api.workflowPreview.mockResolvedValue({ ...DATA, rows: [{ ...approved, persisted: approved }] });
  api.workflowAction.mockImplementation(async (_id, action, body) => ({ ...approved, status: action === 'payment' ? 'paid' : 'released', version: 4, payment: body }));
  renderScreen(PayrollWorkspace); await screen.findByText('Sample Employee');
  fireEvent.click(screen.getByRole('button', { name: 'View slip' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.queryByRole('button', { name: 'Edit salary' })).toBeNull();
  fireEvent.change(dialog.getByLabelText('Transaction reference'), { target: { value: 'BANK-TEST-001' } });
  fireEvent.click(dialog.getByRole('button', { name: 'Record payment' }));
  await waitFor(() => expect(api.workflowAction).toHaveBeenCalledWith('salary1', 'payment', expect.objectContaining({ version: 3, mode: 'Bank Transfer', reference: 'BANK-TEST-001' })));
  fireEvent.click(await dialog.findByRole('button', { name: 'Release salary slip to employee' }));
  await waitFor(() => expect(api.workflowAction).toHaveBeenCalledWith('salary1', 'release', { version: 4 }));
});

it('read-only payroll viewers have no write or settings controls', async () => {
  api.workflowSettings.mockResolvedValue({ settings: SETTINGS, canWrite: false, canApprove: false });
  renderScreen(PayrollWorkspace); await screen.findByText('Sample Employee');
  expect(screen.queryByRole('button', { name: 'Generate salary drafts' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Payroll settings' })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: 'View slip' }));
  expect(screen.queryByRole('button', { name: 'Edit salary' })).toBeNull();
  expect(screen.queryByRole('button', { name: 'Mark reviewed' })).toBeNull();
});

it('employees can view the released payslip with all deductions and payment details', async () => {
  api.mePayroll.mockResolvedValue([{ ...SLIP, status: 'released', payment: { date: '2026-12-25', mode: 'Bank Transfer', reference: 'BANK-001' } }]);
  renderScreen(MySalaryPage);
  fireEvent.click(await screen.findByRole('button', { name: 'View / Download' }));
  const dialog = within(screen.getByRole('dialog'));
  expect(dialog.getByText('Late Minutes Deduction')).toBeTruthy();
  expect(dialog.getByText('₹38.46')).toBeTruthy();
  expect(dialog.getByText('₹17,692.31')).toBeTruthy();
  expect(dialog.getByText('BANK-001')).toBeTruthy();
  expect(dialog.getByRole('button', { name: 'Print' })).toBeTruthy();
  expect(dialog.getByRole('button', { name: 'Download PDF' })).toBeTruthy();
});

it('PDF exports the full totals and print uses the very same page', async () => {
  await downloadPayrollSlip(SLIP);
  const doc = JSON.stringify(api.pdf.mock.calls[0][0]);
  expect(doc).toContain('₹17,692.31'); expect(doc).toContain('₹3,576.92'); expect(doc).toContain('Late Minutes Deduction');
  expect(api.download).toHaveBeenCalledWith('Salary_TEST-001_2026-12.pdf');
  const popup = { close: vi.fn() };
  const open = vi.spyOn(window, 'open').mockReturnValue(popup);
  const printing = printPayrollSlip(SLIP);
  expect(open).toHaveBeenCalledOnce(); // on the click, or the browser blocks it
  await printing;
  expect(JSON.stringify(api.pdf.mock.calls[1][0])).toBe(doc);
  expect(api.print).toHaveBeenCalledWith({}, popup); open.mockRestore();
});

it('keeps other income on its own line, and an older slip as it was saved', () => {
  expect(slipLines({ ...SLIP, otherIncome: 750 }).earnings).toEqual(expect.arrayContaining([['Incentive', 500], ['Other Income', 750]]));
  expect(slipLines(SLIP).earnings).toContainEqual(['Incentive / Other Income', 500]);
});

it('always fits one page, with every allowance and provision switched on', async () => {
  const part = (kind, n) => Array.from({ length: n }, (_, i) => ({ kind, label: `Employee State Insurance (ESIC) ${kind} ${i}`, amount: 1234.56 }));
  await downloadPayrollSlip({ ...SLIP, otherIncome: 750, name: 'Venkatanarasimharajuvaripeta Subramaniam Iyer', designation: 'Senior Production and Quality Control Manager', perHour: 76.9, perMinute: 1.28,
    company: { name: 'Sample Printing and Packaging Private Limited', address: 'Shop 12, Ground Floor, Sample Industrial Estate, Opposite Railway Station Road, Andheri East, Mumbai, Maharashtra 400069, India' },
    payment: { date: '2026-12-25', mode: 'Bank Transfer', reference: 'BANKTRANSFERREFERENCE000123456789' }, components: [...part('earning', 5), ...part('deduction', 5), ...part('employer', 3)] });
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const pdfMake = require('pdfmake/build/pdfmake');
  pdfMake.vfs = require('pdfmake/build/vfs_fonts');
  let pages = 0;
  const buffer = await new Promise(resolve => pdfMake.createPdf({ ...api.pdf.mock.calls[0][0], footer: (_, all) => { pages = all; return ''; } }).getBuffer(resolve));
  expect(pages).toBe(1);
  if (process.env.PAYROLL_QA_PDF) (await import('node:fs')).writeFileSync(process.env.PAYROLL_QA_PDF.replace('.pdf', '-full.pdf'), buffer);
}, 15000);

it('renders the payslip with real embedded PDF fonts', async () => {
  await downloadPayrollSlip(SLIP);
  const definition = api.pdf.mock.calls[0][0];
  const { createRequire } = await import('node:module');
  const require = createRequire(import.meta.url);
  const pdfMake = require('pdfmake/build/pdfmake');
  pdfMake.vfs = require('pdfmake/build/vfs_fonts');
  const buffer = await new Promise(resolve => pdfMake.createPdf(definition).getBuffer(resolve));
  expect(buffer.subarray(0, 4).toString()).toBe('%PDF');
  expect(buffer.length).toBeGreaterThan(5000);
  // Optional local visual-QA artifact, containing sample data only.
  if (process.env.PAYROLL_QA_PDF) (await import('node:fs')).writeFileSync(process.env.PAYROLL_QA_PDF, buffer);
}, 15000);
