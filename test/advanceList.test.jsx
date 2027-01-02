import { beforeEach, expect, it, vi } from 'vitest';
import { act, fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen';

const h = vi.hoisted(() => ({ on: new Map(), salaries: vi.fn(), advances: vi.fn() }));
vi.mock('../src/services/realtime', async load => ({ ...(await load()), socket: {
  on: (e, cb) => { if (!h.on.has(e)) h.on.set(e, new Set()); h.on.get(e).add(cb); },
  off: (e, cb) => h.on.get(e)?.delete(cb), emit: () => {},
} }));
vi.mock('../src/services/api', async load => ({ ...(await load()), hrApi: { ...(await load()).hrApi, salaries: h.salaries, advances: h.advances } }));
const { default: SalaryAdmin } = await import('../src/components/common/SalaryAdmin');

const at = s => Date.parse(`${s}+05:30`);
const ask = { id: 'a1', userName: 'Sample One', amount: 2000, repayMode: 'next_salary', status: 'pending', appliedAt: at('2027-01-02T00:30') };
const fire = (event, data) => act(async () => { [...(h.on.get(event) || [])].forEach(cb => cb(data)); });
beforeEach(() => { h.on.clear(); h.salaries.mockReset().mockResolvedValue([{ userId: 'u1', name: 'Sample One', role: 'staff', salary: 8000, perDay: 307.69 }]); h.advances.mockReset().mockResolvedValue([]); });

it('shows a new request without a reload and keeps what is being typed', async () => {
  const view = renderScreen(SalaryAdmin);
  await screen.findByTestId('advance-empty');
  await screen.findByDisplayValue('8000');
  fireEvent.change(screen.getByDisplayValue('8000'), { target: { value: '8500' } });
  h.advances.mockResolvedValue([ask]);
  await fire('data:change', { path: 'mpw/clients' });
  await new Promise(r => setTimeout(r, 250));
  expect(h.advances).toHaveBeenCalledTimes(1);
  await fire('data:change', { path: 'mpw/salaryAdvances' });
  expect((await screen.findByTestId('advance-dates')).textContent).toBe('Request 2 Jan 2027');
  expect(h.advances).toHaveBeenLastCalledWith({ status: 'pending' });
  expect(screen.getByDisplayValue('8500')).toBeTruthy();
  view.unmount();
  expect(h.on.get('data:change').size).toBe(0);
});

it('dates every kind of advance', async () => {
  h.advances.mockResolvedValue([
    { ...ask, status: 'approved', outstanding: 2000, approvedAt: at('2027-01-03T10:00'), decidedAt: at('2027-01-03T10:00') },
    { ...ask, id: 'a2', status: 'approved', outstanding: 5000, recordedByAdmin: true, appliedAt: at('2026-12-22T18:48'), approvedAt: at('2026-12-22T18:48') },
    { ...ask, id: 'a3', status: 'rejected', decidedAt: at('2027-01-04T10:00') },
    { ...ask, id: 'a4', status: 'cancelled', decidedAt: at('2027-01-05T10:00') },
  ]);
  renderScreen(SalaryAdmin);
  await waitFor(() => expect(screen.getAllByTestId('advance-dates').map(e => e.textContent)).toEqual([
    'Request 2 Jan 2027 · Approved 3 Jan 2027', 'Diya 22 Dec 2026',
    'Request 2 Jan 2027 · Rejected 4 Jan 2027', 'Request 2 Jan 2027 · Wapas liya 5 Jan 2027']));
});

it('says when the list could not load instead of "no requests"', async () => {
  h.advances.mockRejectedValueOnce(new Error('down'));
  renderScreen(SalaryAdmin);
  expect(await screen.findByRole('alert')).toBeTruthy();
  expect(screen.queryByTestId('advance-empty')).toBeNull();
  fireEvent.click(screen.getByText('Phir try karein'));
  await screen.findByTestId('advance-empty');
  expect(screen.queryByRole('alert')).toBeNull();
});
