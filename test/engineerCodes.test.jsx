/**
 * The codes panel the office reads out.
 *
 * What matters here is the difference between a code that went out on
 * WhatsApp and one
 * that fell through to the outbox. The first needs nothing from the office;
 * the second needs somebody to pick up the phone. A list that showed them
 * identically would be a list; showing which is which makes it a to-do list.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import MachineHistoryPage from '../src/pages/MachineHistoryPage';
import { machineAdminApi } from '../src/services/api';

vi.mock('qrcode', () => ({ default: { toString: () => Promise.resolve('<svg data-qr="1"></svg>') } }));

const MACHINE = {
  id: 'm1', name: 'Flex Printing Machine', number: 'FX-1', category: 'machine',
  status: 'ok', hasQr: true, entries: 0, breakdowns: 0, openBreakdowns: 0,
  cover: [], missing: [],
};

const SENT = {
  id: 'o1', code: '482915', mobile: '9822011111', vendorName: 'VP Prints',
  machineName: 'Flex Printing Machine', channel: 'whatsapp', sentTo: '9822011111',
  createdAt: 1, expiresAt: 2,
};
const NEEDS_CALL = {
  id: 'o2', code: '771204', mobile: '9822022222', vendorName: 'Nagpur Spares',
  machineName: 'Laser Machine', channel: 'outbox', sentTo: null,
  createdAt: 1, expiresAt: 2,
};

const openPanel = async ({ codes = [], delivery = null, auth = OWNER } = {}) => {
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ canManageQr: true, machines: [MACHINE], older: [] });
  vi.spyOn(machineAdminApi, 'otpOutbox').mockResolvedValue({ codes, delivery });
  renderScreen(MachineHistoryPage, { auth, route: '/machine-history' });
  await waitFor(() => expect(screen.getByTestId('engineer-codes')).toBeTruthy());
  fireEvent.click(screen.getByTestId('engineer-codes'));
  await waitFor(() => expect(screen.getAllByTestId(/outbox-row|engineer-codes/).length).toBeGreaterThan(0));
};

beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem('md_lang', 'en');
});

describe('the engineer codes panel', () => {
  it('marks a sent code as needing nothing, and names where it went', async () => {
    await openPanel({ codes: [SENT] });
    await waitFor(() => expect(screen.getByTestId('sent-wa')).toBeTruthy());
    const said = screen.getByTestId('sent-wa').textContent;
    expect(said).toContain('Sent on WhatsApp');
    expect(said).toContain('9822011111');
    expect(screen.queryByTestId('needs-call')).toBe(null);
  });

  it('marks a code that fell through as one to read out', async () => {
    await openPanel({ codes: [NEEDS_CALL] });
    await waitFor(() => expect(screen.getByTestId('needs-call')).toBeTruthy());
    expect(screen.getByTestId('needs-call').textContent).toContain('Read this out');
    expect(screen.queryByTestId('sent-wa')).toBe(null);
  });

  it('tells them apart in one list', async () => {
    await openPanel({ codes: [SENT, NEEDS_CALL] });
    await waitFor(() => expect(screen.getAllByTestId('outbox-row').length).toBe(2));
    expect(screen.getAllByTestId('sent-wa').length).toBe(1);
    expect(screen.getAllByTestId('needs-call').length).toBe(1);
  });

  it('treats a row with no channel as one to read out', async () => {
    // Rows written before this existed have no channel at all. They were
    // never sent anywhere, so the safe reading is "ring him".
    await openPanel({ codes: [{ ...NEEDS_CALL, channel: undefined }] });
    await waitFor(() => expect(screen.getByTestId('needs-call')).toBeTruthy());
  });

  it('says once, at the top, whether codes are going out at all', async () => {
    await openPanel({
      codes: [NEEDS_CALL],
      delivery: { whatsapp: 'not connected', fallback: 'outbox', note: 'WhatsApp is not connected, so every code appears here for a manager to read out over the phone.' },
    });
    await waitFor(() => expect(screen.getByTestId('delivery-note')).toBeTruthy());
    expect(screen.getByTestId('delivery-note').textContent).toContain('WhatsApp is not connected');
  });

  it('shows the code itself, which is the point of the panel', async () => {
    await openPanel({ codes: [SENT] });
    await waitFor(() => expect(screen.getByTestId('outbox-row')).toBeTruthy());
    expect(screen.getByTestId('outbox-row').textContent).toContain('482915');
  });

  it('is not offered to staff at all', async () => {
    vi.spyOn(machineAdminApi, 'list').mockResolvedValue({ canManageQr: false, machines: [MACHINE], older: [] });
    renderScreen(MachineHistoryPage, { auth: STAFF, route: '/machine-history' });
    await waitFor(() => expect(screen.getByTestId('machine-block')).toBeTruthy());
    // These ARE the codes in plain text; the button must not exist for staff.
    expect(screen.queryByTestId('engineer-codes')).toBe(null);
  });
});
