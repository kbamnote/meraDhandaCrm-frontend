/**
 * The Work Calendar screen and the dashboard export row.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const saved = [];
const added = [];
const removed = [];
let holidayRows = [{ id: 'h1', date: '2026-12-25', name: 'Christmas', paid: true }];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    hrApi: {
      ...actual.hrApi,
      workCalendar: vi.fn(async () => ({
        weeklyOffs: [0],
        weeklyOffNames: ['Sunday'],
        leaveTypes: [
          { key: 'casual', label: 'Casual Leave', paid: true, perYear: 12 },
          { key: 'sick', label: 'Sick Leave', paid: true, perYear: 6 },
          { key: 'earned', label: 'Earned Leave', paid: true, perYear: 15 },
          { key: 'unpaid', label: 'Unpaid Leave', paid: false, perYear: null },
        ],
      })),
      saveWorkCalendar: vi.fn(async (b) => { saved.push(b); return { ok: true }; }),
      holidays: vi.fn(async () => ({ holidays: holidayRows })),
      addHoliday: vi.fn(async (b) => { added.push(b); return { ok: true }; }),
      removeHoliday: vi.fn(async (id) => { removed.push(id); return { ok: true }; }),
      workingDays: vi.fn(async () => ({
        from: '2026-12-01', to: '2026-12-14', totalDays: 14,
        weeklyOffs: 2, holidays: 1, holidayOnWeeklyOff: 1, workingDays: 11,
      })),
    },
  };
});

const { default: WorkCalendarPage } = await import('../src/pages/WorkCalendarPage.jsx');

beforeEach(() => {
  saved.length = 0; added.length = 0; removed.length = 0;
  holidayRows = [{ id: 'h1', date: '2026-12-25', name: 'Christmas', paid: true }];
  vi.spyOn(window, 'confirm').mockImplementation(() => true);
});

describe('the work calendar screen', () => {
  it('shows the configured weekly off as selected', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('weekly-off-0')).toBeTruthy());
    expect(screen.getByTestId('weekly-off-0').className).toMatch(/btn-primary/);
    expect(screen.getByTestId('weekly-off-1').className).not.toMatch(/btn-primary/);
  });

  it('saves the days that were ticked', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('weekly-off-6')).toBeTruthy());
    fireEvent.click(screen.getByTestId('weekly-off-6'));
    fireEvent.click(screen.getByTestId('save-calendar'));
    await waitFor(() => expect(saved.length).toBe(1));
    expect(saved[0].weeklyOffs).toEqual([0, 6]);
  });

  it('refuses to save a week with no day off', async () => {
    // An empty list would make every single day payable.
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('weekly-off-0')).toBeTruthy());
    fireEvent.click(screen.getByTestId('weekly-off-0'));
    await waitFor(() => expect(screen.getByTestId('no-offs-warning')).toBeTruthy());
    fireEvent.click(screen.getByTestId('save-calendar'));
    await new Promise((r) => setTimeout(r, 30));
    expect(saved).toEqual([]);
  });

  it('shows no entitlement box for unpaid leave', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('entitlement-casual')).toBeTruthy());
    expect(screen.queryByTestId('entitlement-unpaid')).toBeNull();
    expect(screen.getByText('No limit')).toBeTruthy();
  });

  it('carries changed entitlements into the save', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('entitlement-sick')).toBeTruthy());
    fireEvent.change(screen.getByTestId('entitlement-sick'), { target: { value: '9' } });
    fireEvent.click(screen.getByTestId('save-calendar'));
    await waitFor(() => expect(saved.length).toBe(1));
    expect(saved[0].leaveEntitlement.sick).toBe(9);
  });

  it('says a holiday on a weekly off is not counted twice', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('working-days-preview')).toBeTruthy());
    const txt = screen.getByTestId('working-days-preview').textContent;
    expect(txt).toMatch(/11/);
    expect(txt).toMatch(/not counted twice/);
  });

  it('lists the holidays', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('holiday-row').length).toBe(1));
    expect(screen.getByText('Christmas')).toBeTruthy();
  });

  it('needs both a date and a name to add one', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('add-holiday')).toBeTruthy());
    fireEvent.change(screen.getByTestId('holiday-date'), { target: { value: '2026-11-01' } });
    fireEvent.click(screen.getByTestId('add-holiday'));
    await new Promise((r) => setTimeout(r, 30));
    expect(added).toEqual([]);
    fireEvent.change(screen.getByTestId('holiday-name'), { target: { value: 'Diwali' } });
    fireEvent.click(screen.getByTestId('add-holiday'));
    await waitFor(() => expect(added.length).toBe(1));
    expect(added[0]).toEqual({ date: '2026-11-01', name: 'Diwali' });
  });

  it('confirms before removing a holiday', async () => {
    renderScreen(WorkCalendarPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('remove-holiday')).toBeTruthy());
    fireEvent.click(screen.getByTestId('remove-holiday'));
    await waitFor(() => expect(removed).toEqual(['h1']));
    expect(window.confirm.mock.calls[0][0]).toMatch(/payable again/);
  });
});
