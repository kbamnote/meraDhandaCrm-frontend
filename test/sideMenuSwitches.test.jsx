/** Every page of the side menu has a switch of its own, for one person at a time. */
import { describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { render } from '@testing-library/react';
import { AuthContext } from '../src/context/AuthContext';
import { renderScreen, OWNER, STAFF } from './renderScreen.jsx';

const saved = vi.hoisted(() => []);
vi.mock('../src/services/realtime.js', () => ({
  db: { __backend: 'test' }, socket: { on() {}, off() {}, emit() {} }, ref: (_d, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => (r.path === 'mpw/users' ? { u1: { name: 'Asha', email: 'a@x.in', role: 'intern', permissions: { 'hr.read': false, 'menuSop.read': false } } } : {}) }); return () => {}; },
  authSocket: () => {},
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return { ...actual, employeesApi: { ...actual.employeesApi, list: async () => [] }, authApi: { ...actual.authApi, designations: async () => [], setRole: async (id, b) => { saved.push([id, b]); return {}; } } };
});
const { MENU } = await import('../src/config/menu');
const { MENU_ADMIN_ONLY, isSectionHidden, menuAllowed, menuHidden, menuKey } = await import('../src/config/access');
const { menuChoices, turnOff, turnOn } = await import('../src/components/common/SideMenuSwitches');
const { default: Sidebar } = await import('../src/components/layout/Sidebar.jsx');
const { default: PermissionsPage } = await import('../src/pages/PermissionsPage.jsx');

const items = [...new Map(MENU.flatMap((s) => s.items).map((i) => [i.to, i])).values()];
const person = (role, permissions = {}) => ({ role, permissions, active: true });
const item = (to) => items.find((i) => i.to === to);
const noTicks = { invoices: { view: false, edit: false }, attendance: { view: false, edit: false } };

describe('the switches', () => {
  it('have keys the server accepts, one for each page', () => {
    const keys = items.map((i) => menuKey(i.to));
    expect(new Set(keys).size).toBe(keys.length);
    keys.forEach((k) => expect(k).toMatch(/^menu[a-zA-Z]+$/));
  });

  it('change nothing until somebody uses one', () => {
    for (const role of ['staff', 'intern', 'designer', 'manager', 'hr', 'accountant', 'sales']) {
      for (const i of items) if (!i.roles && !['/analytics'].includes(i.to)) expect(menuAllowed(i, person(role))).toBe(!isSectionHidden(i.to, person(role)));
    }
    expect(menuAllowed(item('/daily-tasks'), person('intern'))).toBe(true);
    expect(menuAllowed(item('/accounting/sales'), person('intern'))).toBe(false);
    expect(menuAllowed(item('/hr-leaves'), person('hr'))).toBe(true);
    expect(menuAllowed(item('/subscriptions'), person('manager'))).toBe(true);
    expect(menuAllowed(item('/subscriptions'), person('staff'))).toBe(false);
  });

  it('take one page away, its inner addresses too, and leave the rest', () => {
    const p = person('accountant', { 'menuQuotations.read': false, 'menuReports.read': false });
    expect(menuHidden('/quotations/new', p)).toBe(true);
    expect(isSectionHidden('/quotations', p)).toBe(true);
    expect(menuHidden('/accounting/sales', p)).toBe(false);
    expect(menuHidden('/reports/gstr1', p)).toBe(true);
    expect(menuHidden('/reports/party-outstanding', p)).toBe(false); // a page with a switch of its own
    expect(menuHidden('/quotations', { ...p, role: 'owner' })).toBe(false);
    expect(menuHidden('/admin', person('staff', { 'menuAdmin.read': false }))).toBe(false);
  });

  it('give one page of a section without its others', () => {
    const user = person('staff');
    const next = turnOn(item('/quotations'), user, noTicks, {});
    expect(next.perms.invoices.view).toBe(true);
    const after = person('staff', { 'invoices.read': true, ...next.menu });
    expect(menuAllowed(item('/quotations'), after)).toBe(true);
    for (const to of ['/accounting/sales', '/payments/in', '/accounting/credit-notes']) expect(menuAllowed(item(to), after)).toBe(false);
  });

  it('take the staff records back when Staff is switched off again', () => {
    const { menu } = turnOn(item('/hr-staff'), person('staff'), noTicks, {});
    expect(menu['hr.read']).toBe(true);
    expect('hr.read' in turnOff(item('/hr-staff'), menu)).toBe(false);
  });

  it('never hand out a page that belongs to an admin', () => {
    for (const to of MENU_ADMIN_ONLY) {
      expect(turnOn(item(to), person('staff'), noTicks, {})).toBeNull();
      expect(menuAllowed(item(to), person('staff', { [`${menuKey(to)}.read`]: true }))).toBe(false);
    }
    expect(menuChoices({ 'payroll.read': true, 'hr.read': true, 'jobs.read': true, 'menuSop.read': false, tasks: { manage: true } })).toEqual({ 'hr.read': true, 'menuSop.read': false });
  });
});

it('the sidebar follows the switch', () => {
  const auth = { ...STAFF, profile: { ...STAFF.profile, role: 'intern', permissions: { 'menuProjects.read': false } } };
  renderScreen(Sidebar, { auth });
  if (!document.querySelector('a[href="/daily-tasks"]')) fireEvent.click(screen.getByText('Workspace'));
  expect(document.querySelector('a[href="/daily-tasks"]')).toBeTruthy();
  expect(document.querySelector('a[href="/projects"]')).toBeNull();
});

it('an admin sets them in the Access window, and nothing already saved is lost', async () => {
  renderScreen(PermissionsPage, { auth: OWNER });
  expect((await screen.findAllByRole('option', { name: 'intern' })).length).toBeGreaterThan(0);
  fireEvent.click((await screen.findAllByRole('button', { name: /Access/ }))[0]);
  const box = within(await screen.findByTestId('menu-switches'));
  for (const i of items) expect(box.getByTestId(`menu-${i.to}`)).toBeTruthy();
  expect(box.getByTestId('menu-/sop').checked).toBe(false);
  expect(box.getByTestId('menu-/api-keys').disabled).toBe(true);
  fireEvent.click(box.getByTestId('menu-/daily-tasks'));
  fireEvent.click(box.getByTestId('menu-/sop'));
  expect(box.getByTestId('menu-/sop').checked).toBe(true);
  fireEvent.click(screen.getAllByRole('button', { name: /^Save/ }).at(-1));
  await waitFor(() => expect(saved).toHaveLength(1));
  const { permissions } = saved[0][1];
  expect(permissions['menuDailyTasks.read']).toBe(false);
  expect('menuSop.read' in permissions).toBe(false);
  expect(permissions['hr.read']).toBe(false);
});

it('a page that is switched off stays shut to a typed address', async () => {
  const { default: AppLayout } = await import('../src/components/layout/AppLayout.jsx');
  const auth = { ...STAFF, profile: { ...STAFF.profile, permissions: { 'menuDailyTasks.read': false } } };
  render(
    <MemoryRouter initialEntries={['/daily-tasks']}><AuthContext.Provider value={auth}><Routes><Route element={<AppLayout />}>
      <Route path="/daily-tasks" element={<p>the list</p>} /><Route path="/profile" element={<p>me</p>} />
    </Route></Routes></AuthContext.Provider></MemoryRouter>,
  );
  expect(await screen.findByText('No access')).toBeTruthy();
  expect(screen.queryByText('the list')).toBeNull();
});
