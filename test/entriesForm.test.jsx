/** The General Entry form after the data-entry rework (#19). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen';
import EntriesPage from '../src/pages/accounting/EntriesPage';
import { ledgerApi } from '../src/services/api';

const ACCOUNTS = [
  { key: 'cash', name: 'Cash in hand', group: 'assets' },
  { key: 'sales', name: 'Sales', group: 'income' },
];

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(ledgerApi, 'accounts').mockResolvedValue(ACCOUNTS);
  if (ledgerApi.entries) vi.spyOn(ledgerApi, 'entries').mockResolvedValue({ rows: [], total: 0 });
});

const openForm = async () => {
  renderScreen(EntriesPage, { auth: OWNER });
  await waitFor(() => screen.getByTestId('new-voucher'));
  fireEvent.click(screen.getByTestId('new-voucher'));
  await waitFor(() => expect(screen.getAllByTestId('line-dr').length).toBeGreaterThan(0));
};

describe('the General Entry form', () => {
  it('will not let one line be both a debit and a credit', async () => {
    await openForm();
    const dr = screen.getAllByTestId('line-dr')[0];
    const cr = screen.getAllByTestId('line-cr')[0];
    fireEvent.change(dr, { target: { value: '500' } });
    expect(dr.value).toBe('500');
    // Typing a credit on the same line must clear the debit, not add to it.
    fireEvent.change(cr, { target: { value: '300' } });
    await waitFor(() => expect(screen.getAllByTestId('line-dr')[0].value).toBe(''));
    expect(screen.getAllByTestId('line-cr')[0].value).toBe('300');
  });

  it('totals each column under its own column', async () => {
    await openForm();
    fireEvent.change(screen.getAllByTestId('line-dr')[0], { target: { value: '1500' } });
    fireEvent.change(screen.getAllByTestId('line-cr')[1], { target: { value: '1000' } });
    await waitFor(() => expect(screen.getByTestId('total-dr').textContent).toMatch(/1,500/));
    expect(screen.getByTestId('total-cr').textContent).toMatch(/1,000/);
  });

  it('says HOW FAR OUT the entry is, and which side is short', async () => {
    await openForm();
    fireEvent.change(screen.getAllByTestId('line-dr')[0], { target: { value: '1500' } });
    fireEvent.change(screen.getAllByTestId('line-cr')[1], { target: { value: '1000' } });
    // "Not balanced" alone leaves you hunting; the amount is the useful part.
    await waitFor(() => {
      const t = screen.getByTestId('balance-state').textContent;
      expect(t).toMatch(/500/);
      expect(t).toMatch(/Dr/);
    });
  });

  it('flips the side when the credit is the larger one', async () => {
    await openForm();
    fireEvent.change(screen.getAllByTestId('line-dr')[0], { target: { value: '400' } });
    fireEvent.change(screen.getAllByTestId('line-cr')[1], { target: { value: '900' } });
    await waitFor(() => expect(screen.getByTestId('balance-state').textContent).toMatch(/\(Cr\)/));
  });

  it('reports balance once the two sides agree', async () => {
    await openForm();
    fireEvent.change(screen.getAllByTestId('line-dr')[0], { target: { value: '750' } });
    fireEvent.change(screen.getAllByTestId('line-cr')[1], { target: { value: '750' } });
    await waitFor(() => expect(screen.getByTestId('balance-state').textContent).toMatch(/Balanced/i));
  });

  it('asks for a second line rather than calling one line unbalanced', async () => {
    await openForm();
    fireEvent.change(screen.getAllByTestId('line-dr')[0], { target: { value: '750' } });
    // One line with an amount is incomplete, not out of balance — saying
    // "unbalanced" would send somebody looking for a figure that is not wrong.
    await waitFor(() => expect(screen.getByTestId('balance-state').textContent).toMatch(/at least two lines/i));
  });

  it('adds a line from the keyboard, without reaching for the mouse', async () => {
    await openForm();
    const before = screen.getAllByTestId('line-dr').length;
    fireEvent.keyDown(screen.getAllByTestId('line-dr')[0], { key: 'Enter' });
    await waitFor(() => expect(screen.getAllByTestId('line-dr').length).toBe(before + 1));
  });

  it('right-aligns the amount boxes', async () => {
    await openForm();
    // Money read down a column only scans if the digits line up.
    expect(screen.getAllByTestId('line-dr')[0].style.textAlign).toBe('right');
    expect(screen.getAllByTestId('line-cr')[0].style.textAlign).toBe('right');
  });
});
