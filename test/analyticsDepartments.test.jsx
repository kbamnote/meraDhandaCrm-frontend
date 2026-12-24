import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen';
import AnalyticsPage from '../src/pages/AnalyticsPage';
import { analyticsDepartments, isSectionHidden } from '../src/config/access';
import { analyticsApi } from '../src/services/api';
import { periodDates, figure } from '../src/components/analytics/text';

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
    expect(analyticsDepartments(person('owner'))).toEqual(['overview', 'design', 'production', 'sales', 'accounts', 'hr', 'teams']);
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
    await waitFor(() => expect(screen.getByTestId('figure-openJobs').textContent).toBe('7'));
    expect(screen.getByTestId('figure-onTime').textContent).toBe('—');
    expect(screen.getByText('J-1 · Sharma')).toBeTruthy();
    expect(ask.mock.calls[0][0]).toBe('production');
    fireEvent.click(screen.getByTestId('period-lastMonth'));
    await waitFor(() => expect(ask.mock.calls.at(-1)[1]).toEqual(periodDates('lastMonth')));
  });

  it('says so when the figures cannot be loaded, instead of showing zeros', async () => {
    vi.spyOn(analyticsApi, 'department').mockRejectedValue(new Error('down'));
    renderScreen(AnalyticsPage, { auth: OWNER, route: '/analytics?department=design' });
    await waitFor(() => expect(screen.getByRole('alert')).toBeTruthy());
    expect(screen.queryByTestId('figure-inDesign')).toBeNull();
  });

  it('works out the dates by the shop calendar', () => {
    const at = Date.parse('2027-01-01T00:10:00+05:30');
    expect(periodDates('month', at)).toEqual({ from: '2027-01-01', to: '2027-01-01' });
    expect(periodDates('lastMonth', at)).toEqual({ from: '2026-12-01', to: '2026-12-31' });
    expect(periodDates('fy', at)).toEqual({ from: '2026-04-01', to: '2027-01-01' });
    expect(figure(123456, 'money')).toBe('₹1,23,456');
  });
});
