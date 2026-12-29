/** The chart under the calendar in Daily Tasks. */
import { expect, it } from 'vitest';
import { fireEvent, screen } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import TaskChart from '../src/components/tasks/TaskChart';

const card = { totalWorkload: 6, assigned: 6, incomingCarry: 4, newlyAssigned: 2, completed: 3, pending: 1, closingBalance: 2, cancelled: 1 };
const show = (cards) => renderScreen(TaskChart, { props: { ledger: cards && { cards } } });
const row = (label) => screen.getByText(label, { selector: 'li span' }).parentElement.textContent;
const length = (key) => Number(screen.getByTestId(`slice-${key}`).getAttribute('stroke-dasharray').split(' ')[0]);

it('counts every task once, across everybody on screen', () => {
  show([card, { totalWorkload: 4, assigned: 4, incomingCarry: 0, newlyAssigned: 4, completed: 2, pending: 0, closingBalance: 2, cancelled: 0 }]);
  expect(row('Completed')).toBe('Completed550%');
  expect(row('Pending')).toBe('Pending110%');
  expect(row('Other open work')).toBe('Other open work330%');
  expect(row('Cancelled')).toBe('Cancelled110%');
  expect(row('Carry forward')).toBe('Carry forward440%');
  expect(row('New Today')).toBe('New Today660%');
  expect(length('completed')).toBeCloseTo(49.3);
  expect(screen.getByRole('img').getAttribute('aria-label')).toBe('All Tasks 10: Completed 5, Pending 1, Other open work 3, Cancelled 1');
});

it('names a slice in the middle while it is pointed at', () => {
  show([card]);
  fireEvent.mouseEnter(screen.getByTestId('slice-completed'));
  expect(screen.getByText('Completed', { selector: 'text' })).toBeTruthy();
  fireEvent.mouseLeave(screen.getByTestId('slice-completed'));
  expect(screen.getByText('All Tasks', { selector: 'text' })).toBeTruthy();
});

it('shows an empty ring on a day without work, and nothing before the figures arrive', () => {
  show([{ totalWorkload: 0, assigned: 0, incomingCarry: 0, newlyAssigned: 0, completed: 0, pending: 0, closingBalance: 0, cancelled: 0 }]);
  expect(screen.queryByTestId('slice-completed')).toBeNull();
  expect(row('Completed')).toBe('Completed0—');
  expect(screen.getAllByTestId('task-chart')).toHaveLength(1);
  show(null);
  expect(screen.getAllByTestId('task-chart')).toHaveLength(1);
});
