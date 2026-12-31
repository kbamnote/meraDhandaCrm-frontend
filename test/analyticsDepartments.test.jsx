import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen';
import AnalyticsPage from '../src/pages/AnalyticsPage';
import RoleDashboard from '../src/pages/RoleDashboard';
import Sidebar from '../src/components/layout/Sidebar';
import { useLocation } from 'react-router-dom';
import { analyticsDepartments, isSectionHidden } from '../src/config/access';
import { accountingApi, analyticsApi, ledgerApi, stockApi } from '../src/services/api';
import AccountingDashboard from '../src/pages/accounting/AccountingDashboardPage';
import { figure } from '../src/components/analytics/text';
import { periodChoices, periodDates, periodName, periodWord } from '../src/components/analytics/period';

const { lists } = vi.hoisted(() => ({ lists: {} }));
vi.mock('../src/services/realtime', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, authSocket: () => {}, ref: (_d, path) => ({ path }),
  onValue: (at, cb) => { cb({ val: () => lists[at.path] || {} }); return () => {}; },
}));
const pick = (value) => fireEvent.change(screen.getByTestId('period-pick'), { target: { value } });

const REPLY = {
  department: 'production', from: '2026-12-01', to: '2026-12-24',
  now: [{ key: 'openJobs', value: 7 }, { key: 'lateJobs', value: 2, tone: 'red' }],
  period: [{ key: 'delivered', value: 5 }, { key: 'onTime', value: null, unit: 'pct' }],
  bars: { key: 'byStage', items: [{ key: 'stage_qc', value: 3 }] },
  list: { key: 'lateJobs', rows: [{ id: 'j1', title: 'J-1 · Sharma', note: 'stage_qc', date: '2026-12-20' }] },
};
const person = (role, permissions = {}) => ({ uid: 'x', role, permissions, active: true, name: 'X' });

