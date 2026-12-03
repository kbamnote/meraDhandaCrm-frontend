/**
 * The Purchase Invoices filter bar — the same one Sales Invoices has.
 *
 * Period, amount band and overdue-only sit under the status chips and
 * answer a different question from them: a chip says WHICH STATE, these say
 * WHICH ONES. The two have to compose, so picking 'Unpaid' inside a chosen
 * month shows the unpaid bills of that month and not of all time.
 *
 * The KPI cards follow the bar for the same reason they do on Sales:
 * choosing a month and still being shown the year's payable is the kind of
 * number someone reads out in a meeting.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const iso = (d) => d.toISOString().slice(0, 10);
const shift = (days) => { const d = new Date(); d.setDate(d.getDate() + days); return iso(d); };

// Two bills dated today, one a long time ago. B-OLD is also past its due
// date with money still owed, so it is the only overdue one.
const BILLS = {
  b1: { poNo: 'B-NEW-1', vendorName: 'Kagaz Mart', status: 'received', date: iso(new Date()), dueDate: shift(30), total: 1000, taxTotal: 180, taxable: 820, paidAmount: 0 },
  b2: { poNo: 'B-NEW-2', vendorName: 'Ink House', status: 'received', date: iso(new Date()), dueDate: shift(30), total: 50000, taxTotal: 9000, taxable: 41000, paidAmount: 50000 },
  b3: { poNo: 'B-OLD', vendorName: 'Film Co', status: 'received', date: '2020-04-01', dueDate: '2020-05-01', total: 300, taxTotal: 54, taxable: 246, paidAmount: 0 },
  o1: { poNo: 'PO-DRAFT', vendorName: 'Board Traders', status: 'sent', date: iso(new Date()), dueDate: '2020-01-01', total: 7777, taxTotal: 0, taxable: 7777, paidAmount: 0 },
};

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    cb({ val: () => (refObj.path === 'mpw/purchaseOrders' ? BILLS : {}) });
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    ledgerApi: { ...actual.ledgerApi, accounts: vi.fn(async () => []) },
    accountingApi: {
      ...actual.accountingApi,
      purchaseOrders: vi.fn(async () => []),
      bankAccounts: vi.fn(async () => []),
    },
  };
});

const { default: PurchasesPage } = await import('../src/pages/accounting/PurchasesPage.jsx');

const shown = () => ['B-NEW-1', 'B-NEW-2', 'B-OLD', 'PO-DRAFT'].filter((no) => screen.queryByText(no));
const kpi = (label) => {
  const card = screen.getAllByText(label).map((n) => n.closest('.card')).find((c) => c && within(c).queryByTestId('kpi-value'));
  return within(card).getByTestId('kpi-value').textContent;
};

beforeEach(() => { renderScreen(PurchasesPage); });

describe('the purchase invoices filter bar', () => {
  it('is there, with the period, the amount band and overdue-only', async () => {
    await waitFor(() => expect(screen.getByTestId('purchase-period')).toBeTruthy());
    expect(screen.getByTestId('purchase-min')).toBeTruthy();
    expect(screen.getByTestId('purchase-max')).toBeTruthy();
    expect(screen.getByTestId('purchase-overdue')).toBeTruthy();
  });

  it('shows everything until a filter is set', async () => {
    await waitFor(() => expect(shown()).toHaveLength(4));
  });

  it('narrows to the chosen period', async () => {
    await waitFor(() => expect(shown()).toHaveLength(4));
    fireEvent.change(screen.getByTestId('purchase-period'), { target: { value: 'month' } });
    await waitFor(() => expect(shown()).not.toContain('B-OLD'));
    expect(shown()).toContain('B-NEW-1');
  });

  it('keeps the amount band, both ends', async () => {
    await waitFor(() => expect(shown()).toHaveLength(4));
    fireEvent.change(screen.getByTestId('purchase-min'), { target: { value: '500' } });
    await waitFor(() => expect(shown()).not.toContain('B-OLD'));   // ₹300, under the floor
    expect(shown()).toContain('B-NEW-1');                          // ₹1,000 is above it
    fireEvent.change(screen.getByTestId('purchase-max'), { target: { value: '8000' } });
    await waitFor(() => expect(shown()).not.toContain('B-NEW-2')); // ₹50,000
    expect(shown()).toContain('PO-DRAFT');                         // ₹7,777
  });

  it('counts only an unsettled bill past its due date as overdue', async () => {
    await waitFor(() => expect(shown()).toHaveLength(4));
    fireEvent.click(screen.getByTestId('purchase-overdue'));
    await waitFor(() => expect(shown()).toEqual(['B-OLD']));
    // A draft order is past its date too, but it is not a debt yet.
    expect(shown()).not.toContain('PO-DRAFT');
    // And a fully settled bill is history, not an overdue.
    expect(shown()).not.toContain('B-NEW-2');
  });

  it('composes with the status chips rather than replacing them', async () => {
    await waitFor(() => expect(shown()).toHaveLength(4));
    fireEvent.change(screen.getByTestId('purchase-period'), { target: { value: 'month' } });
    // The chip, not a row's status badge — both read 'Unpaid'.
    const chip = screen.getAllByText('Unpaid').find((n) => n.tagName === 'BUTTON');
    fireEvent.click(chip);
    await waitFor(() => expect(shown()).toEqual(['B-NEW-1']));
  });

  it('moves the KPI cards with the filters', async () => {
    await waitFor(() => expect(kpi('Purchase Invoices')).toContain('51,300'));
    fireEvent.change(screen.getByTestId('purchase-period'), { target: { value: 'month' } });
    // B-OLD's ₹300 drops out; the draft order never counted.
    await waitFor(() => expect(kpi('Purchase Invoices')).toContain('51,000'));
  });

  it('offers Clear once something is set, and puts everything back', async () => {
    await waitFor(() => expect(shown()).toHaveLength(4));
    expect(screen.queryByTestId('purchase-clear')).toBeNull();
    fireEvent.click(screen.getByTestId('purchase-overdue'));
    await waitFor(() => expect(screen.getByTestId('purchase-clear')).toBeTruthy());
    fireEvent.click(screen.getByTestId('purchase-clear'));
    await waitFor(() => expect(shown()).toHaveLength(4));
  });
});
