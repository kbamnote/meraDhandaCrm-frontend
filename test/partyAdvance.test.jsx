/**
 * Money a customer has paid us against no bill.
 *
 * "The wings party" had ₹19,000 on account. The parties list showed "₹0 ↑"
 * beside the name while the detail pane, one click to the right, showed
 * "SETTLED ₹19,000" — a figure that was neither settled nor zero. Two bugs
 * met there:
 *
 *   1. the ledger behind the list summed invoice.paidAmount, so money not
 *      applied to any bill was invisible — ~₹15 lakh across the book;
 *   2. the detail tile took |balance| of a NEGATIVE balance and labelled it
 *      with the word for a balance of nought.
 *
 * What has to hold: the amount is on the row, the arrow says which way it
 * goes, and nothing calls an advance "settled".
 */
import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { accountingApi } from '../src/services/api.js';

const CLIENTS = {
  c1: { name: 'The wings party', phone: '9000000001', category: 'Retail' },
  c2: { name: 'OM Enterprice', phone: '9000000002', category: 'Wholesale' },
};
const VENDORS = { v1: { name: 'PRINT WORLD', phone: '9800000001' } };

// c1 holds an advance: they have paid us more than we have billed.
const LEDGER = [
  { clientId: 'c1', outstanding: -19000, onAccount: 19000 },
  { clientId: 'c2', outstanding: 6069 },
];
const VENDOR_LEDGER = [{ vendorId: 'v1', vendorName: 'PRINT WORLD', outstanding: 25000, statementClosing: -23140 }];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => ({ 'mpw/clients': CLIENTS, 'mpw/vendors': VENDORS }[r.path] || {}) }); return () => {}; },
  authSocket: () => {},
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      ledger: async () => LEDGER,
      vendorLedger: async () => VENDOR_LEDGER,
      party: async () => ({ profile: {}, transactions: [], totals: {} }),
    },
  };
});

const mod = await import('../src/pages/accounting/PartiesPage.jsx');
const PartiesPage = mod.default;
const { balanceView } = mod;

const rowFor = (name) => screen.getByText(name).closest('tr, button');

describe('which way the money goes', () => {
  it('reads a customer’s debt as money coming in', () => {
    const v = balanceView('client', 6069);
    expect(v.arrow).toBe('↓');
    expect(v.amount).toBe(6069);
    expect(v.note).toBe('');
  });

  it('reads a customer’s advance as money going out, and says so', () => {
    const v = balanceView('client', -19000);
    expect(v.arrow).toBe('↑');
    // Shown as a plain amount: "−₹19,000" says less than "₹19,000 ↑ Advance".
    expect(v.amount).toBe(19000);
    expect(v.note).toBe('Advance');
  });

  it('flips both for a supplier', () => {
    expect(balanceView('vendor', 23140).arrow).toBe('↑');   // we owe them
    expect(balanceView('vendor', -500).arrow).toBe('↓');    // we overpaid
    expect(balanceView('vendor', -500).note).toBe('Overpaid');
  });

  it('gives a settled party no arrow at all', () => {
    const v = balanceView('client', 0);
    expect(v.arrow).toBe('');
    expect(v.incoming).toBeNull();
  });
});

describe('the parties list', () => {
  it('uses the supplier ledger closing balance in the rail, payable header and statement', async () => {
    const detail = vi.spyOn(accountingApi, 'party').mockResolvedValueOnce({
      party: { id: 'v1', name: 'PRINT WORLD' },
      summary: { outstanding: 25000, statementClosing: -23140, purchased: 23140, expensed: 0 },
      transactions: [
        { id: 'po', docType: 'purchase_order', collectionName: 'purchaseOrders', label: 'Purchase Order', number: 'PO-1', amount: 23140, date: '2026-12-03' },
      ],
    });
    renderScreen(PartiesPage, { route: '/accounting/parties?party=v1&tab=ledger' });
    await screen.findByText('Total Payable Amount');
    const row = screen.getByRole('button', { name: /PRINT WORLD Supplier/ });
    expect(within(row).getByTestId('rail-balance').textContent).toContain('₹23,140');
    const header = screen.getByText(/Aapko dene hain|You will pay/i).parentElement;
    expect(within(header).getByText('₹23,140')).toBeTruthy();
    expect(within(screen.getByText('Total Payable Amount').parentElement).getByText('₹23,140')).toBeTruthy();
    expect(within(screen.getByText('Closing Balance').closest('tr')).getByText(/23,140/)).toBeTruthy();
    detail.mockRestore();
  });

  it('puts the advance on the row instead of a bare zero', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('The wings party')).toBeTruthy());
    const cell = within(rowFor('The wings party')).getByTestId('party-balance');
    // The whole complaint: the 19,000 was nowhere on the left.
    expect(cell.textContent).toMatch(/19,000/);
    expect(cell.textContent).toMatch(/↑/);
    expect(cell.textContent).toMatch(/Advance/);
  });

  it('still points a real debt the other way', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    const cell = within(rowFor('OM Enterprice')).getByTestId('party-balance');
    expect(cell.textContent).toMatch(/↓/);
    expect(cell.textContent).toMatch(/6,069/);
  });

  it('totals the money being held, apart from what we owe suppliers', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByTestId('party-kpi-advances')).toBeTruthy());
    expect(within(screen.getByTestId('party-kpi-advances')).getByText(/19,000/)).toBeTruthy();
    // An advance is not a supplier debt and must not be added to one.
    expect(within(screen.getByTestId('party-kpi-pay')).getByText(/23,140/)).toBeTruthy();
    // Nor does it reduce what is actually chaseable.
    expect(within(screen.getByTestId('party-kpi-collect')).getByText(/6,069/)).toBeTruthy();
  });
});
