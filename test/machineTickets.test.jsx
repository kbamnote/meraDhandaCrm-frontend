/**
 * Breakdowns: reporting one, moving it along, and closing it.
 *
 * The two behaviours worth pinning down are the ones that exist because of
 * what they prevent: a duplicate report answered as news rather than as a
 * failure, and a safety stop that only a supervisor can release.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import MachineChecksPage from '../src/pages/MachineChecksPage';
import { ticketApi, checklistApi, machineAdminApi } from '../src/services/api';
import { showToast } from '../src/components/common/toast';

vi.mock('../src/components/common/toast', () => ({ showToast: vi.fn() }));

const TICKET = (over = {}) => ({
  id: 'k1', machineId: 'm1', machineName: 'Flex Printing Machine',
  title: 'Head jam', detail: null, severity: 'high', state: 'open',
  safetyStop: false, assignedToId: null, assignedToName: null,
  raisedByName: 'Sunil', raisedAt: 1, stoppedAt: null, restoredAt: null,
  closedAt: null, closedByName: null, releasedByName: null, reopenCount: 0, itemId: null,
  ...over,
});

const mock = (tickets = [TICKET()], canSupervise = true) => {
  vi.spyOn(ticketApi, 'list').mockResolvedValue({ canSupervise, tickets });
  vi.spyOn(checklistApi, 'due').mockResolvedValue({ today: '2026-12-25', due: [] });
  vi.spyOn(checklistApi, 'templates').mockResolvedValue({ canManage: true, templates: [] });
  vi.spyOn(machineAdminApi, 'list').mockResolvedValue({
    canManageQr: true, machines: [{ id: 'm1', name: 'Flex Printing Machine' }], older: [],
  });
};

const open = async (auth = OWNER, tickets, canSupervise = true) => {
  mock(tickets, canSupervise);
  renderScreen(MachineChecksPage, { auth, route: '/machine-checks?tab=breakdowns' });
  await waitFor(() => expect(screen.getByTestId('raise-ticket')).toBeTruthy());
};

/*
 * The app's own default is Hinglish, which is right for the shop and wrong
 * for asserting on words.
 */
beforeEach(() => {
  vi.restoreAllMocks();
  localStorage.setItem('md_lang', 'en');
});

describe('the list of breakdowns', () => {
  it('says plainly when nothing is broken', async () => {
    await open(OWNER, []);
    expect(screen.getByTestId('no-tickets')).toBeTruthy();
  });

  it('marks the ones a safety check stopped', async () => {
    await open(OWNER, [TICKET({ safetyStop: true }), TICKET({ id: 'k2', safetyStop: false })]);
    expect(screen.getAllByTestId('safety-tag').length).toBe(1);
  });

  it('says when a fault has come back, because that is the thing to notice', async () => {
    await open(OWNER, [TICKET({ reopenCount: 2 })]);
    expect(screen.getByTestId('reopened').textContent).toContain('2');
  });

  it('offers only the moves the server will accept', async () => {
    await open(OWNER, [TICKET({ state: 'open' })]);
    expect(screen.getByTestId('move-k1-assigned')).toBeTruthy();
    expect(screen.getByTestId('move-k1-in_progress')).toBeTruthy();
    // Open cannot jump to closed, so no button pretends it can.
    expect(screen.queryByTestId('close-k1')).toBe(null);
  });

  it('offers closing only once the work is waiting to be checked', async () => {
    await open(OWNER, [TICKET({ state: 'awaiting_verification' })]);
    expect(screen.getByTestId('close-k1')).toBeTruthy();
  });
});

