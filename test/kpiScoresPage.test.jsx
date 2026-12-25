import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import KpiScoresPage from '../src/pages/KpiScoresPage';
import { kpiApi } from '../src/services/api';
import { isSectionHidden } from '../src/config/access';
import { renderScreen, STAFF } from './renderScreen';
import { socket } from '../src/services/realtime';

const employees = [
  { userId: 'e1', name: 'Asha', designation: 'Designer', department: 'Design', total: 90, outOf: 100, rows: [{ id: 'completion', label: 'Task completion', source: 'auto', weight: 100, target: 100, value: 90, effectiveWeight: 100, marks: 90, applied: true }], skipped: [] },
  { userId: 'e2', name: 'Bilal', designation: 'Developer', department: 'IT', total: 75, outOf: 100, awaitingManualRating: true, skipped: ['quality'], rows: [{ id: 'quality', label: 'Quality', source: 'manual', weight: 25, target: null, value: null, applied: false, marks: 0 }] },
  { userId: 'e3', name: 'Charu', designation: 'IT Intern', department: 'IT', total: null, reason: 'No scorecard has been set up for IT Intern.' },
  { userId: 'e4', name: 'Dev', designation: 'Developer', department: 'IT', total: 0, rows: [{ id: 'completion', label: 'Task completion', source: 'auto', weight: 100, target: 100, value: 0, effectiveWeight: 100, marks: 0, applied: true }], skipped: [] },
];

afterEach(() => vi.restoreAllMocks());

it('shows measured and missing scores accurately and filters the management view', async () => {
  vi.spyOn(kpiApi, 'scores').mockResolvedValue({ scores: employees });
  renderScreen(KpiScoresPage);
  await screen.findByText('Asha');
  const row = (name) => screen.getByText(name).closest('tr');
  expect(within(row('Asha')).getByText('90')).toBeTruthy();
  expect(within(row('Bilal')).getByText('Provisional')).toBeTruthy();
  expect(within(row('Charu')).getByText('Scorecard required')).toBeTruthy();
  expect(within(row('Dev')).getByText('0')).toBeTruthy();
  fireEvent.click(within(row('Bilal')).getByRole('button', { name: /View KPI details/ }));
  const details = screen.getByRole('dialog', { name: 'KPI details for Bilal' });
  expect(within(details).getByText('Quality')).toBeTruthy();
  expect(within(details).getByText('Pending')).toBeTruthy();
  fireEvent.click(within(details).getByRole('button', { name: 'Close KPI details' }));
  fireEvent.change(screen.getByLabelText('Filter by department'), { target: { value: 'IT' } });
  expect(screen.queryByText('Asha')).toBeNull();
  expect(screen.getByText('Bilal')).toBeTruthy();
  fireEvent.change(screen.getByLabelText('Filter by KPI status'), { target: { value: 'Scorecard required' } });
  expect(screen.getByText('Charu')).toBeTruthy();
  expect(screen.queryByText('Bilal')).toBeNull();
});

it('shows an automatically assigned SOP score as provisional with the evidence coverage and original role weights', async () => {
  vi.spyOn(kpiApi, 'scores').mockResolvedValue({ scores: [{ ...employees[0], name: 'Intern', designation: 'IT Development Intern', total: 100,
    automaticSop: true, approvalStatus: 'pending', sopDocumentId: 'MPW-SOP-013', sopDesignation: 'IT Development Intern', sopVersion: '1.0', coveredWeight: 25, earnedMarks: 25 }] });
  renderScreen(KpiScoresPage, { auth: STAFF });
  await screen.findByText('Intern');
  expect(within(screen.getByText('Intern').closest('tr')).getByText('Provisional')).toBeTruthy();
  expect(screen.getByText('25 / 100 marks covered')).toBeTruthy();
  expect(screen.getByText('Automatic · MPW-SOP-013')).toBeTruthy();
  fireEvent.click(screen.getByLabelText('View KPI details for Intern'));
  const details = screen.getByRole('dialog', { name: 'KPI details for Intern' });
  expect(within(details).getByText(/Evidence covers 25 of 100 allocated marks/)).toBeTruthy();
  expect(within(details).getByText(/initial 30-day baseline/)).toBeTruthy();
});

