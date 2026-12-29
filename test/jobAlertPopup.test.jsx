import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { act, cleanup, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

let rows; const on = {};
vi.mock('../src/services/api.js', () => ({ meApi: { notifications: async () => rows, readNotification: async () => ({}) }, ordersApi: { overdue: async () => ({ rows: [] }) } }));
vi.mock('../src/services/realtime.js', () => ({ socket: { on: (e, f) => { on[e] = f; }, off: () => {} } }));
import JobAlertPopup from '../src/components/common/JobAlertPopup.jsx';

const alertFor = (id, link, title, extra = { forUser: 'me' }) => ({ id, type: 'job', title, body: 'PW-1 — Asha Traders', link, read: false, ts: 1, ...extra });
const arrive = async (row) => { rows = [row, ...rows]; await act(async () => { on['data:change']({ path: 'mpw/tenantNotifications' }); }); };
beforeEach(async () => { rows = [alertFor('old', '/qc', 'Old')]; await act(async () => { render(<MemoryRouter><JobAlertPopup /></MemoryRouter>); }); });
afterEach(cleanup);

it.each([
  ['/designer', '🎨', '🎨 New design job assigned', 'New design job assigned'],
  ['/jobsetter', '🛠', '🛠 Job ready for Job Setter', 'Job ready for Job Setter'],
  ['/production', '🏭', '🏭 Job in production', 'Job in production'],
  ['/qc', '🔍', '🔍 Job ready for QC', 'Job ready for QC'],
  ['/dispatch', '🚚', '🚚 Job ready for dispatch', 'Job ready for dispatch'],
  ['/production', '🏭', '↩️ QC sent a job back', 'QC sent a job back'],
])('%s pops up with its own picture', async (link, icon, title, shown) => {
  expect(screen.queryByRole('dialog')).toBeNull();
  await arrive(alertFor('new', link, title));
  expect(screen.getByRole('heading').textContent).toBe(shown);
  expect(screen.getByText(icon)).toBeTruthy();
  expect(screen.getByText('PW-1 — Asha Traders')).toBeTruthy();
});

it('does not interrupt everybody for a notice to the whole company', async () => {
  await arrive(alertFor('all', '/job-cards', 'New job card', { forUser: null, forRole: null }));
  expect(screen.queryByRole('dialog')).toBeNull();
});
