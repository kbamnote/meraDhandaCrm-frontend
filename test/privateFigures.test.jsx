/** Analytics keeps its figures behind dots until someone presses an eye. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen';
import AnalyticsPage from '../src/pages/AnalyticsPage';
import DepartmentDashboard from '../src/components/analytics/DepartmentDashboard';
import { ColumnChart, Kpi, Section } from '../src/components/common/DashboardCharts';
import { HiddenBox, PrivateFigures, PrivateText } from '../src/components/common/PrivateFigures';
import { analyticsApi } from '../src/services/api';

const DEPT = {
  department: 'production', from: '2026-12-01', to: '2026-12-24',
  now: [{ key: 'openJobs', value: 7431 }, { key: 'lateJobs', value: 8642, tone: 'red' }], period: [],
  bars: { key: 'byStage', items: [{ key: 'stage_qc', value: 9753 }] },
  people: { columns: [{ key: 'delivered' }], rows: [{ id: 'p1', name: 'Asha', delivered: 6420 }] },
};
const OVER = {
  kpis: { revenue: 314379, collected: 0, outstanding: 0, profit: -5511, jobsTotal: 1, delivered: 1, leads: 1, conversion: 1 },
  jobsByStage: { qc: 2 }, salesFunnel: { total: 1, won: 1, lost: 0, pending: 0 }, monthlyRevenue: [{ month: '2026-12', revenue: 777123 }],
  departments: [{ department: 'Print', staffCount: 4321, tasksCompleted: 5, tasksTotal: 9, tasksOverdue: 3, dailyReportsSubmitted: 6, presentDays: 1, lateDays: 1, halfDays: 0, employees: [] }],
};
const digits = (el) => el.textContent.replace(/\D/g, '');
const open = async (route) => {
  vi.spyOn(analyticsApi, 'department').mockResolvedValue(DEPT);
  vi.spyOn(analyticsApi, 'overview').mockResolvedValue(OVER);
  vi.spyOn(analyticsApi, 'pipeline').mockResolvedValue({ total: 4567 });
  const view = renderScreen(AnalyticsPage, { auth: OWNER, route });
  await waitFor(() => expect(screen.queryAllByRole('button', { name: /^Show: / }).length).toBeGreaterThan(0));
  return view;
};
const html = (view) => view.container.innerHTML;

describe('hidden figures in Analytics', () => {
  beforeEach(() => { vi.restoreAllMocks(); localStorage.setItem('md_lang', 'en'); });

  it('starts hidden, with nothing left in the page, its colours or its bars', async () => {
    const view = await open('/analytics?department=production');
    ['7,431', '8,642', '9,753', '6,420', '7431'].forEach((n) => expect(html(view)).not.toContain(n));
    expect(screen.getByTestId('figure-lateJobs').parentElement.style.color).toBe('');
    expect(view.container.querySelector('.bar-track>span').style.width).toMatch(/^0/);
    expect(screen.getByText('Asha')).toBeTruthy();
  });

  it('shows one box by its own eye, and hides it again', async () => {
    const view = await open('/analytics?department=production');
    fireEvent.click(screen.getByRole('button', { name: 'Show: Open jobs' }));
    expect(screen.getByTestId('figure-openJobs').textContent).toBe('7,431');
    expect(html(view)).not.toContain('8,642');
    fireEvent.click(screen.getByRole('button', { name: 'Hide: Open jobs' }));
    expect(html(view)).not.toContain('7,431');
  });

  it('shows and hides everything from the top, overruling single boxes', async () => {
    const view = await open('/analytics?department=production');
    fireEvent.click(screen.getByRole('button', { name: 'Show: Open jobs' }));
    fireEvent.click(screen.getByTestId('eye-all'));
    ['7,431', '8,642', '9,753', '6,420'].forEach((n) => expect(html(view)).toContain(n));
    fireEvent.click(screen.getByRole('button', { name: 'Hide: Open jobs' }));
    expect(html(view)).not.toContain('7,431');
    fireEvent.click(screen.getByTestId('eye-all'));
    ['7,431', '8,642', '9,753', '6,420'].forEach((n) => expect(html(view)).not.toContain(n));
  });

  it('covers the overview: money, the job tiles and the chart hover text', async () => {
    const view = await open('/analytics?department=overview');
    await waitFor(() => expect(screen.getByTestId('figure-revenue')).toBeTruthy());
    ['3,14,379', '5,511', '7,77,123', '4567'].forEach((n) => expect(html(view)).not.toContain(n));
    fireEvent.click(screen.getByTestId('eye-all'));
    ['3,14,379', '5,511', '7,77,123'].forEach((n) => expect(html(view)).toContain(n));
  });

  it('covers a team, whose eye does not open the team', async () => {
    const view = await open('/analytics?department=teams');
    expect(digits(screen.getByTestId('team-block'))).toBe('');
    fireEvent.click(screen.getByRole('button', { name: 'Show: Print' }));
    expect(screen.getByTestId('team-block').textContent).toContain('4321');
    fireEvent.click(screen.getByRole('button', { name: 'Hide: Print' }));
    fireEvent.click(screen.getByTestId('team-block'));
    expect(html(view)).not.toContain('4321');
  });

  it('covers a money box without its hover text, and pressing the eye does not open the link', () => {
    const go = vi.fn();
    const Page = () => <PrivateFigures><Kpi label="Sales" value="₹98,765" color="red" onClick={go} /></PrivateFigures>;
    const view = renderScreen(Page);
    expect(html(view)).not.toContain('98,765');
    fireEvent.click(screen.getByRole('button', { name: 'Show: Sales' }));
    expect(screen.getByTestId('kpi-value').textContent).toBe('₹98,765');
    expect(go).not.toHaveBeenCalled();
  });

  it('dots out amounts in a sentence but keeps the bill number and date', () => {
    const say = (text) => renderScreen(() => <HiddenBox value><PrivateText text={text} /></HiddenBox>).container.textContent;
    expect(say('Invoice INV-12 (Ravi) is overdue by 1,234.5 ₹ — due 2026-12-01.')).toBe('Invoice INV-12 (Ravi) is overdue by •••• ₹ — due 2026-12-01.');
    expect(say('Low stock: Vinyl has 3 left (min 10).')).toBe('Low stock: Vinyl has •••• left (min ••••');
  });

  it('changes nothing on other pages', async () => {
    vi.spyOn(analyticsApi, 'department').mockResolvedValue(DEPT);
    const Other = () => <><DepartmentDashboard department="production" /><Section title="S" figures="S"><ColumnChart data={[{ label: 'a', value: 5 }]} /></Section><Kpi label="K" value="₹1" /></>;
    const view = renderScreen(Other);
    await waitFor(() => expect(screen.getByTestId('figure-openJobs').textContent).toBe('7,431'));
    expect(view.container.querySelector('.private-eye')).toBeNull();
    expect(screen.queryByText('••••••')).toBeNull();
  });
});
