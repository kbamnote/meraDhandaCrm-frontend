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

beforeEach(() => vi.restoreAllMocks());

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
