/** The automatic reminder page (#14-#16) — mostly about what it refuses. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import ReminderCampaignPage from '../src/pages/accounting/ReminderCampaignPage';
import { reminderCampaignApi } from '../src/services/api';

const PLAN = {
  date: '2026-12-14',
  planned: [
    {
      invoiceId: 'i1', invoiceNo: 'MW-26-27-26', clientId: 'c1', clientName: 'U AND I RESOURCES',
      to: '9822012345', due: 13820, dueDate: '2026-06-12', daysOverdue: 185,
      stage: 'after_30', stageLabel: 'A month past due', tone: 'serious',
      body: 'Hello U AND I RESOURCES, invoice MW-26-27-26 for ₹13,820 is now 185 days past its due date.',
    },
    {
      invoiceId: 'i2', invoiceNo: 'MW-26-27-30', clientId: 'c2', clientName: 'Beta Press',
      to: '9822054321', due: 4000, dueDate: '2026-12-21', daysOverdue: 0,
      stage: 'before_due', stageLabel: 'A few days before it is due', tone: 'friendly',
      body: 'Hello Beta Press, a friendly reminder that invoice MW-26-27-30 for ₹4,000 is due on 2026-12-21.',
    },
  ],
  skipped: [
    { invoiceNo: 'X1', clientName: 'A', due: 500, why: 'no agreed due date' },
    { invoiceNo: 'X2', clientName: 'B', due: 900, why: 'no agreed due date' },
    { invoiceNo: 'X3', clientName: 'C', due: 120, why: 'below ₹500' },
  ],
  settings: {
    enabled: false, requireApproval: true, minOutstanding: 500, maxPerPartyPerWeek: 2,
    stages: ['before_due', 'on_due', 'after_7', 'after_30'], quietStart: '21:00', quietEnd: '09:00',
  },
  totals: { messages: 2, parties: 2, amount: 17820 },
  quietNow: false,
  providerReady: false,
  stages: [
    { key: 'before_due', label: 'A few days before it is due', tone: 'friendly' },
    { key: 'after_30', label: 'A month past due', tone: 'serious' },
  ],
  tones: {},
};

const withPlan = (over = {}) => ({ ...PLAN, ...over, settings: { ...PLAN.settings, ...(over.settings || {}) } });

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(reminderCampaignApi, 'preview').mockResolvedValue(PLAN);
});

describe('the reminder preview', () => {
  it('shows the exact message text that would be sent', async () => {
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('message-body').length).toBe(2));
    // If the wording is wrong here, it is wrong to the customer.
    expect(screen.getAllByTestId('message-body')[0].textContent).toContain('185 days past its due date');
  });

  it('does not send anything just by opening the page', async () => {
    const send = vi.spyOn(reminderCampaignApi, 'send').mockResolvedValue({ ok: true, queued: 0 });
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => screen.getAllByTestId('planned-row'));
    expect(send).not.toHaveBeenCalled();
  });

  it('says plainly that reminders are off', async () => {
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('off-banner').textContent).toMatch(/switched off/i));
  });

  it('will not let a run be sent while the feature is off', async () => {
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('send-run'));
    expect(screen.getByTestId('send-run').disabled).toBe(true);
  });

  it('will not let a run be sent during quiet hours', async () => {
    reminderCampaignApi.preview.mockResolvedValue(withPlan({ quietNow: true, settings: { enabled: true } }));
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('send-run'));
    expect(screen.getByTestId('send-run').disabled).toBe(true);
    expect(screen.getByTestId('quiet-banner')).toBeTruthy();
  });

  it('confirms before sending to real customers', async () => {
    reminderCampaignApi.preview.mockResolvedValue(withPlan({ settings: { enabled: true } }));
    const send = vi.spyOn(reminderCampaignApi, 'send').mockResolvedValue({ ok: true, queued: 2 });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('send-run').disabled).toBe(false));
    fireEvent.click(screen.getByTestId('send-run'));
    expect(confirm.mock.calls[0][0]).toMatch(/real customers/i);
    expect(send).not.toHaveBeenCalled();
  });

  it('sends once the confirmation is accepted', async () => {
    reminderCampaignApi.preview.mockResolvedValue(withPlan({ settings: { enabled: true } }));
    const send = vi.spyOn(reminderCampaignApi, 'send').mockResolvedValue({ ok: true, queued: 2 });
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('send-run').disabled).toBe(false));
    fireEvent.click(screen.getByTestId('send-run'));
    await waitFor(() => expect(send).toHaveBeenCalled());
  });

  it('warns that WhatsApp is not connected, without hiding the preview', async () => {
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('provider-banner').textContent).toMatch(/not connected/i));
    expect(screen.getAllByTestId('planned-row').length).toBe(2);
  });

  it('groups the reasons bills were left out', async () => {
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('toggle-skipped'));
    fireEvent.click(screen.getByTestId('toggle-skipped'));
    // Two bills share one reason, so it should read "2", not appear twice.
    await waitFor(() => expect(screen.getAllByTestId('skip-reason').length).toBe(2));
    expect(screen.getAllByTestId('skip-reason')[0].textContent).toMatch(/2.*no agreed due date/);
  });

  it('says when there is nothing to send today', async () => {
    reminderCampaignApi.preview.mockResolvedValue(withPlan({
      planned: [], skipped: [], totals: { messages: 0, parties: 0, amount: 0 },
    }));
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('nothing-today')).toBeTruthy());
  });

  it('offers a retry rather than a blank page when loading fails', async () => {
    reminderCampaignApi.preview.mockRejectedValue({ response: { data: { error: 'nope' } } });
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('retry')).toBeTruthy());
  });
});

describe('who may do what', () => {
  it('does not offer staff the send button', async () => {
    reminderCampaignApi.preview.mockResolvedValue(withPlan({ settings: { enabled: true } }));
    renderScreen(ReminderCampaignPage, { auth: STAFF });
    await waitFor(() => screen.getAllByTestId('planned-row'));
    expect(screen.queryByTestId('send-run')).toBeNull();
  });

  it('does not offer staff the settings', async () => {
    renderScreen(ReminderCampaignPage, { auth: STAFF });
    await waitFor(() => screen.getAllByTestId('planned-row'));
    expect(screen.queryByTestId('enabled')).toBeNull();
  });

  it('lets an owner switch the feature on', async () => {
    const save = vi.spyOn(reminderCampaignApi, 'saveSettings').mockResolvedValue({ ok: true });
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('enabled'));
    fireEvent.click(screen.getByTestId('enabled'));
    await waitFor(() => expect(save).toHaveBeenCalledWith({ enabled: true }));
  });

  it('lets an owner turn a single stage off', async () => {
    const save = vi.spyOn(reminderCampaignApi, 'saveSettings').mockResolvedValue({ ok: true });
    renderScreen(ReminderCampaignPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('stage-toggle').length).toBe(2));
    fireEvent.click(screen.getAllByTestId('stage-toggle')[0].querySelector('input'));
    await waitFor(() => {
      const arg = save.mock.calls[0][0];
      expect(arg.stages).not.toContain('before_due');
      expect(arg.stages).toContain('after_30');
    });
  });
});
