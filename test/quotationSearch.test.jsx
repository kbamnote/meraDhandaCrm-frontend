/** Quotation search: looks past the open ones, and forgives dots and gaps. */
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { fireEvent, screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen';
import QuotationsPage, { matchesSearch } from '../src/pages/accounting/QuotationsPage';
import { accountingApi } from '../src/services/api';

const ROWS = [
  { id: '1', invoiceNo: 'QT-26-27-034', clientName: 'A.D. Prints', status: 'expired', date: '2026-12-01', total: 5, daysLeft: -20 },
  { id: '2', invoiceNo: 'QT-26-27-035', clientName: 'Sharma Designs', status: 'accepted', date: '2026-12-02', total: 6, daysLeft: 2 },
];
const answer = ({ status }) => ({ rows: status === 'all' ? ROWS : ROWS.filter((r) => r.status === status), counts: { open: 0, all: 2 } });
const box = () => screen.getByTestId('quote-search');
const filter = () => screen.getByTestId('quote-status-filter');
const type = (value) => fireEvent.change(box(), { target: { value } });

describe('quotation search', () => {
  beforeEach(() => {
    vi.restoreAllMocks();
    vi.spyOn(accountingApi, 'quotations').mockImplementation(async (p) => answer(p));
  });

  it('finds an expired quotation while the filter was on Open, then goes back', async () => {
    renderScreen(QuotationsPage);
    await waitFor(() => expect(accountingApi.quotations).toHaveBeenCalledWith({ status: 'open' }));
    expect(screen.queryByTestId('quote-row')).toBeNull();
    type('a.d');
    await waitFor(() => expect(screen.getAllByTestId('quote-row')).toHaveLength(1));
    expect(screen.getByText('A.D. Prints')).toBeTruthy();
    expect(filter().value).toBe('all');
    type('035');
    expect(screen.getByText('Sharma Designs')).toBeTruthy();
    fireEvent.change(filter(), { target: { value: 'expired' } });
    await waitFor(() => expect(screen.queryByTestId('quote-row')).toBeNull());
    type('');
    await waitFor(() => expect(filter().value).toBe('open'));
  });

  it('keeps the newest answer when an older one arrives late', async () => {
    let late;
    accountingApi.quotations.mockImplementation((p) => (p.status === 'open' ? new Promise((ok) => { late = () => ok(answer(p)); }) : Promise.resolve(answer(p))));
    renderScreen(QuotationsPage);
    type('sharma');
    await waitFor(() => expect(screen.getAllByTestId('quote-row')).toHaveLength(1));
    late();
    await new Promise((ok) => setTimeout(ok, 20));
    expect(screen.getAllByTestId('quote-row')).toHaveLength(1);
  });

  it('matches names however the dots and gaps were typed', () => {
    const hit = (clientName, typed) => matchesSearch({ clientName, invoiceNo: 'QT-26-27-035' }, typed);
    ['A.D. Prints', 'A D Prints', 'AD Prints', 'a.d'].forEach((n) => expect(hit(n, 'a.d')).toBe(true));
    ['Sharma Designs', 'Shraddha', 'Ezzy'].forEach((n) => expect(hit(n, 'a.d')).toBe(false));
    expect(hit('Ezzy', 'zzy')).toBe(true);
    expect(hit('Ezzy', '27-035')).toBe(true);
    expect(hit('Ezzy', 'qt 26 27 035')).toBe(true);
    expect(hit('शर्मा प्रिंट', 'शर्मा')).toBe(true);
    expect(hit('Ezzy', '..')).toBe(false);
  });
});
