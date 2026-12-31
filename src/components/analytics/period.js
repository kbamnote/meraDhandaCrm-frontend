/**
 * The period Analytics is looking at, kept as one word in the address:
 * 'quarter' is the present quarter, 'quarter.2026-07' the one starting in July
 * 2026, 'custom.2026-10-03.2026-11-20' any two dates, 'all' no dates at all.
 */
/** The kinds that are picked by name, and how many months each lasts. */
export const KINDS = ['month', 'quarter', 'fy'];
const LENGTH = { month: 1, quarter: 3, fy: 12 };
const DAY = /^(19|20)\d\d-\d\d-\d\d$/;

const iso = (d) => d.toISOString().slice(0, 10);
const shopToday = (now) => iso(new Date(now + 330 * 60000));
const isDay = (s) => DAY.test(s || '') && !Number.isNaN(Date.parse(s)) && iso(new Date(s)) === s;
/** A 'YYYY-MM', so many months later. */
const addMonths = (month, n) => {
  const [y, m] = month.split('-').map(Number);
  return iso(new Date(Date.UTC(y, m - 1 + n, 1))).slice(0, 7);
};
/** The first month of the month, quarter or financial year that this month is in. */
const startOf = (kind, month) => {
  const m = Number(month.slice(5)) - 1;
  if (kind === 'fy') return addMonths(month, -((m + 9) % 12));
  return addMonths(month, -(m % LENGTH[kind]));
};

/** What the address says, or this month if it says nothing we know. */
export function readPeriod(period, now = Date.now()) {
  const today = shopToday(now);
  const [kind, a, b] = String(period || '').split('.');
  if (kind === 'all') return { kind };
  // Links saved when this was a button.
  if (kind === 'lastMonth') return { kind: 'month', start: addMonths(today.slice(0, 7), -1) };
  if (kind === 'custom') {
    return isDay(a) && isDay(b) && a <= b ? { kind, from: a, to: b } : { kind, from: `${today.slice(0, 7)}-01`, to: today };
  }
  if (!LENGTH[kind]) return { kind: 'month', start: today.slice(0, 7) };
  const present = startOf(kind, today.slice(0, 7));
  const asked = isDay(`${a}-01`) ? startOf(kind, a) : present;
  return { kind, start: asked > present ? present : asked };
}

/** The dates behind a period, by the shop's own calendar. One still running ends today. */
export function periodDates(period, now = Date.now()) {
  const p = readPeriod(period, now);
  if (p.kind === 'all') return {};
  if (p.kind === 'custom') return { from: p.from, to: p.to };
  const today = shopToday(now);
  const [y, m] = p.start.split('-').map(Number);
  const end = iso(new Date(Date.UTC(y, m - 1 + LENGTH[p.kind], 0)));
  return { from: `${p.start}-01`, to: end < today ? end : today };
}

/** The ones to pick from, newest first, always with the one being looked at. */
export function periodChoices(kind, period, now = Date.now()) {
  const picked = readPeriod(period, now);
  const present = startOf(kind, shopToday(now).slice(0, 7));
  const count = { month: 12, quarter: 8, fy: 10 }[kind];
  const list = Array.from({ length: count }, (_, i) => addMonths(present, -i * LENGTH[kind]));
  return picked.kind !== kind || list.includes(picked.start) ? list : [...list, picked.start];
}

/** How a choice is written in the address. The present one has no date, so a saved link moves on with it. */
export const periodWord = (kind, start, now = Date.now()) => (start === startOf(kind, shopToday(now).slice(0, 7)) ? kind : `${kind}.${start}`);

/** "November 2026", "Oct – Dec 2026", "2026-27". */
export function periodName(kind, start, locale = 'en-IN') {
  const [y] = start.split('-').map(Number);
  if (kind === 'fy') return `${y}-${String(y + 1).slice(2)}`;
  const name = (month, how) => new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, { month: how, timeZone: 'UTC' });
  if (kind === 'month') return `${name(start, 'long')} ${y}`;
  return `${name(start, 'short')} – ${name(addMonths(start, 2), 'short')} ${y}`;
}
