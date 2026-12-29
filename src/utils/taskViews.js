/**
 * The Daily Tasks views, as asked for by management.
 *
 * They overlap on purpose: Balance is everything still left, and a carried or
 * a stuck task is part of it. Keep in step with the server's
 * services/taskViews.js, which counts the same views for the calendar. All is
 * the one difference: finished work is listed only under Completed, while the
 * calendar still counts it, to show how much of a day is done.
 */
export const VIEWS = ['all', 'carried', 'in_progress', 'on_hold', 'not_completed', 'completed', 'balance', 'cancelled', 'pending'];

/** Finished or called off: either way nobody is waiting on it. */
export const isClosed = (x) => x.status === 'completed' || x.status === 'cancelled';

/**
 * Did this task start life on an earlier day? Any sign is enough: a task moved
 * by hand may carry the date without the count, and one still sitting on an
 * old date is carried as far as the day being looked at is concerned.
 */
export const isCarried = (x, day) => Number(x.carryCount) > 0
  || (!!x.originalDate && !!x.date && x.originalDate < x.date)
  || (!!day && !!x.date && x.date < day);

/** A copy the system closed because the original was answered is not work. */
export const isRealTask = (x) => !x.cancelledAsDuplicateOf;

export function inView(x, view, day) {
  if (view === 'all') return x.status !== 'completed';
  if (view === 'on_hold') return x.status === 'on_hold';
  if (view === 'in_progress') return x.status === 'in_progress';
  if (view === 'completed' || view === 'cancelled') return x.status === view;
  if (isClosed(x)) return false;
  if (view === 'carried') return isCarried(x, day);
  if (view === 'not_completed') return x.status === 'not_completed';
  if (view === 'pending') return x.status === 'pending';
  return true; // balance
}

/** 'YYYY-MM' moved by whole months. */
export function shiftMonth(month, by) {
  const [y, m] = month.split('-').map(Number);
  return new Date(Date.UTC(y, m - 1 + by, 1)).toISOString().slice(0, 7);
}

/** The month as weeks of seven, Monday first, with null outside the month. */
export function monthCells(month) {
  const [y, m] = month.split('-').map(Number);
  const lead = (new Date(Date.UTC(y, m - 1, 1)).getUTCDay() + 6) % 7;
  const count = new Date(Date.UTC(y, m, 0)).getUTCDate();
  const cells = Array(lead).fill(null);
  for (let d = 1; d <= count; d += 1) cells.push(`${month}-${String(d).padStart(2, '0')}`);
  while (cells.length % 7) cells.push(null);
  return cells;
}
