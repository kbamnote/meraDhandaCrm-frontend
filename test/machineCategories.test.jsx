/** The shop's own machine categories: added once, offered again, and used to sort both lists. */
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';
import { checklistApi, machineAdminApi, ticketApi } from '../src/services/api';
import MachineHistoryPage from '../src/pages/MachineHistoryPage.jsx';
import MachineChecksPage from '../src/pages/MachineChecksPage.jsx';

const { people } = vi.hoisted(() => ({ people: { all: { r: { name: 'Ravi', role: 'staff' } } } }));
vi.mock('../src/services/realtime', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, authSocket: () => {}, ref: (_d, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => (r.path.endsWith('users') ? people.all : {}) }); return () => {}; },
}));

afterEach(() => vi.restoreAllMocks());
const machine = (id, name, category) => ({ id, name, category, status: 'ok', breakdowns: 0, entries: 0 });
const list = {
  canManageQr: true, older: [], categories: ['Laser cutters', 'UV'],
  machines: [machine('m1', 'Flex press'), machine('m2', 'CO2 one', 'Laser cutters'), machine('m3', 'CO2 two', 'laser cutters')],
};

it('a new category is typed in while adding a machine, and known ones are offered', async () => {
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue(list);
  const create = vi.spyOn(machineAdminApi, 'create').mockResolvedValue({ ok: true, id: 'n' });
  renderScreen(MachineHistoryPage, { auth: OWNER });
  await screen.findAllByTestId('machine-block');
  fireEvent.click(screen.getByTestId('add-machine'));
  const pick = await screen.findByTestId('asset-category');
  expect([...pick.options].map((o) => o.value)).toEqual(['machine', 'computer', 'tool', 'other', 'Laser cutters', 'UV', '__new__']);
  fireEvent.change(pick, { target: { value: '__new__' } });
  fireEvent.change(screen.getByTestId('asset-category-new'), { target: { value: 'Binding' } });
  fireEvent.change(screen.getByTestId('asset-name'), { target: { value: 'Stitcher' } });
  fireEvent.change(screen.getByTestId('asset-responsibleStaff'), { target: { value: 'Ravi' } });
  fireEvent.submit(screen.getByTestId('machine-asset-form'));
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ category: 'Binding', name: 'Stitcher' })));
});

it('the machine list can be narrowed to one category', async () => {
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue(list);
  renderScreen(MachineHistoryPage, { auth: OWNER });
  expect(await screen.findAllByTestId('machine-block')).toHaveLength(3);
  fireEvent.click(within(screen.getByTestId('category-filter')).getByRole('button', { name: 'Laser cutters (2)' }));
  expect(screen.getAllByTestId('machine-block').map((b) => b.textContent).join()).not.toContain('Flex press');
  expect(screen.getAllByTestId('machine-block')).toHaveLength(2);
});

it('checks are sorted by the same categories', async () => {
  const due = (id, name, category) => ({ machineId: id, machineName: name, category, templateName: 'Round', itemCount: 2, daysLate: 0 });
  vi.spyOn(checklistApi, 'due').mockResolvedValue({ today: '2026-12-26', due: [due('m1', 'Flex press', 'machine'), due('m2', 'CO2 one', 'Laser cutters')] });
  renderScreen(MachineChecksPage, { auth: OWNER });
  expect(await screen.findAllByTestId('due-row')).toHaveLength(2);
  fireEvent.click(screen.getByRole('button', { name: 'Laser cutters (1)' }));
  expect(screen.getAllByTestId('due-row')).toHaveLength(1);
  expect(screen.getByTestId('due-row').textContent).toContain('CO2 one');
});

it('machines, computers and tools each have their own tab', async () => {
  const mixed = [machine('m1', 'Flex press'), machine('c1', 'Reception PC', 'computer'), machine('t1', 'Drill', 'tool'), machine('t2', 'Cutter set', 'Hand tools'), machine('o1', 'Air cooler', 'other')];
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ ...list, machines: mixed });
  const create = vi.spyOn(machineAdminApi, 'create').mockResolvedValue({ ok: true, id: 'n' });
  renderScreen(MachineHistoryPage, { auth: OWNER });
  const names = () => screen.getAllByTestId('machine-block').map((b) => b.textContent).join();
  await screen.findAllByTestId('machine-block');
  expect(names()).toMatch(/Flex press.*Air cooler/);
  expect(names()).not.toMatch(/Reception PC|Drill/);
  fireEvent.click(screen.getByRole('tab', { name: 'Computer Maintenance (1)' }));
  expect(screen.getAllByTestId('machine-block')).toHaveLength(1);
  expect(names()).toContain('Reception PC');
  fireEvent.click(screen.getByRole('tab', { name: 'Tools Maintenance (2)' }));
  expect(names()).toMatch(/Drill.*Cutter set/);
  // Adding from a tab makes that kind of thing.
  fireEvent.click(screen.getByRole('button', { name: /Tool add karein/ }));
  fireEvent.change(await screen.findByTestId('asset-name'), { target: { value: 'Grinder' } });
  fireEvent.change(screen.getByTestId('asset-responsibleStaff'), { target: { value: 'Ravi' } });
  fireEvent.submit(screen.getByTestId('machine-asset-form'));
  await waitFor(() => expect(create).toHaveBeenCalledWith(expect.objectContaining({ category: 'tool', name: 'Grinder' })));
});

it('the checks and breakdowns follow the same three tabs', async () => {
  const due = (id, name, category) => ({ machineId: id, machineName: name, category, templateName: 'Round', itemCount: 2, daysLate: 0 });
  vi.spyOn(checklistApi, 'due').mockResolvedValue({ today: '2026-12-26', due: [due('m1', 'Flex press', 'machine'), due('c1', 'Reception PC', 'computer')] });
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ ...list, machines: [machine('m1', 'Flex press'), machine('c1', 'Reception PC', 'computer')] });
  vi.spyOn(ticketApi, 'list').mockResolvedValue({ tickets: [{ id: 'k1', machineId: 'c1', machineName: 'Reception PC', title: 'No display', state: 'open' }, { id: 'k2', machineId: 'gone', machineName: 'Old press', title: 'Belt', state: 'open' }] });
  renderScreen(MachineChecksPage, { auth: OWNER });
  expect((await screen.findByTestId('due-row')).textContent).toContain('Flex press');
  fireEvent.click(screen.getByRole('tab', { name: 'Computer Maintenance' }));
  expect((await screen.findByTestId('due-row')).textContent).toContain('Reception PC');
  fireEvent.click(screen.getByRole('tab', { name: 'Tools Maintenance' }));
  expect((await screen.findByTestId('none-due')).textContent).toContain('tool check');
  fireEvent.click(screen.getByRole('tab', { name: 'Breakdown' }));
  expect(await screen.findByTestId('no-tickets')).toBeTruthy();
  fireEvent.click(screen.getByRole('tab', { name: 'Machine Maintenance' }));
  // A fault on something no longer in the register is still shown somewhere.
  expect((await screen.findByTestId('ticket-row')).textContent).toContain('Old press');
});
