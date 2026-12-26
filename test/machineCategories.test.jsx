/** The shop's own machine categories: added once, offered again, and used to sort both lists. */
import { afterEach, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';
import { checklistApi, machineAdminApi } from '../src/services/api';
import MachineHistoryPage from '../src/pages/MachineHistoryPage.jsx';
import MachineChecksPage from '../src/pages/MachineChecksPage.jsx';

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
  expect([...pick.options].map((o) => o.value)).toEqual(['machine', 'computer', 'other', 'Laser cutters', 'UV', '__new__']);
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
