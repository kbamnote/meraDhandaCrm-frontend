/** One design of salary slip, and what the staff screens show of a person's day. */
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { OWNER, renderScreen } from './renderScreen';
import StaffSalarySlipModal from '../src/components/common/StaffSalarySlipModal';
import { slipLines, slipView } from '../src/components/common/PayrollSlip';
import HrPayrollPage from '../src/pages/HrPayrollPage';
import StaffPage from '../src/pages/StaffPage';
import EmployeeProfile from '../src/components/employee/EmployeeProfile';
import { dailyTasksApi, employeesApi, hrApi } from '../src/services/api';

afterEach(() => vi.restoreAllMocks());

const OLD = { id: 's1', userId: 'u1', name: 'Ramesh', month: '2026-10', base: 26000, gross: 26000, perDay: 1000, workingDays: 26, present: 24, absent: 2, deduction: 2000, advanceDeduction: 1000, net: 23000 };

it('an old slip keeps its amounts and does not claim what was never recorded', () => {
  const slip = slipView(OLD, { month: '2026-10' });
  expect(slip).toMatchObject({ base: 26000, gross: 26000, totalDeductions: 3000, net: 23000, unpaidDays: 2 });
  expect(slip.perHour).toBeUndefined();
  expect(slipLines(slip).deductions.map((row) => row[1])).toEqual([2000, 1000]);
  const current = { workflowVersion: 2, status: 'released', net: 5 };
  expect(slipView(current)).toBe(current);
});

it('an old slip opens in the new design', async () => {
  vi.spyOn(hrApi, 'payrollSlips').mockResolvedValue([]);
  renderScreen(StaffSalarySlipModal, { auth: OWNER, props: { open: true, record: OLD, period: { month: '2026-10' }, company: 'Test Co', onClose: () => {} } });
  const slip = within(await screen.findByRole('dialog'));
  expect(slip.getByText('Attendance summary')).toBeTruthy();
  expect(slip.getByText('October 2026')).toBeTruthy();
  expect(slip.getByText('Test Co')).toBeTruthy();
  expect(slip.getAllByText('₹23,000.00')).toHaveLength(1);
  expect(slip.queryByText(/NOT RELEASED/)).toBeNull();
  expect(slip.getAllByRole('button', { name: 'Download PDF' })).toHaveLength(1);
});

it('payroll no longer has the second calculator at the bottom', async () => {
  vi.spyOn(hrApi, 'workflowSettings').mockResolvedValue({ canWrite: true, settings: {} });
  vi.spyOn(hrApi, 'workflowPreview').mockResolvedValue({ period: { from: '2026-11-15', to: '2026-12-14' }, settings: { calculationDays: 26, dailyHours: 10 }, rows: [] });
  renderScreen(HrPayrollPage, { auth: OWNER });
  await screen.findByText('No employees found.');
  expect(screen.queryByText(/Custom date preview|Custom attendance preview/)).toBeNull();
});

it('the staff list shows faces and today\'s work, and a letter when a photo is gone', async () => {
  vi.spyOn(employeesApi, 'list').mockResolvedValue([
    { id: 'u1', name: 'Ramesh', avatar: 'https://x.com/hr.jpg', otherPhoto: 'https://x.com/own.jpg', documents: 0, active: true },
    { id: 'u2', name: 'Sita', documents: 0, active: true }]);
  vi.spyOn(dailyTasksApi, 'reportCards').mockResolvedValue({ cards: [{ userId: 'u1', assigned: 5, completed: 2 }] });
  renderScreen(StaffPage, { auth: OWNER });
  const [ramesh, sita] = await screen.findAllByTestId('staff-block');
  await waitFor(() => expect(within(ramesh).getByTestId('staff-today').textContent).toContain('2/5'));
  expect(ramesh.querySelector('img').src).toBe('https://x.com/hr.jpg');
  fireEvent.error(ramesh.querySelector('img'));
  expect(ramesh.querySelector('img').src).toBe('https://x.com/own.jpg');
  fireEvent.error(ramesh.querySelector('img'));
  expect(ramesh.querySelector('img')).toBeNull();
  expect(within(ramesh).getByText('R')).toBeTruthy();
  expect(within(sita).getByText('S')).toBeTruthy();
});

it('a profile shows that person\'s daily tasks', async () => {
  vi.spyOn(employeesApi, 'get').mockResolvedValue({ person: { id: 'u1', name: 'Ramesh', active: true }, can: { sections: [] }, personal: {}, employment: {}, documents: [], sops: [] });
  vi.spyOn(employeesApi, 'month').mockResolvedValue({ tasks: { all: 1, completed: 0 }, recentTasks: [] });
  const cards = vi.spyOn(dailyTasksApi, 'reportCards').mockResolvedValue({ cards: [{ assigned: 1, completed: 0, tasks: [{ id: 't1', title: 'Print banners', status: 'pending', carriedDays: 2 }], routineTasks: [{ id: 't2', title: 'Clean the machine', status: 'completed' }] }] });
  renderScreen(EmployeeProfile, { auth: OWNER, props: { id: 'u1' } });
  fireEvent.click(await screen.findByTestId('tab-tasks'));
  const day = await screen.findByTestId('day-tasks');
  expect(day.textContent).toContain('Print banners');
  expect(day.textContent).toContain('Clean the machine');
  expect(cards.mock.calls[0][0]).toMatchObject({ assignedTo: 'u1' });
});
