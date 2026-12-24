/**
 * Seeing what you finished on earlier days.
 *
 * The day's fetch is one date plus what is still open from before it. A
 * completed task therefore leaves the screen when the date moves on, and the
 * person who did it had no way back to it except stepping through the
 * calendar a day at a time, guessing. This is the way back.
 *
 * It is a second request, made on request, and it must ask the right
 * question: my work, completed, over a window that ends at the day on screen.
 * A manager's unfiltered list is the whole company, so "mine" has to be said
 * out loud or a manager would be shown everybody's.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const { listCalls } = vi.hoisted(() => ({ listCalls: [] }));

const today = new Date().toISOString().slice(0, 10);

const TODAYS = [
  { id: 't1', date: today, title: 'Print the flex banner', assignedTo: OWNER.profile.id, status: 'todo' },
  { id: 't2', date: today, title: 'Deliver to ABC client', assignedTo: OWNER.profile.id, status: 'completed' },
];

const EARLIER = [
  { id: 'e1', date: '2026-12-02', title: 'Mounted the hoarding', assignedTo: OWNER.profile.id, status: 'completed' },
  { id: 'e2', date: '2026-12-09', title: 'Delivered the menu cards', assignedTo: OWNER.profile.id, status: 'completed' },
  // The server answers the whole window, today included. Today is already
  // on screen above, so it must not be repeated underneath.
  { id: 't2', date: today, title: 'Deliver to ABC client', assignedTo: OWNER.profile.id, status: 'completed' },
];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    usersApi: { ...a.usersApi, list: vi.fn(async () => ({ users: [] })) },
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async (params) => {
        listCalls.push(params);
        if (params && params.status === 'completed') return { tasks: EARLIER };
        return { tasks: TODAYS, previousPending: [] };
      }),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
      reportingGate: vi.fn(async () => ({ required: false })),
    },
  };
});

const { default: DailyTasksPage } = await import('../src/pages/DailyTasksPage.jsx');

const historyCall = () => listCalls.find((p) => p && p.status === 'completed');

beforeEach(() => { listCalls.length = 0; });

describe('my completed work from earlier days', () => {
  it('is not fetched until it is asked for', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-completed')).toBeTruthy());
    // The day loads; the history does not come with it.
    expect(historyCall()).toBeUndefined();
  });

  it('asks for my completed work over the 30 days ending on the day shown', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-completed')).toBeTruthy());

    fireEvent.click(screen.getByTestId('bucket-completed'));
    fireEvent.click(screen.getByTestId('earlier-done-load'));

    await waitFor(() => expect(historyCall()).toBeTruthy());
    const call = historyCall();
    expect(call.status).toBe('completed');
    expect(call.to).toBe(today);
    // A manager's list is everyone's unless this says otherwise.
    expect(call.assignedTo).toBe(OWNER.profile.id);

    const days = Math.round((new Date(call.to) - new Date(call.from)) / 86400000);
    expect(days).toBe(29);
  });

  it('lists the earlier days and leaves today to the list above it', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-completed')).toBeTruthy());

    fireEvent.click(screen.getByTestId('bucket-completed'));
    fireEvent.click(screen.getByTestId('earlier-done-load'));

    await waitFor(() => expect(screen.getByTestId('earlier-done-list')).toBeTruthy());
    const rows = screen.getAllByTestId('earlier-done-row');
    expect(rows.length).toBe(2);

    const text = screen.getByTestId('earlier-done-list').textContent;
    expect(text).toContain('Mounted the hoarding');
    expect(text).toContain('Delivered the menu cards');

    // Newest first: the 9th before the 2nd.
    expect(rows[0].textContent).toContain('Delivered the menu cards');
    expect(rows[1].textContent).toContain('Mounted the hoarding');
  });

  it('says so plainly when there is nothing behind you', async () => {
    renderScreen(DailyTasksPage);
    await waitFor(() => expect(screen.getByTestId('bucket-completed')).toBeTruthy());

    EARLIER.length = 0;
    fireEvent.click(screen.getByTestId('bucket-completed'));
    fireEvent.click(screen.getByTestId('earlier-done-load'));

    await waitFor(() => expect(screen.getByTestId('earlier-done-empty')).toBeTruthy());
  });
});
