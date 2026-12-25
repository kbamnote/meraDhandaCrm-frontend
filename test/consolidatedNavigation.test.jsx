import { describe, it, expect, vi } from 'vitest';
import { screen, fireEvent } from '@testing-library/react';
import { useLocation } from 'react-router-dom';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import Sidebar from '../src/components/layout/Sidebar';
import HierarchyPage from '../src/pages/HierarchyPage';
import { MachinesWorkspace, AttendanceWorkspace, PerformanceWorkspace } from '../src/pages/ConsolidatedPages';

vi.mock('../src/pages/MachineHistoryPage', () => ({ default: () => <p>Machine history content</p> }));
vi.mock('../src/pages/HrAttendancePage', () => ({ default: () => <p>Team attendance content</p> }));
vi.mock('../src/pages/ProductivityPage', () => ({ default: () => <p>Productivity content</p> }));
vi.mock('../src/pages/KpiScoresPage', () => ({ default: () => <p>KPI content</p> }));
vi.mock('../src/components/common/ResourcePage', () => ({ default: ({ config }) => <p>Records: {config.collection}</p> }));
vi.mock('../src/services/realtime', () => ({
  db: {}, socket: { on() {}, off() {} },
  ref: (_db, path) => ({ path }),
  onValue: (ref, callback) => { callback({ val: () => ref.path === 'mpw/users' ? {
    boss: { name: 'Inactive Manager', active: false, role: 'manager' },
    staff: { name: 'Active Employee', active: true, role: 'staff', reportsTo: 'boss' },
  } : {} }); return () => {}; },
}));

describe('consolidated navigation', () => {
  it('keeps Recurring and replaces duplicate menu entries for administrators', () => {
    const { container } = renderScreen(Sidebar, { auth: OWNER, props: { open: true } });
    container.querySelectorAll('.sidebar-section-title').forEach(title => fireEvent.click(title));
    const links = [...container.querySelectorAll('nav a')].map(a => a.getAttribute('href'));
    for (const path of ['/prod-steps', '/machine-history', '/hr-attendance', '/productivity', '/dept-mgmt', '/job-detail', '/permissions', '/superadmin', '/my-attendance', '/my-leaves']) expect(links).not.toContain(path);
    for (const path of ['/machines', '/attendance', '/kpi-scores', '/hr-staff', '/analytics', '/accounting/recurring']) expect(links).toContain(path);
  });

  it('preserves an employee’s personal attendance and leave links', () => {
    const { container } = renderScreen(Sidebar, { auth: STAFF, props: { open: true } });
    container.querySelectorAll('.sidebar-section-title').forEach(title => fireEvent.click(title));
    const links = [...container.querySelectorAll('nav a')].map(a => a.getAttribute('href'));
    expect(links).toContain('/my-attendance');
    expect(links).toContain('/my-leaves');
  });

  /*
   * Was: 'switches machine tabs and preserves the selected machine in the
   * address'. The tab it switched to — 'Manage Machines', the generic
   * resource editor over RESOURCES.machines — is retired. It wrote `ip`,
   * `lastService` and a status of `operational` into the same records the
   * rest of the app reads as `ipAddress`, `lastDate` and `ok`, so the two
   * editors disagreed about one machine. The asset register on the machines
   * page replaced it, which leaves one tab and therefore none.
   */
  it('opens the machines page with no second editor to switch to', async () => {
    const Page = () => <><MachinesWorkspace /><output data-testid="address">{useLocation().search}</output></>;
    renderScreen(Page, { route: '/machines?machine=m1' });
    expect(await screen.findByText('Machine history content')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Manage Machines' })).toBe(null);
    expect(screen.queryByText('Records: machines')).toBe(null);
    // The selected machine still survives in the address.
    expect(screen.getByTestId('address').textContent).toContain('machine=m1');
  });

  it('puts team attendance and records together for HR', async () => {
    renderScreen(AttendanceWorkspace, { auth: { ...STAFF, profile: { ...STAFF.profile, role: 'hr' } } });
    expect(await screen.findByText('Team attendance content')).toBeTruthy();
    fireEvent.click(screen.getByRole('tab', { name: 'Attendance Records' }));
    expect(screen.getByText('Records: attendance')).toBeTruthy();
  });

  it('does not grant team attendance or productivity access to ordinary employees', async () => {
    const { unmount } = renderScreen(AttendanceWorkspace, { auth: STAFF, route: '/attendance?tab=team' });
    expect(screen.queryByRole('tab', { name: 'Team Attendance' })).toBeNull();
    unmount();
    renderScreen(PerformanceWorkspace, { auth: STAFF, route: '/kpi-scores?tab=productivity' });
    expect(await screen.findByText('KPI content')).toBeTruthy();
    expect(screen.queryByRole('tab', { name: 'Productivity' })).toBeNull();
  });

  it('hides inactive people while retaining active staff under an inactive manager', async () => {
    renderScreen(HierarchyPage, { auth: OWNER });
    expect(await screen.findByText('Active Employee')).toBeTruthy();
    expect(screen.queryByText('Inactive Manager')).toBeNull();
  });
});
