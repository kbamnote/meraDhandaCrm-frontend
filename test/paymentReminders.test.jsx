/** The accountant's chase list and its popup (#17). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import PaymentRemindersPage, { reminderPhone } from '../src/pages/accounting/PaymentRemindersPage';
import PaymentReminderPopup from '../src/components/common/PaymentReminderPopup';
import { paymentRemindersApi } from '../src/services/api';

const row = (o = {}) => ({
  invoiceId: 'i1', invoiceNo: 'A-1', clientName: 'A Customer', clientPhone: '9999999999',
  invoiceDate: '2026-06-01', total: 10000, paid: 0, due: 10000,
  dueDate: '2026-07-01', dueDateSource: 'agreed', assumedFrom: null,
  daysOverdue: 160, daysUntilDue: -160, bucket: 'overdue_90',
  followUp: null, snoozedUntil: null, ...o,
});

const payload = (o = {}) => ({
  rows: [row()],
  summary: { totalDue: 10000, overdueDue: 10000, count: 1, overdueCount: 1, dueTodayCount: 0, dueSoonCount: 0, assumedCount: 0 },
  buckets: [{ key: 'overdue_90', label: 'More than 90 days late', count: 1, due: 10000 }],
  settings: { defaultCreditDays: 30, upcomingDays: 7, minAmount: 100, popupEnabled: false },
  todayCount: 1,
  ...o,
});

beforeEach(() => { vi.restoreAllMocks(); try { window.localStorage.clear(); } catch { /* jsdom may not expose it */ } });

describe('the chase list', () => {
  it('opens an editable reminder draft for only the selected bill without recording a send', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload());
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    const record = vi.spyOn(paymentRemindersApi, 'followUp');
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    fireEvent.click(await screen.findByTestId('message-reminder'));
    expect(screen.getByRole('dialog', { name: 'Payment reminder message' })).toBeTruthy();
    const draft = screen.getByLabelText('Reminder message');
    expect(draft.value).toContain('₹10,000');
    expect(draft.value).toContain('A-1');
    fireEvent.change(draft, { target: { value: 'Please confirm payment.' } });
    expect(screen.getByRole('link', { name: 'Open WhatsApp draft' }).href).toBe('https://wa.me/919999999999?text=Please%20confirm%20payment.');
    expect(record).not.toHaveBeenCalled();
  });

  it('does not offer a message for a missing or invalid phone number', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload({ rows: [row({ clientPhone: null })] }));
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    expect((await screen.findByTestId('message-reminder')).disabled).toBe(true);
    expect(reminderPhone('123')).toBe('');
    expect(reminderPhone('+44 7700 900123')).toBe('447700900123');
  });

  it('keeps people without a collections role out', async () => {
    renderScreen(PaymentRemindersPage, { auth: STAFF });
    await waitFor(() => expect(screen.getByTestId('not-allowed')).toBeTruthy());
  });

  it('leads with the money, not the row count', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload());
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('stat-overdue').textContent).toMatch(/10,000/));
  });

  it('says plainly when a due date was assumed rather than agreed', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload({
      rows: [row({ dueDateSource: 'assumed', assumedFrom: '2026-06-01 + 30 days' })],
      summary: { ...payload().summary, assumedCount: 1 },
    }));
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    // Both the banner and the row must say it — the accountant is about to
    // tell a customer their bill was due on a date nobody agreed.
    await waitFor(() => expect(screen.getByTestId('assumed-warning').textContent).toMatch(/no agreed due date/i));
    expect(screen.getByTestId('assumed-tag').textContent).toMatch(/\+ 30 days/);
  });

  it('shows no assumption banner when every date was agreed', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload());
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('stat-total'));
    expect(screen.queryByTestId('assumed-warning')).toBeNull();
  });

  it('records a call with its outcome and next date', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload());
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    const fu = vi.spyOn(paymentRemindersApi, 'followUp').mockResolvedValue({ ok: true });
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('record-followup'));
    fireEvent.click(screen.getByTestId('record-followup'));
    fireEvent.change(screen.getByTestId('fu-status'), { target: { value: 'promised' } });
    fireEvent.change(screen.getByTestId('fu-note'), { target: { value: 'Will pay Friday' } });
    fireEvent.change(screen.getByTestId('fu-next'), { target: { value: '2026-12-20' } });
    fireEvent.click(screen.getByTestId('fu-save'));
    await waitFor(() => expect(fu).toHaveBeenCalled());
    const [id, body] = fu.mock.calls[0];
    expect(id).toBe('i1');
    expect(body).toMatchObject({ status: 'promised', note: 'Will pay Friday', nextFollowUpDate: '2026-12-20' });
  });

  it('hides bills set aside for later, but can show them', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(payload({
      rows: [row({ snoozedUntil: '2026-12-20', followUp: { status: 'promised', nextFollowUpDate: '2026-12-20', note: null, times: 1 } })],
    }));
    vi.spyOn(paymentRemindersApi, 'settings').mockResolvedValue(payload().settings);
    renderScreen(PaymentRemindersPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('empty')).toBeTruthy());
    fireEvent.click(screen.getByTestId('hide-snoozed'));
    await waitFor(() => expect(screen.getByTestId('reminder-row')).toBeTruthy());
    expect(screen.getByTestId('next-date').textContent).toMatch(/2026-12-20/);
  });
});

describe('the popup', () => {
  const listOnce = (p) => vi.spyOn(paymentRemindersApi, 'list').mockResolvedValue(p);

  it('stays shut while the manager has not switched it on', async () => {
    listOnce(payload());   // popupEnabled: false
    renderScreen(PaymentReminderPopup, { auth: OWNER });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('pr-popup')).toBeNull();
  });

  it('stays shut when there is nothing to chase', async () => {
    listOnce(payload({ settings: { ...payload().settings, popupEnabled: true }, todayCount: 0 }));
    renderScreen(PaymentReminderPopup, { auth: OWNER });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('pr-popup')).toBeNull();
  });

  it('opens when switched on and something is overdue, naming the worst', async () => {
    listOnce(payload({ settings: { ...payload().settings, popupEnabled: true } }));
    renderScreen(PaymentReminderPopup, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('pr-popup')).toBeTruthy());
    expect(screen.getByTestId('pr-popup-worst').textContent).toMatch(/A Customer/);
    expect(screen.getByTestId('pr-popup-worst').textContent).toMatch(/160 days late/);
  });

  it('does not nag twice in one day', async () => {
    listOnce(payload({ settings: { ...payload().settings, popupEnabled: true } }));
    const { unmount } = renderScreen(PaymentReminderPopup, { auth: OWNER });
    await waitFor(() => screen.getByTestId('pr-popup'));
    fireEvent.click(screen.getByTestId('pr-popup-later'));
    unmount();
    renderScreen(PaymentReminderPopup, { auth: OWNER });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('pr-popup')).toBeNull();
  });

  it('never blocks the app when the list cannot load', async () => {
    vi.spyOn(paymentRemindersApi, 'list').mockRejectedValue(new Error('offline'));
    renderScreen(PaymentReminderPopup, { auth: OWNER });
    await new Promise((r) => setTimeout(r, 30));
    expect(screen.queryByTestId('pr-popup')).toBeNull();
  });
});
