/**
 * Parties → a supplier → Ledger (Statement): which way a payment moves the
 * balance.
 *
 * Found by reconciling PRINT WORLD against the same ledger in MyBillBook.
 * MyBillBook said ₹10,33,753.10 payable. This app said ₹17,78,532.40
 * OVERPAID, and "You will pay" read ₹0.
 *
 * Two faults, one on each side:
 *
 *   1. The statement route labelled every supplier payment `payment_out`
 *      whatever its direction, and summed them all into `expensed`. All 23
 *      payments PRINT WORLD had sent US — ₹14,32,740 of refunds and advances —
 *      were reported as money we had sent them.
 *
 *   2. Here, `payment_in` sat among a supplier's DEBIT types, alongside our
 *      own payments out. So money from the supplier cancelled against their
 *      bills instead of adding to what we owe.
 *
 * A supplier's bills CREDIT them and our payments DEBIT them, so a payable
 * closes negative — the same sign MyBillBook prints. Money the supplier sends
 * back belongs with the bills: it is theirs, and still ours to account for.
 */
import { describe, it, expect, vi } from 'vitest';
import { render } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }), onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

const { LedgerTab } = await import('../src/pages/accounting/PartiesPage.jsx');

const t = (k) => k;
const SUPPLIER = { id: 'v1', name: 'PRINT WORLD', type: 'vendor' };

// The opening rows of the real account, in order.
const FEED = [
  { id: 'p1', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'MPWPI/26-27/238', date: '2024-07-26', mode: 'Bank Transfer', amount: 90000, unpaid: 0 },
  { id: 'o1', docType: 'purchase_order', collectionName: 'purchaseOrders', label: 'Purchase Order', number: 'MW/PU/24-25/1', origNo: 'PW/GST/24-25/508', date: '2024-08-02', amount: 69030, unpaid: 0 },
  { id: 'p2', docType: 'payment_out', collectionName: 'payments', label: 'Payment Out', number: 'MW/PO/24-25/1', date: '2024-08-30', mode: 'Cash', amount: 5050, unpaid: 0 },
];

const mount = (feed = FEED, openingBalance = 0) => render(
  <MemoryRouter>
    <LedgerTab party={SUPPLIER} t={t} feed={feed} openingBalance={openingBalance} />
  </MemoryRouter>,
);

// Read the grid positionally. Searching the page for a figure would not do
// here: ₹90,000 appears twice and belongs in opposite columns.
const statement = () => [...document.querySelectorAll('table tbody tr')]
  .filter((tr) => tr.children.length === 9)
  .map((tr) => [...tr.children].map((c) => c.textContent.trim()))
  .filter((c) => c[0] !== '-')                 // drop opening and closing
  .map(([date, voucher, no, origNo, mode, credit, debit, balance, due]) =>
    ({ date, voucher, no, origNo, mode, credit, debit, balance, due }));

describe('a supplier’s statement', () => {
  it('credits a bill and debits the payment that settles it', () => {
    mount();
    const rows = statement();
    const bill = rows.find((r) => r.no === 'MW/PU/24-25/1');
    const paid = rows.find((r) => r.no === 'MW/PO/24-25/1');

    expect(bill.credit).toMatch(/69,030/);
    expect(bill.debit).toBe('-');
    expect(paid.debit).toMatch(/5,050/);
    expect(paid.credit).toBe('-');
  });

  it('credits money the supplier sent US, rather than debiting it as a bill paid', () => {
    mount();
    const recv = statement().find((r) => r.no === 'MPWPI/26-27/238');

    // The row used to land in Debit, cancelling against the bills.
    expect(recv.voucher).toBe('Payment In');
    expect(recv.credit).toMatch(/90,000/);
    expect(recv.debit).toBe('-');
  });

  it('closes where MyBillBook closes', () => {
    mount();
    const rows = statement();
    expect(rows).toHaveLength(3);

    // −90,000 received, −69,030 billed, +5,050 paid. MyBillBook walks the
    // same three rows to −₹1,53,980.
    expect(rows[0].balance).toMatch(/90,000/);
    expect(rows[1].balance).toMatch(/1,59,030/);
    expect(rows[2].balance).toMatch(/1,53,980/);
    // Negative throughout: this is money owed, not held.
    rows.forEach((r) => expect(r.balance).toMatch(/-/));
  });

  it('reports that payable as payable, not as zero', () => {
    mount();
    // `payable` is Math.max(0, -closing). With payment_in on the debit side
    // the closing went positive and this read ₹0 on a real debt.
    const shown = [...document.querySelectorAll('div')].some(
      (d) => d.children.length === 0 && /1,53,980/.test(d.textContent || ''),
    );
    expect(shown).toBe(true);
  });

  it('still shows a genuine advance the other way', () => {
    // Paying more than was ever billed leaves the supplier holding our money:
    // a positive closing, the one case that is NOT a payable.
    mount([
      { id: 'o1', docType: 'purchase_order', collectionName: 'purchaseOrders', label: 'Purchase Order', number: 'PO-1', date: '2024-08-02', amount: 10000, unpaid: 0 },
      { id: 'p1', docType: 'payment_out', collectionName: 'payments', label: 'Payment Out', number: 'PO-PAY', date: '2024-08-03', mode: 'Cash', amount: 25000, unpaid: 0 },
    ]);
    const closing = statement()[1].balance;
    expect(closing).toMatch(/15,000/);
    expect(closing).not.toMatch(/-/);
  });
});
