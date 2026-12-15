/**
 * A list heading you can shut.
 *
 * A manager looking at everyone's day sees the same list once per person
 * — two people on a 27-task list is 54 rows — and scrolling all of it to
 * reach the second list is hunting, not reading. But a fitter with four
 * tasks should not have to click to see four tasks, so the default is
 * decided by the SIZE OF THE DAY rather than by who is looking.
 */
import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const L = 'CGP - Game Development';
const task = (n, over = {}) => ({
  id: `t${n}`, date: '2026-12-11', title: `Task number ${n}`,
  assignedTo: 'u1', assignedToName: 'Pranay Charde', status: 'todo',
  listId: 'L1', listTitle: L, listOrder: n,
  deadlineDate: '2026-12-11', deadlineTime: '19:00', ...over,
});

const { state } = vi.hoisted(() => ({ state: { tasks: [] } }));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    uploadApi: { upload: vi.fn() },
    dailyTasksApi: {
      ...a.dailyTasksApi,
      list: vi.fn(async () => ({ tasks: state.tasks, previousPending: [] })),
      dashboard: vi.fn(async () => ({ summary: {}, employees: [], departments: [] })),
    },
  };
});

const { default: DailyTasksPage, listsStartOpen, DAY_OPENS_UPTO } = await import('../src/pages/DailyTasksPage.jsx');

const show = async (tasks) => {
  state.tasks = tasks;
  renderScreen(DailyTasksPage);
  await waitFor(() => expect(screen.getAllByTestId('task-list-toggle').length).toBeGreaterThan(0));
};

describe('when a list starts open', () => {
  it('opens a short day and shuts a long one', () => {
    expect(listsStartOpen({ total: DAY_OPENS_UPTO, filtered: false })).toBe(true);
    expect(listsStartOpen({ total: DAY_OPENS_UPTO + 1, filtered: false })).toBe(false);
  });

  it('always opens when the page is filtered', () => {
    // Somebody who narrowed the page to "Pending" has said what they want
    // to see; answering with shut headings hides the very thing they
    // asked for. A search that hides its results is not a search.
    expect(listsStartOpen({ total: 500, filtered: true })).toBe(true);
  });
});

describe('the heading on screen', () => {
  it('shows a short day straight away', async () => {
    await show([task(1), task(2), task(3)]);
    expect(screen.getByTestId('task-list-toggle').getAttribute('aria-expanded')).toBe('true');
    expect(screen.getByText('Task number 1')).toBeTruthy();
  });

  it('keeps a long day shut until the heading is clicked', async () => {
    await show(Array.from({ length: 12 }, (_, i) => task(i)));
    const toggle = screen.getByTestId('task-list-toggle');
    expect(toggle.getAttribute('aria-expanded')).toBe('false');
    expect(screen.getByTestId('task-list-body').hidden).toBe(true);

    fireEvent.click(toggle);
    await waitFor(() => expect(screen.getByTestId('task-list-body').hidden).toBe(false));
    expect(screen.getByTestId('task-list-toggle').getAttribute('aria-expanded')).toBe('true');
    expect(within(screen.getByTestId('task-list-body')).getByText('Task number 0')).toBeTruthy();

    // And shuts again, so a long day can be put back out of the way.
    fireEvent.click(screen.getByTestId('task-list-toggle'));
    await waitFor(() => expect(screen.getByTestId('task-list-body').hidden).toBe(true));
  });

  it('still answers "how much is left here?" while shut', async () => {
    await show([...Array.from({ length: 11 }, (_, i) => task(i)), task(99, { status: 'completed' })]);
    const head = screen.getByTestId('task-list-toggle');
    expect(head.getAttribute('aria-expanded')).toBe('false');
    // The count is the whole point of a shut heading: it has to be
    // readable without opening the list.
    expect(within(head).getByTestId('task-list-progress').textContent).toBe('1 of 12 done');
    expect(within(head).getByTestId('task-list-title').textContent).toBe(L);
  });

  it('does not offer show-all for a single list', async () => {
    await show(Array.from({ length: 12 }, (_, i) => task(i)));
    expect(screen.queryByTestId('lists-expand-all')).toBeNull();
  });

  it('opens and shuts every list at once', async () => {
    // Ungrouped, but NOT self-added: work somebody added for themselves
    // has its own tab now, and this test is about two lists in one pile.
    await show([...Array.from({ length: 12 }, (_, i) => task(i)), task(50, { listId: null, listTitle: null })]);
    expect(screen.getAllByTestId('task-list-group')).toHaveLength(2);
    fireEvent.click(screen.getByTestId('lists-expand-all'));
    await waitFor(() => {
      const toggles = screen.getAllByTestId('task-list-toggle');
      expect(toggles.every((t) => t.getAttribute('aria-expanded') === 'true')).toBe(true);
    });

    fireEvent.click(screen.getByTestId('lists-collapse-all'));
    await waitFor(() => {
      const toggles = screen.getAllByTestId('task-list-toggle');
      expect(toggles.every((t) => t.getAttribute('aria-expanded') === 'false')).toBe(true);
    });
  });
});
