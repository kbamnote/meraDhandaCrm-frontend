/** The employee's side of location tracking (#13). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER, STAFF } from './renderScreen';
import LocationPrivacyPage from '../src/pages/LocationPrivacyPage';
import { locationPrivacyApi } from '../src/services/api';

const NOTICE = {
  text: 'While you are punched in, this app records where your phone is.\nWho can see it: the owner, and managers who have been given access by name.',
  version: 1,
  consent: { given: false, version: null, at: null, current: false },
  tracked: true,
  settings: { workStart: '09:00', workEnd: '21:00', requireConsent: true },
};
const LOG = {
  userId: 'u1', count: 2,
  rows: [
    { at: 1765000000000, kind: 'live', forDate: '2026-12-14', watcherName: 'Kunal Bamnote' },
    { at: 1764900000000, kind: 'history', forDate: '2026-12-13', watcherName: 'Kunal Bamnote' },
  ],
};
const STATUS = {
  settings: { workStart: '09:00', workEnd: '21:00', requireConsent: true, enforceHours: true },
  rows: [
    { userId: 'u1', name: 'Rep One', role: 'sales', given: true, version: 1, current: true, at: 1765000000000 },
    { userId: 'u2', name: 'Rep Two', role: 'sales', given: false, version: null, current: false, at: null },
  ],
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(locationPrivacyApi, 'notice').mockResolvedValue(NOTICE);
  vi.spyOn(locationPrivacyApi, 'accessLog').mockResolvedValue(LOG);
  vi.spyOn(locationPrivacyApi, 'consentStatus').mockResolvedValue(STATUS);
});

describe('what every tracked employee can see', () => {
  it('shows the notice in full, not a summary of it', async () => {
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => expect(screen.getByTestId('notice-text').textContent).toContain('records where your phone is'));
    expect(screen.getByTestId('notice-text').textContent).toContain('managers who have been given access');
  });

  it('lists who looked, and what kind of look it was', async () => {
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => expect(screen.getAllByTestId('log-row').length).toBe(2));
    const text = screen.getAllByTestId('log-row').map((r) => r.textContent).join(' | ');
    expect(text).toMatch(/Kunal Bamnote/);
    expect(text).toMatch(/saw you on the map/);
    expect(text).toMatch(/opened your route/);
  });

  it('reads the employee\'s OWN log without asking for a user id', async () => {
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => expect(locationPrivacyApi.accessLog).toHaveBeenCalled());
    // Passing an id would make this a page for looking at other people.
    expect(locationPrivacyApi.accessLog.mock.calls[0][0]).toBeUndefined();
  });

  it('says plainly when nobody has looked', async () => {
    locationPrivacyApi.accessLog.mockResolvedValue({ userId: 'u1', count: 0, rows: [] });
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => expect(screen.getByTestId('log-empty')).toBeTruthy());
  });

  it('records consent when accepted', async () => {
    const set = vi.spyOn(locationPrivacyApi, 'setConsent').mockResolvedValue({ ok: true });
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => screen.getByTestId('give-consent'));
    fireEvent.click(screen.getByTestId('give-consent'));
    await waitFor(() => expect(set).toHaveBeenCalledWith(true));
  });

  it('warns before letting consent be withdrawn', async () => {
    locationPrivacyApi.notice.mockResolvedValue({
      ...NOTICE, consent: { given: true, version: 1, at: 1765000000000, current: true },
    });
    const set = vi.spyOn(locationPrivacyApi, 'setConsent').mockResolvedValue({ ok: true });
    const confirm = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => screen.getByTestId('withdraw-consent'));
    fireEvent.click(screen.getByTestId('withdraw-consent'));
    expect(confirm.mock.calls[0][0]).toMatch(/stop being visible/i);
    expect(set).not.toHaveBeenCalled();
  });

  it('treats consent to older wording as not accepted', async () => {
    locationPrivacyApi.notice.mockResolvedValue({
      ...NOTICE, consent: { given: true, version: 0, at: 1, current: false },
    });
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => expect(screen.getByTestId('consent-pending').textContent).toMatch(/wording has changed/i));
  });

  it('reassures somebody who is not tracked at all', async () => {
    locationPrivacyApi.notice.mockResolvedValue({ ...NOTICE, tracked: false });
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => expect(screen.getByTestId('not-tracked').textContent).toMatch(/not being recorded/i));
  });

  it('does not show staff the team list', async () => {
    renderScreen(LocationPrivacyPage, { auth: STAFF });
    await waitFor(() => screen.getByTestId('notice-text'));
    expect(screen.queryByTestId('consent-row')).toBeNull();
  });
});

describe('what management additionally sees', () => {
  it('shows who has accepted and who has not', async () => {
    renderScreen(LocationPrivacyPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('consent-row').length).toBe(2));
    const text = screen.getAllByTestId('consent-row').map((r) => r.textContent).join(' | ');
    expect(text).toMatch(/Rep One.*accepted/);
    expect(text).toMatch(/Rep Two.*not accepted/);
  });

  it('warns that requiring consent hides the people who have not given it', async () => {
    renderScreen(LocationPrivacyPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('consent-warning').textContent).toMatch(/1 of 2/));
  });

  it('saves a change to the working hours', async () => {
    const save = vi.spyOn(locationPrivacyApi, 'saveSettings').mockResolvedValue({ settings: STATUS.settings });
    renderScreen(LocationPrivacyPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('work-start'));
    fireEvent.blur(screen.getByTestId('work-start'), { target: { value: '10:00' } });
    await waitFor(() => expect(save).toHaveBeenCalledWith({ workStart: '10:00' }));
  });
});