it('lets a manager give the marks the CRM cannot measure', async () => {
  const waiting = { ...employees[1], canRate: true, ratingMonth: '2026-12', rows: [{ ...employees[1].rows[0], ratingMax: 5, rating: null }, { ...employees[1].rows[0], id: 'team', label: 'Teamwork', ratingMax: 5, rating: { value: 3, byName: 'Asha', note: null } }] };
  const fetch = vi.spyOn(kpiApi, 'scores').mockResolvedValue({ scores: [employees[0], waiting] });
  const rate = vi.spyOn(kpiApi, 'rate').mockResolvedValue({ ok: true });
  renderScreen(KpiScoresPage);
  await screen.findByText('Asha');
  fireEvent.click(screen.getByLabelText('View KPI details for Asha'));
  expect(screen.queryByText(/Your ratings for/)).toBeNull();
  fireEvent.click(screen.getByLabelText('Close KPI details'));
  fireEvent.click(screen.getByLabelText('View KPI details for Bilal'));
  screen.getByText('Your ratings for December 2026');
  fireEvent.change(screen.getByLabelText(/^Quality/), { target: { value: '4' } });
  fireEvent.click(screen.getByText('Save ratings'));
  // Only what was changed goes up: the other mark stays under the name that gave it.
  await waitFor(() => expect(rate).toHaveBeenCalledWith('e2', { month: '2026-12', note: '', ratings: { quality: 4 } }));
  await waitFor(() => expect(fetch).toHaveBeenCalledTimes(2));
});

it('uses the selected period and follows the server-scoped employee view', async () => {
  const fetch = vi.spyOn(kpiApi, 'scores').mockResolvedValue({ scores: employees.slice(0, 1) });
  renderScreen(KpiScoresPage, { auth: STAFF });
  await screen.findByText('Asha');
  expect(screen.queryByText('Bilal')).toBeNull();
  expect(screen.queryByRole('button', { name: 'Configure scorecards' })).toBeNull();
  fireEvent.change(screen.getByLabelText('KPI start date'), { target: { value: '2026-01-01' } });
  fireEvent.change(screen.getByLabelText('KPI end date'), { target: { value: '2026-01-31' } });
  await waitFor(() => expect(fetch).toHaveBeenLastCalledWith({ from: '2026-01-01', to: '2026-01-31' }));
  expect(isSectionHidden('/kpi-scores', { role: 'customer' })).toBe(true);
  expect(isSectionHidden('/kpi-scores', { role: 'staff', active: false })).toBe(true);
  expect(isSectionHidden('/kpi-scores', { role: 'manager' })).toBe(false);
});

it('updates scores after task/report changes and reconnect, and removes listeners on exit', async () => {
  const on = vi.spyOn(socket, 'on');
  const off = vi.spyOn(socket, 'off');
  const scores = vi.spyOn(kpiApi, 'scores').mockResolvedValue({ scores: employees.slice(0, 1) });
  const { unmount } = renderScreen(KpiScoresPage, { auth: STAFF });
  await screen.findByText('Asha');
  const changed = on.mock.calls.find(([name]) => name === 'data:change')[1];
  const connected = on.mock.calls.find(([name]) => name === 'connect')[1];
  changed({ path: 'mpw/invoices' });
  expect(scores).toHaveBeenCalledTimes(1);
  changed({ path: 'mpw/dailyTasks/task-1' });
  changed({ path: 'mpw/dailyReports' });
  await waitFor(() => expect(scores).toHaveBeenCalledTimes(2));
  connected();
  await waitFor(() => expect(scores).toHaveBeenCalledTimes(3));
  unmount();
  expect(off).toHaveBeenCalledWith('data:change', changed);
  expect(off).toHaveBeenCalledWith('connect', connected);
});

it('lets management configure an approved designation card and reload calculated scores', async () => {
  const scores = vi.spyOn(kpiApi, 'scores').mockResolvedValue({ scores: employees });
  vi.spyOn(kpiApi, 'metrics').mockResolvedValue({ metrics: [{ key: 'tasks.completionRate', label: 'Daily task completion', better: 'higher' }] });
  vi.spyOn(kpiApi, 'scorecards').mockResolvedValue({ scorecards: [] });
  const save = vi.spyOn(kpiApi, 'saveScorecard').mockResolvedValue({ ok: true });
  renderScreen(KpiScoresPage);
  await screen.findByText('Charu');
  fireEvent.click(screen.getByRole('button', { name: 'Configure scorecard for IT Intern' }));
  const dialog = screen.getByRole('dialog', { name: 'Configure KPI scorecard' });
  await within(dialog).findByText('Performance parameters');
  fireEvent.change(within(dialog).getByLabelText('Parameter name'), { target: { value: 'Completion' } });
  fireEvent.change(within(dialog).getByLabelText('Weight'), { target: { value: '100' } });
  fireEvent.change(within(dialog).getByLabelText('CRM metric'), { target: { value: 'tasks.completionRate' } });
  fireEvent.change(within(dialog).getByLabelText('Target', { exact: true }), { target: { value: '100' } });
  fireEvent.click(within(dialog).getByRole('button', { name: 'Save scorecard' }));
  await waitFor(() => expect(save).toHaveBeenCalledWith('IT Intern', expect.objectContaining({ parameters: [expect.objectContaining({ label: 'Completion', weight: '100', target: '100', metric: 'tasks.completionRate' })] })));
  await waitFor(() => expect(scores).toHaveBeenCalledTimes(2));
});