describe('departments in Analytics', () => {
  beforeEach(() => { vi.restoreAllMocks(); });

  it('gives each person only the departments they may open', () => {
    expect(analyticsDepartments(person('owner'))).toEqual(['overview', 'design', 'production', 'sales', 'accounts', 'hr', 'teams', 'system', 'activity']);
    expect(analyticsDepartments(person('hr'))).not.toContain('activity');
    expect(analyticsDepartments(person('hr'))).not.toContain('system');
    expect(analyticsDepartments(person('manager'))).not.toContain('system');
    expect(analyticsDepartments(person('hr'))).toEqual(['hr']);
    expect(analyticsDepartments(person('designer'))).toEqual([]);
    expect(analyticsDepartments(person('sales', { 'production.read': true }))).toEqual(['production']);
    expect(analyticsDepartments(person('manager'))).not.toContain('hr');
    expect(isSectionHidden('/analytics', person('designer'))).toBe(true);
    expect(isSectionHidden('/analytics', person('hr'))).toBe(false);
  });

  it('opens the department in the address and shows its figures', async () => {
    const ask = vi.spyOn(analyticsApi, 'department').mockResolvedValue(REPLY);
    renderScreen(AnalyticsPage, { auth: OWNER, route: '/analytics?department=production' });
    await waitFor(() => expect(screen.getByTestId('figure-openJobs')).toBeTruthy());
    fireEvent.click(screen.getByTestId('eye-all'));
    expect(screen.getByTestId('figure-openJobs').textContent).toBe('7');
    expect(screen.getByTestId('figure-onTime').textContent).toBe('—');
    expect(screen.getByText('J-1 · Sharma')).toBeTruthy();
    expect(ask.mock.calls[0][0]).toBe('production');
    pick(`month.${periodChoices('month')[1]}`);
    await waitFor(() => expect(ask.mock.calls.at(-1)[1]).toEqual(periodDates('lastMonth')));
  });

  it('has a dropdown each for department and time, for phones', async () => {
    const ask = vi.spyOn(analyticsApi, 'department').mockResolvedValue(REPLY);
    renderScreen(AnalyticsPage, { auth: OWNER, route: '/analytics?department=production' });
    fireEvent.change(screen.getByRole('combobox', { name: /Department/ }), { target: { value: 'design' } });
    await waitFor(() => expect(ask.mock.calls.at(-1)[0]).toBe('design'));
    fireEvent.change(screen.getByRole('combobox', { name: /Time/ }), { target: { value: 'fy' } });
    await waitFor(() => expect(ask.mock.calls.at(-1)).toEqual(['design', periodDates('fy')]));
  });

  it('says so when the figures cannot be loaded, instead of showing zeros', async () => {
    vi.spyOn(analyticsApi, 'department').mockRejectedValue(new Error('down'));
    renderScreen(AnalyticsPage, { auth: OWNER, route: '/analytics?department=design' });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.queryByTestId('figure-inDesign')).toBeNull();
  });

  it('starts owners and admins on Analytics, first in their menu in place of Dashboard', () => {
    const Where = () => <><RoleDashboard /><i data-testid="at">{useLocation().pathname}</i></>;
    renderScreen(Where, { auth: OWNER, route: '/admin' });
    expect(screen.getByTestId('at').textContent).toBe('/analytics');
    const { container } = renderScreen(Sidebar, { auth: OWNER, route: '/analytics', props: { open: true } });
    const links = [...container.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
    expect(links[0]).toBe('/analytics');
    expect(links.filter((l) => l === '/analytics')).toHaveLength(1);
    expect(links).not.toContain('/admin');
  });

  it('leaves everyone else on their own Dashboard', () => {
    const auth = { ...OWNER, profile: person('manager'), user: { uid: 'x' } };
    const { container } = renderScreen(Sidebar, { auth, route: '/admin', props: { open: true } });
    const links = [...container.querySelectorAll('nav a')].map((a) => a.getAttribute('href'));
    expect(links[0]).toBe('/admin');
    expect(links.filter((l) => l === '/analytics').length).toBeLessThan(2);
  });

  it('works out the dates by the shop calendar', () => {
    const at = Date.parse('2027-01-01T00:10:00+05:30');
    expect(periodDates('month', at)).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(periodDates('lastMonth', at)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodDates('fy', at)).toEqual({ from: '2026-04-01', to: '2027-01-01' });
    expect(periodDates('quarter', at)).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(periodDates('quarter.2026-10', at)).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    expect(periodDates('fy.2023-04', at)).toEqual({ from: '2023-04-01', to: '2024-03-31' });
    expect(periodDates('month.2024-02', at)).toEqual({ from: '2024-02-01', to: '2024-02-29' });
    expect(periodDates('custom.2026-10-03.2026-11-20', at)).toEqual({ from: '2026-10-03', to: '2026-11-20' });
    expect(periodDates('all', at)).toEqual({});
    // Anything unreadable, back to front or not begun yet falls back to the present.
    for (const bad of ['', 'nonsense', 'month.2026-13', 'month.2030-05', 'custom.2026-11-20.2026-10-03', 'custom.2026-02-31.2026-03-01']) {
      expect(periodDates(bad, at)).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    }
    expect(figure(123456, 'money')).toBe('₹1,23,456');
  });

  it('offers each month, quarter and financial year with no day missed or counted twice', () => {
    const at = Date.parse('2026-12-31T12:00:00+05:30');
    for (const kind of ['month', 'quarter', 'fy']) {
      const spans = periodChoices(kind, 'all', at).map((start) => periodDates(periodWord(kind, start, at), at));
      expect(spans[0].to).toBe('2026-12-31');
      spans.slice(1).forEach((span, i) => expect(Date.parse(spans[i].from) - Date.parse(span.to)).toBe(86400000));
    }
    expect(periodWord('month', '2026-12', at)).toBe('month');
    expect(periodWord('fy', '2025-04', at)).toBe('fy.2025-04');
    expect(periodChoices('month', 'month.2016-05', at).at(-1)).toBe('2016-05');
    expect([periodName('month', '2026-11'), periodName('quarter', '2026-10'), periodName('fy', '2026-04')])
      .toEqual(['November 2026', 'Oct – Dec 2026', '2026-27']);
  });

  it('has everything in one dropdown, and reads the figures again for each choice', async () => {
    const ask = vi.spyOn(analyticsApi, 'department').mockResolvedValue(REPLY);
    renderScreen(AnalyticsPage, { auth: OWNER, route: '/analytics?department=production' });
    const box = screen.getByTestId('period-filter');
    expect(box.querySelectorAll('select')).toHaveLength(1);
    expect(box.querySelectorAll('optgroup')).toHaveLength(3);
    expect(box.querySelectorAll('button')).toHaveLength(0);
    expect(box.querySelector('option[value="all"]')).toBeNull();
    const quarter = `quarter.${periodChoices('quarter')[3]}`;
    pick(quarter);
    await waitFor(() => expect(ask.mock.calls.at(-1)[1]).toEqual(periodDates(quarter)));
    expect(screen.getByTestId('period-pick').value).toBe(quarter);
    pick('custom');
    expect(screen.getByTestId('period-from').value).toBe(periodDates(quarter).from);
    const before = ask.mock.calls.length;
    fireEvent.change(screen.getByTestId('period-from'), { target: { value: '2026-05-10' } });
    fireEvent.change(screen.getByTestId('period-to'), { target: { value: '2026-05-01' } });
    expect(screen.getByTestId('period-show').disabled).toBe(true);
    expect(screen.getByRole('alert')).toBeTruthy();
    fireEvent.change(screen.getByTestId('period-to'), { target: { value: '2026-06-15' } });
    expect(ask.mock.calls.length).toBe(before); // nothing is read until Show
    fireEvent.click(screen.getByTestId('period-show'));
    await waitFor(() => expect(ask.mock.calls.at(-1)).toEqual(['production', { from: '2026-05-10', to: '2026-06-15' }]));
    // Another department keeps the dates.
    fireEvent.click(screen.getByTestId('tab-design'));
    await waitFor(() => expect(ask.mock.calls.at(-1)).toEqual(['design', { from: '2026-05-10', to: '2026-06-15' }]));
  });

  it('counts only the chosen dates on Accounts, and leaves what stands today alone', async () => {
    lists['mpw/invoices'] = {
      a: { type: 'invoice', date: '2026-10-01', total: 100, paidAmount: 40 }, b: { type: 'invoice', date: '2026-12-31', total: 200, paidAmount: 0 },
      c: { type: 'invoice', date: '2026-09-30', total: 1000, paidAmount: 0 }, d: { type: 'invoice', date: '2026-11-05', total: 5000, paidAmount: 0, status: 'void' },
    };
    lists['mpw/purchaseOrders'] = { p: { status: 'received', date: '2026-11-01', total: 70 }, q: { status: 'received', date: '2026-08-01', total: 700 } };
    lists['mpw/expenses'] = { e: { date: '2026-12-01', amount: 9 }, f: { date: '2025-12-01', amount: 90 } };
    for (const name of ['accounts', 'entries', 'cashFlow']) vi.spyOn(ledgerApi, name).mockResolvedValue(name === 'accounts' ? [{ key: 'cash', balance: 33 }] : { entries: [], series: [] });
    for (const name of ['alerts', 'ledger', 'reminders']) vi.spyOn(accountingApi, name).mockResolvedValue(name === 'alerts' ? { overdue: [], lowStock: [] } : []);
    vi.spyOn(stockApi, 'valuation').mockResolvedValue({ total: 0 });
    const pnl = vi.spyOn(ledgerApi, 'pnl').mockResolvedValue({ profit: 21 });
    const values = (box) => Object.fromEntries([...box.container.querySelectorAll('.kpi')].map((k) => [k.querySelector('.crm-stat-label').textContent, k.querySelector('.crm-stat-value').textContent]));

    const quarter = renderScreen(AccountingDashboard, { auth: OWNER, props: { period: 'custom.2026-10-01.2026-12-31' } });
    await waitFor(() => expect(values(quarter)).toMatchObject({ Sales: '₹300', Purchases: '₹70', Expenses: '₹9', Profit: '₹21', Invoices: '2', Receivables: '₹1,260', 'Cash in Hand': '₹33' }));
    expect(pnl.mock.calls.at(-1)[0]).toEqual({ from: '2026-10-01', to: '2026-12-31' });
    quarter.unmount();

    pnl.mockRejectedValue(new Error('down'));
    const all = renderScreen(AccountingDashboard, { auth: OWNER, props: { period: 'all' } });
    await waitFor(() => expect(values(all)).toMatchObject({ Sales: '₹1,300', Purchases: '₹770', Expenses: '₹99', Profit: '—', Invoices: '3', Receivables: '₹1,260' }));
    expect(pnl.mock.calls.at(-1)[0]).toEqual({});
  });

  it('has no dates to pick where the figures do not follow them', () => {
    renderScreen(AnalyticsPage, { auth: OWNER, route: '/analytics?department=activity' });
    expect(screen.queryByTestId('period-filter')).toBeNull();
  });
});
