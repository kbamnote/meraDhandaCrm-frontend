/**
 * The running account printed on a non-GST bill.
 *
 *   Total Amount      ₹ 11,200
 *   Received Amount   ₹ 0
 *   Previous Balance  ₹ 54,600
 *   Current Balance   ₹ 65,800
 *
 * Non-GST bills ONLY, by request: a cash bill goes to somebody running a
 * tab who wants the total in their hand, while a GST invoice goes to a
 * registered buyer who reconciles from their own books.
 */
import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const { partyCalls } = vi.hoisted(() => ({ partyCalls: [] }));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    accountingApi: {
      ...a.accountingApi,
      party: vi.fn(async (id, type) => {
        partyCalls.push({ id, type });
        return { summary: { outstanding: 65800 } };
      }),
    },
  };
});

const { splitBalance, wantsPreviousBalance, withPreviousBalance } =
  await import('../src/components/common/previousBalance.js');
const { default: InvoiceDocument } = await import('../src/components/common/InvoiceDocument.jsx');

const CASH = {
  id: 'c1', type: 'cash', clientId: 'p1', clientName: 'Royal Wedding',
  invoiceNo: 'MW-NG-26-27-0040', date: '2026-12-11',
  items: [{ name: 'Acrylic letters', qty: 80, rate: 140, amount: 11200 }],
  subtotal: 11200, taxTotal: 0, total: 11200, paidAmount: 0,
};

describe('the two figures', () => {
  it('splits the outstanding around this bill, as the page adds up', () => {
    // 54,600 owed before + 11,200 on this bill = 65,800 owed now.
    expect(splitBalance(65800, CASH)).toEqual({ previousBalance: 54600, currentBalance: 65800 });
  });

  it('shows previous equal to current when the bill is settled at the counter', () => {
    // A paid bill adds nothing to what the customer owes, so the two
    // rows match. That is right, not a bug.
    expect(splitBalance(54600, { ...CASH, paidAmount: 11200 }))
      .toEqual({ previousBalance: 54600, currentBalance: 54600 });
  });

  it('never counts a partly paid bill twice', () => {
    expect(splitBalance(60200, { ...CASH, paidAmount: 5600 }))
      .toEqual({ previousBalance: 54600, currentBalance: 60200 });
  });
});

describe('which documents ask for it', () => {
  it('a non-GST bill does', () => {
    expect(wantsPreviousBalance(CASH)).toBe(true);
  });

  it('a GST invoice, quotation and proforma do not', () => {
    for (const type of ['invoice', 'quotation', 'proforma', 'challan']) {
      expect(wantsPreviousBalance({ ...CASH, type })).toBe(false);
    }
  });

  it('nor does a walk-in with no party on file', () => {
    expect(wantsPreviousBalance({ ...CASH, clientId: null })).toBe(false);
  });
});

describe('when the lookup fails', () => {
  it('returns the bill untouched so the print still happens', async () => {
    const { accountingApi } = await import('../src/services/api.js');
    accountingApi.party.mockRejectedValueOnce(new Error('offline'));
    // Somebody at the counter with a customer waiting needs the bill far
    // more than the running total on it.
    const out = await withPreviousBalance(CASH);
    expect(out.previousBalance).toBeUndefined();
    expect(out.total).toBe(11200);
  });
});

describe('on the printed page', () => {
  it('uses the statement closing balance for the previous and current figures', async () => {
    const { accountingApi } = await import('../src/services/api.js');
    accountingApi.party.mockResolvedValueOnce({ summary: { outstanding: 12941, statementClosing: 5041 } });
    const bill = await withPreviousBalance({ ...CASH, total: 1680, paidAmount: 0 });
    expect(bill.previousBalance).toBe(3361);
    expect(bill.currentBalance).toBe(5041);
  });

  it('prints both rows once they are attached', async () => {
    const withIt = await withPreviousBalance(CASH);
    renderScreen(InvoiceDocument, { props: { invoice: withIt, copies: 1 } });
    await waitFor(() => expect(screen.getByTestId('inv-prev-balance')).toBeTruthy());
    expect(screen.getByTestId('inv-prev-balance').textContent).toMatch(/54,600/);
    expect(screen.getByTestId('inv-current-balance').textContent).toMatch(/65,800/);
  });

  it('prints neither when they are absent, rather than a zero', async () => {
    // A zero would read as "nothing owed", which is a worse answer than
    // saying nothing at all.
    renderScreen(InvoiceDocument, { props: { invoice: CASH, copies: 1 } });
    await waitFor(() => expect(screen.getByText(/MW-NG-26-27-0040/)).toBeTruthy());
    expect(screen.queryByTestId('inv-prev-balance')).toBeNull();
    expect(screen.queryByTestId('inv-current-balance')).toBeNull();
  });
});