describe('reporting one that is already reported', () => {
  it('answers with the ticket that exists, not with a failure', async () => {
    await open(OWNER, []);
    vi.spyOn(ticketApi, 'raise').mockRejectedValue({
      response: {
        status: 409,
        data: {
          error: 'Somebody has already reported this on this machine',
          ticket: TICKET({ state: 'in_progress', assignedToName: 'Ashish' }),
        },
      },
    });
    fireEvent.click(screen.getByTestId('raise-ticket'));
    fireEvent.change(screen.getByTestId('tk-title'), { target: { value: 'Head jam' } });
    fireEvent.submit(screen.getByTestId('raise-form'));

    await waitFor(() => expect(screen.getByTestId('duplicate-notice')).toBeTruthy());
    const said = screen.getByTestId('duplicate-notice').textContent;
    expect(said).toContain('Head jam');
    expect(said).toContain('Ashish');
    // It is news, not an error: no alert box.
    expect(screen.queryByTestId('raise-error')).toBe(null);
  });

  it('sends the stop time only when the machine actually stopped', async () => {
    await open(OWNER, []);
    const raise = vi.spyOn(ticketApi, 'raise').mockResolvedValue({ ok: true, id: 'new' });
    fireEvent.click(screen.getByTestId('raise-ticket'));
    fireEvent.change(screen.getByTestId('tk-title'), { target: { value: 'Rattling' } });
    fireEvent.submit(screen.getByTestId('raise-form'));
    await waitFor(() => expect(raise).toHaveBeenCalled());
    expect(raise.mock.calls[0][1].stoppedAt).toBe(null);

    raise.mockClear();
    fireEvent.click(screen.getByTestId('raise-ticket'));
    fireEvent.change(screen.getByTestId('tk-title'), { target: { value: 'Seized' } });
    fireEvent.click(screen.getByTestId('tk-stopped'));
    fireEvent.submit(screen.getByTestId('raise-form'));
    await waitFor(() => expect(raise).toHaveBeenCalled());
    expect(typeof raise.mock.calls[0][1].stoppedAt).toBe('number');
  });
});

describe('closing, and putting a machine back into service', () => {
  const safety = TICKET({ state: 'awaiting_verification', safetyStop: true, stoppedAt: 1000 });

  it('gives the release box to a supervisor', async () => {
    await open(OWNER, [safety], true);
    fireEvent.click(screen.getByTestId('close-k1'));
    expect(screen.getByTestId('cl-release')).toBeTruthy();
    expect(screen.queryByTestId('release-denied')).toBe(null);
  });

  it('does not give it to anybody else, even greyed out', async () => {
    await open(STAFF, [safety], false);
    fireEvent.click(screen.getByTestId('close-k1'));
    expect(screen.queryByTestId('cl-release')).toBe(null);
    expect(screen.getByTestId('release-denied').textContent).toContain('Only a supervisor');
  });

  it('warns that closing alone leaves the machine stopped', async () => {
    await open(OWNER, [safety], true);
    fireEvent.click(screen.getByTestId('close-k1'));
    expect(screen.getByTestId('stays-stopped')).toBeTruthy();
    fireEvent.click(screen.getByTestId('cl-release'));
    expect(screen.queryByTestId('stays-stopped')).toBe(null);
  });

  it('says nothing about releasing on an ordinary breakdown', async () => {
    await open(OWNER, [TICKET({ state: 'awaiting_verification', safetyStop: false })], true);
    fireEvent.click(screen.getByTestId('close-k1'));
    expect(screen.queryByTestId('cl-release')).toBe(null);
    expect(screen.queryByTestId('stays-stopped')).toBe(null);
  });

  it('never sends a release it was not allowed to offer', async () => {
    await open(STAFF, [safety], false);
    const close = vi.spyOn(ticketApi, 'close').mockResolvedValue({ ok: true, released: false, leavesMachineStopped: true, note: 'The ticket is closed but the machine is still marked not working.' });
    fireEvent.click(screen.getByTestId('close-k1'));
    fireEvent.submit(screen.getByTestId('close-form'));
    await waitFor(() => expect(close).toHaveBeenCalled());
    expect(close.mock.calls[0][1].release).toBe(false);
  });

  it('tells the person the machine is still stopped, not that it saved', async () => {
    await open(OWNER, [safety], true);
    vi.spyOn(ticketApi, 'close').mockResolvedValue({
      ok: true, released: false, leavesMachineStopped: true,
      note: 'The ticket is closed but the machine is still marked not working. A supervisor has to put it back into service.',
    });
    fireEvent.click(screen.getByTestId('close-k1'));
    fireEvent.submit(screen.getByTestId('close-form'));
    await waitFor(() => expect(showToast).toHaveBeenCalled());
    const said = showToast.mock.calls.map((c) => String(c[0])).join(' | ');
    expect(said).toContain('still marked not working');
    expect(showToast.mock.calls.some((c) => c[1] === 'error')).toBe(true);
  });
});
