/**
 * The asset register: the form that replaced the generic /machines editor.
 *
 * The behaviour worth pinning down is the edit diff. The API treats a field
 * that is absent as "leave it alone" and one sent empty as "clear it", so a
 * form that posted everything back every time would still be correct — but
 * the audit line names the fields it was given, and "updated name, category,
 * status, number, brand, model, serial…" on a change of one date tells
 * nobody anything.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import MachineHistoryPage from '../src/pages/MachineHistoryPage';
import { machineAdminApi } from '../src/services/api';

vi.mock('qrcode', () => ({ default: { toString: () => Promise.resolve('<svg data-qr="1"></svg>') } }));
const { people } = vi.hoisted(() => ({ people: { all: null } }));
vi.mock('../src/services/realtime', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, authSocket: () => {}, ref: (_d, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => (r.path.endsWith('users') ? people.all : {}) }); return () => {}; },
}));
const PEOPLE = {
  a: { name: 'Shruti', role: 'designer', active: true }, b: { name: ' Asha Kale ', role: 'staff' },
  c: { name: 'Left Person', role: 'staff', active: false }, d: { name: 'Not Approved', role: 'pending' },
};

const FULL = {
  id: 'm1', name: 'Flex Printing Machine', number: 'FX-1', category: 'machine',
  brand: 'Epson', model: 'SC-S60600', serial: 'X9911', status: 'ok',
  dept: 'flex', location: 'Floor 1', responsibleStaff: 'Akshay',
  purchaseDate: '2024-02-01', supplier: 'Epson India', amount: 450000,
  warrantyEnd: '2027-01-10', lastDate: '2026-12-01', nextDate: '2027-01-10',
  hasQr: true, entries: 0, breakdowns: 0, openBreakdowns: 0,
  cover: [], missing: [],
};

const mock = (machine = FULL, canManageQr = true) => {
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ canManageQr, machines: [machine], older: [] });
  vi.spyOn(machineAdminApi, 'getQr').mockResolvedValue({ token: 'tok' });
  vi.spyOn(machineAdminApi, 'history').mockResolvedValue({ canManageQr, machine, records: [] });
};

const openDetail = async (machine = FULL, auth = OWNER) => {
  mock(machine);
  renderScreen(MachineHistoryPage, { auth, route: '/machine-history?machine=m1' });
  await waitFor(() => expect(screen.getByTestId('asset-details')).toBeTruthy());
};

beforeEach(() => { vi.restoreAllMocks(); people.all = PEOPLE; });

describe('adding a machine', () => {
  it('offers the button to someone who may manage machines', async () => {
    mock();
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('add-machine')).toBeTruthy());
  });

  it('does not offer it to staff who may only look', async () => {
    mock();
    renderScreen(MachineHistoryPage, { auth: STAFF, route: '/machine-history' });
    await waitFor(() => expect(screen.getAllByTestId('machine-block').length).toBe(1));
    expect(screen.queryByTestId('add-machine')).toBe(null);
  });

  it('sends only the fields that were actually filled in', async () => {
    mock();
    const create = vi.spyOn(machineAdminApi, 'create').mockResolvedValue({ ok: true, id: 'new1' });
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('add-machine')).toBeTruthy());
    fireEvent.click(screen.getByTestId('add-machine'));

    fireEvent.change(screen.getByTestId('asset-name'), { target: { value: 'New Laser' } });
    fireEvent.change(screen.getByTestId('asset-responsibleStaff'), { target: { value: 'Shruti' } });
    fireEvent.submit(screen.getByTestId('machine-asset-form'));

    await waitFor(() => expect(create).toHaveBeenCalled());
    const body = create.mock.calls[0][0];
    expect(body.name).toBe('New Laser');
    expect(body.responsibleStaff).toBe('Shruti');
    expect(body.category).toBe('machine');
    expect('brand' in body).toBe(false);
    expect('warrantyEnd' in body).toBe(false);
  });
});

describe('editing a machine', () => {
  it('sends ONLY what changed, so the audit line stays readable', async () => {
    await openDetail();
    const update = vi.spyOn(machineAdminApi, 'update').mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByTestId('edit-asset'));

    fireEvent.change(screen.getByTestId('asset-amcEnd'), { target: { value: '2027-06-30' } });
    fireEvent.submit(screen.getByTestId('machine-asset-form'));

    await waitFor(() => expect(update).toHaveBeenCalled());
    expect(update.mock.calls[0][0]).toBe('m1');
    expect(update.mock.calls[0][1]).toEqual({ amcEnd: '2027-06-30' });
  });

  it('loads the machine as it stands, so nothing is retyped', async () => {
    await openDetail();
    fireEvent.click(screen.getByTestId('edit-asset'));
    expect(screen.getByTestId('asset-brand').getAttribute('value')).toBe('Epson');
    expect(screen.getByTestId('asset-serial').getAttribute('value')).toBe('X9911');
    expect(screen.getByTestId('asset-amount').getAttribute('value')).toBe('450000');
  });

  it('does not call the API at all when nothing was touched', async () => {
    await openDetail();
    const update = vi.spyOn(machineAdminApi, 'update').mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByTestId('edit-asset'));
    fireEvent.submit(screen.getByTestId('machine-asset-form'));
    await waitFor(() => expect(screen.queryByTestId('machine-asset-form')).toBe(null));
    expect(update).not.toHaveBeenCalled();
  });

  it('offers the staff who work here now, and keeps a name saved before', async () => {
    await openDetail({ ...FULL, backupStaff: 'shruti' });
    const update = vi.spyOn(machineAdminApi, 'update').mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByTestId('edit-asset'));
    const who = screen.getByTestId('asset-responsibleStaff');
    const other = screen.getByTestId('asset-backupStaff');
    expect([...who.options].map((o) => o.value)).toEqual(['', 'Akshay', 'Asha Kale', 'Shruti']);
    expect(who.value).toBe('Akshay');
    expect(who.selectedOptions[0].text).toMatch(/^Akshay \(/); // says it is not one of the staff
    expect(other.selectedOptions[0].text).toBe('shruti'); // is one of them, only written differently

    fireEvent.change(who, { target: { value: 'Asha Kale' } });
    expect([...who.options].map((o) => o.value)).toContain('Akshay');
    fireEvent.submit(screen.getByTestId('machine-asset-form'));
    await waitFor(() => expect(update).toHaveBeenCalledWith('m1', { responsibleStaff: 'Asha Kale' }));
  });

  it('lets anybody else run it, and only there', async () => {
    await openDetail();
    const update = vi.spyOn(machineAdminApi, 'update').mockResolvedValue({ ok: true });
    fireEvent.click(screen.getByTestId('edit-asset'));
    expect([...screen.getByTestId('asset-responsibleStaff').options].map((o) => o.value)).not.toContain('Any');
    fireEvent.change(screen.getByTestId('asset-backupStaff'), { target: { value: 'Any' } });
    fireEvent.submit(screen.getByTestId('machine-asset-form'));
    await waitFor(() => expect(update).toHaveBeenCalledWith('m1', { backupStaff: 'Any' }));
  });

  it('opens a saved Any as Any, once', async () => {
    await openDetail({ ...FULL, backupStaff: 'Any' });
    fireEvent.click(screen.getByTestId('edit-asset'));
    const pick = screen.getByTestId('asset-backupStaff');
    expect(pick.value).toBe('Any');
    expect([...pick.options].filter((o) => o.value === 'Any').length).toBe(1);
  });

  it('says nothing about a saved name while the staff list has not loaded', async () => {
    people.all = null;
    await openDetail();
    fireEvent.click(screen.getByTestId('edit-asset'));
    expect(screen.getByTestId('asset-responsibleStaff').selectedOptions[0].text).toBe('Akshay');
  });

  it('hides the network fields on a press and shows them on a computer', async () => {
    await openDetail();
    fireEvent.click(screen.getByTestId('edit-asset'));
    expect(screen.queryByTestId('asset-ipAddress')).toBe(null);
    fireEvent.change(screen.getByTestId('asset-category'), { target: { value: 'computer' } });
    expect(screen.getByTestId('asset-ipAddress')).toBeTruthy();
  });

  it('shows the staff who may not manage no way to edit', async () => {
    mock(FULL, false);
    renderScreen(MachineHistoryPage, { auth: STAFF, route: '/machine-history?machine=m1' });
    await waitFor(() => expect(screen.getByTestId('asset-details')).toBeTruthy());
    expect(screen.queryByTestId('edit-asset')).toBe(null);
  });
});

describe('deleting a machine', () => {
  const openAs = async (canDelete) => {
    mock();
    vi.spyOn(machineAdminApi, 'history').mockResolvedValue({ canManageQr: true, canDelete, machine: FULL, records: [] });
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history?machine=m1' });
    await waitFor(() => expect(screen.getByTestId('edit-asset')).toBeTruthy());
  };
  it('is not offered to a manager, who may still edit', async () => {
    await openAs(false);
    expect(screen.queryByTestId('delete-asset')).toBe(null);
  });
  it('asks first, then goes back to the list', async () => {
    await openAs(true);
    const remove = vi.spyOn(machineAdminApi, 'remove').mockResolvedValue({ ok: true });
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    fireEvent.click(screen.getByTestId('delete-asset'));
    expect(ask.mock.calls[0][0]).toContain('Flex Printing Machine');
    expect(remove).not.toHaveBeenCalled();
    ask.mockReturnValue(true);
    fireEvent.click(screen.getByTestId('delete-asset'));
    await waitFor(() => expect(screen.getByTestId('add-machine')).toBeTruthy());
    expect(remove).toHaveBeenCalledWith('m1');
  });
});

describe('what the detail card tells you', () => {
  it('warns that cover is about to lapse, with the date', async () => {
    await openDetail({
      ...FULL,
      cover: [{ kind: 'amcEnd', label: 'AMC', endsOn: '2027-01-10', expired: false, daysLeft: 16 }],
    });
    const warn = screen.getByTestId('cover-warning');
    expect(warn.textContent).toContain('16');
    expect(warn.textContent).toContain('2027-01-10');
  });

  it('says plainly when cover has already run out', async () => {
    await openDetail({
      ...FULL,
      cover: [{ kind: 'warrantyEnd', label: 'Warranty', endsOn: '2026-11-01', expired: true, daysLeft: null }],
    });
    expect(screen.getByTestId('cover-warning').textContent).toContain('2026-11-01');
  });

  it('keeps quiet when there is no cover recorded', async () => {
    await openDetail();
    expect(screen.queryByTestId('cover-warning')).toBe(null);
  });

  it('names the gaps that are still to be filled in', async () => {
    await openDetail({ ...FULL, missing: ['serial', 'location'] });
    expect(screen.getByTestId('asset-missing')).toBeTruthy();
  });

  it('shows no gap note once the record is complete', async () => {
    await openDetail();
    expect(screen.queryByTestId('asset-missing')).toBe(null);
  });
});

describe('the retired generic editor', () => {
  it('is gone from the resource config, so it cannot be wired back by accident', async () => {
    const { RESOURCES } = await import('../src/config/resources');
    expect('machines' in RESOURCES).toBe(false);
  });
});

describe('printing every label at once', () => {
  /** A stand-in for the print window, so nothing actually opens. */
  const fakeWindow = () => {
    const w = { document: { write: vi.fn(), close: vi.fn() }, print: vi.fn() };
    vi.spyOn(window, 'open').mockReturnValue(w);
    return w;
  };

  const SHEET = {
    ok: true,
    issued: 2,
    labels: [
      { id: 'm1', name: 'Flex Printing Machine', number: 'FX-1', token: 'tok-a' },
      { id: 'm2', name: 'CO2 Laser', number: null, token: 'tok-b' },
    ],
  };

  it('offers the button only to someone who may issue a QR', async () => {
    mock(FULL, true);
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('print-all-labels')).toBeTruthy());

    mock(FULL, false);
    renderScreen(MachineHistoryPage, { auth: STAFF, route: '/machine-history' });
    await waitFor(() => expect(screen.getAllByTestId('machine-block').length).toBeTruthy());
    expect(screen.queryAllByTestId('print-all-labels').length).toBe(1); // only the owner's render
  });

  it('asks the server once, not once per machine', async () => {
    mock();
    const sheet = vi.spyOn(machineAdminApi, 'qrSheet').mockResolvedValue(SHEET);
    fakeWindow();
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('print-all-labels')).toBeTruthy());
    fireEvent.click(screen.getByTestId('print-all-labels'));
    await waitFor(() => expect(sheet).toHaveBeenCalledTimes(1));
  });

  it('puts every machine on the sheet and sends it to the printer', async () => {
    mock();
    vi.spyOn(machineAdminApi, 'qrSheet').mockResolvedValue(SHEET);
    const w = fakeWindow();
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('print-all-labels')).toBeTruthy());
    fireEvent.click(screen.getByTestId('print-all-labels'));

    await waitFor(() => expect(w.print).toHaveBeenCalled());
    const html = w.document.write.mock.calls[0][0];
    expect(html).toContain('Flex Printing Machine');
    expect(html).toContain('CO2 Laser');
    // One QR per label, from the mocked generator.
    expect(html.split('data-qr="1"').length - 1).toBe(2);
    // A machine with no number must not print the word "null" on its sticker.
    expect(html).not.toContain('null');
  });

  it('says so plainly when there is nothing to label', async () => {
    mock();
    vi.spyOn(machineAdminApi, 'qrSheet').mockResolvedValue({ ok: true, issued: 0, labels: [] });
    const w = fakeWindow();
    renderScreen(MachineHistoryPage, { auth: OWNER, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('print-all-labels')).toBeTruthy());
    fireEvent.click(screen.getByTestId('print-all-labels'));
    await waitFor(() => expect(machineAdminApi.qrSheet).toHaveBeenCalled());
    expect(w.print).not.toHaveBeenCalled();
  });
});
