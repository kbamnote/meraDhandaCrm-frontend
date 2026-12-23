/**
 * Parties → a customer who has been refunded.
 *
 * AVINASH paid ₹37,760 against no bill, and the whole ₹37,760 was handed
 * back. The account nets to nothing. Both screens said otherwise, and they
 * did not even agree with each other: the list showed ₹37,760 advance, the
 * detail pane ₹75,520 received and ₹75,520 on account.
 *
 * The refund carries the same on-account figure as the receipt it reverses.
 * Summed rather than signed, the money counted twice.
 */
import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const CLIENTS = { c1: { name: 'AVINASH', phone: '9000000001' } };

// What /ledger returns once refunds are signed: a settled account.
const LEDGER = [{ clientId: 'c1', outstanding: 0, onAccount: 0 }];

// What /parties/:id/statement returns for the same customer. `paid` is the
// receipt alone; `refunded` is the money sent back.
const PARTY = {
  profile: { name: 'AVINASH' },
  party: { id: 'c1', type: 'client', name: 'AVINASH' },
  summary: {
    invoiced: 0, paid: 37760, refunded: 37760, credited: 0, debited: 0,
    purchased: 0, expensed: 0, received: 0, outstanding: 0, txnCount: 2,
  },
  transactions: [
    { id: 'p2', docType: 'payment_out', collectionName: 'payments', label: 'Payment Out', number: 'INV/PO/26-27/11', date: '2025-02-13', mode: 'Bank Transfer', amount: 37760, onAccount: 37760, unpaid: 0 },
    { id: 'p1', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'INV/PI/26-27/28', date: '2025-02-12', mode: 'Bank Transfer', amount: 37760, onAccount: 37760, unpaid: 0 },
  ],
  items: [],
};

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => ({ 'mpw/clients': CLIENTS }[r.path] || {}) }); return () => {}; },
  authSocket: () => {},
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      ledger: async () => LEDGER,
      vendorLedger: async () => [],
      party: async () => PARTY,
      partyItems: async () => ({ rows: [] }),
      openBills: async () => ({ rows: [], totalDue: 0, offers: 0 }),
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: PartiesPage } = await import('../src/pages/accounting/PartiesPage.jsx');

const open = async () => {
  renderScreen(PartiesPage, { route: '/accounting/parties' });
  await waitFor(() => expect(screen.getByText('AVINASH')).toBeTruthy());
  fireEvent.click(screen.getByText('AVINASH').closest('tr, button'));
  await waitFor(() => expect(screen.getByText('Received')).toBeTruthy());
};

describe('a customer who was refunded in full', () => {
  it('debits the refund and closes the financial ledger at zero', async () => {
    await open();
    fireEvent.click(screen.getByRole('button', { name: /Ledger \(Statement\)/ }));
    const refund = await screen.findByRole('link', { name: 'Open Payment Out INV/PO/26-27/11' });
    const cells = within(refund.closest('tr')).getAllByRole('cell');
    expect(cells[5].textContent).toBe('-');
    expect(cells[6].textContent).toContain('37,760');
    expect(cells[8].textContent).toContain('₹0');
    const closing = screen.getByText('Closing Balance').closest('tr');
    expect(within(closing).getAllByRole('cell')[8].textContent).toContain('₹0');
  });

  it('counts the receipt once, not once per direction', async () => {
    await open();
    // ₹37,760 came in. ₹75,520 never did.
    expect(document.body.textContent).toMatch(/37,760/);
    expect(document.body.textContent).not.toMatch(/75,520/);
  });

  it('holds no advance once the money has gone back', async () => {
    await open();
    // The On Account tile only shows while an advance is actually held.
    expect(screen.queryByText('On Account')).toBeNull();
  });

  it('calls the account settled', async () => {
    await open();
    expect(screen.getByText('Settled')).toBeTruthy();
  });

  it('still lists both sides of the movement', async () => {
    await open();
    expect(screen.getAllByText(/Payment In/).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Payment Out/).length).toBeGreaterThan(0);
  });
});
