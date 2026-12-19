/**
 * Party Wise Outstanding — the report, and the bill-kind filter on it.
 *
 * Bill type filters which customers appear. Their balances always come from
 * the full ledger, including adjustments that apply to the whole party.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { accountingApi } from '../src/services/api.js';

const CLIENTS = {
  om: { name: 'OM Enterprice', phone: '9000000001', accountGroup: 'sundry_debtors' },
  caliber: { name: 'CALIBER MINING', phone: '9000000002', accountGroup: 'sundry_debtors' },
  settled: { name: 'PAID UP TRADERS', phone: '9000000003', accountGroup: 'sundry_debtors' },
};

const VENDORS = {
  keyal: { name: 'KEYAL TRADERS', phone: '9373047044', accountGroup: 'sundry_creditors' },
};

/*
 * OM owes 6,069 — all of it on a non-GST bill.
 * CALIBER owes 20,700: 17,700 on a tax invoice, 5,000 on a non-GST bill, less
 * a 2,000 credit note that belongs to neither.
 * PAID UP has bills of both kinds, all settled.
 */
const LEDGER = [
  {
    clientId: 'om', clientName: 'OM Enterprice', outstanding: 6069,
    byKind: { cash: { invoiced: 6069, paid: 0, outstanding: 6069 } },
  },
  {
    clientId: 'caliber', clientName: 'CALIBER MINING', outstanding: 20700,
    byKind: {
      invoice: { invoiced: 17700, paid: 0, outstanding: 17700 },
      cash: { invoiced: 5000, paid: 0, outstanding: 5000 },
    },
  },
  {
    clientId: 'settled', clientName: 'PAID UP TRADERS', outstanding: 0,
    byKind: {
      invoice: { invoiced: 1000, paid: 1000, outstanding: 0 },
      cash: { invoiced: 500, paid: 500, outstanding: 0 },
    },
  },
];

const VENDOR_LEDGER = [{ vendorId: 'keyal', vendorName: 'KEYAL TRADERS', outstanding: 354759, statementClosing: -350000 }];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    cb({ val: () => (refObj.path === 'mpw/clients' ? CLIENTS : refObj.path === 'mpw/vendors' ? VENDORS : {}) });
    return () => {};
  },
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
      partyGroups: async () => ([
        { key: 'sundry_debtors', label: 'Sundry Debtors' },
        { key: 'sundry_creditors', label: 'Sundry Creditors' },
      ]),
    },
  };
});

const { default: PartyOutstandingPage } = await import('../src/pages/reports/PartyOutstandingPage.jsx');

const open = async () => {
  renderScreen(PartyOutstandingPage, { route: '/reports/party-outstanding' });
  await waitFor(() => expect(screen.getAllByTestId('po-row').length).toBeGreaterThan(0));
};

const names = () => screen.getAllByTestId('po-row').map((r) => r.querySelector('td').textContent);
const rowFor = (name) => screen.getAllByTestId('po-row').find((r) => r.textContent.includes(name));

describe('the report as a whole', () => {
  it('puts customers and suppliers on one page', async () => {
    await open();
    expect(names()).toContain('OM Enterprice');
    expect(names()).toContain('KEYAL TRADERS');
    // Settled parties are hidden until you ask for them.
    expect(names()).not.toContain('PAID UP TRADERS');
  });

  it('shows a supplier as money to pay, not money to collect', async () => {
    await open();
    fireEvent.click(screen.getByTestId('po-tab-pay'));
    await waitFor(() => expect(names()).toContain('KEYAL TRADERS'));
    expect(within(rowFor('KEYAL TRADERS')).getByText('₹3,50,000')).toBeTruthy();
    expect(names()).not.toContain('OM Enterprice');
  });
});

describe('narrowing to one kind of bill', () => {
  it('uses the statement closing balance in both GST and non-GST filters', async () => {
    const load = vi.spyOn(accountingApi, 'ledger').mockResolvedValueOnce([
      { clientId: 'om', statementClosing: 5041, outstanding: 12941, billKinds: ['cash'] },
      { clientId: 'caliber', statementClosing: 50000, outstanding: 60000, billKinds: ['invoice', 'cash'] },
      { clientId: 'settled', statementClosing: 850, billKinds: ['invoice'] },
    ]);
    await open();
    expect(load).toHaveBeenCalledWith({ view: 'statement' });
    expect(within(rowFor('OM Enterprice')).getByText('₹5,041')).toBeTruthy();
    fireEvent.click(screen.getByTestId('po-kind-invoice'));
    expect(names()).not.toContain('OM Enterprice');
    expect(within(rowFor('CALIBER MINING')).getByText('₹50,000')).toBeTruthy();
    expect(within(rowFor('PAID UP TRADERS')).getByText('₹850')).toBeTruthy();
    fireEvent.click(screen.getByTestId('po-kind-cash'));
    expect(within(rowFor('OM Enterprice')).getByText('₹5,041')).toBeTruthy();
    expect(within(rowFor('CALIBER MINING')).getByText('₹50,000')).toBeTruthy();
    expect(names()).not.toContain('PAID UP TRADERS');
    load.mockRestore();
  });

  it('shows full ledger balances and totals when filtering by non-GST bills', async () => {
    await open();
    fireEvent.click(screen.getByTestId('po-kind-cash'));
    await waitFor(() => expect(names()).toContain('OM Enterprice'));
    expect(within(rowFor('CALIBER MINING')).getByText('₹20,700')).toBeTruthy();
    expect(within(rowFor('OM Enterprice')).getByText('₹6,069')).toBeTruthy();
    expect(within(screen.getByRole('table').tFoot).getByText('₹26,769')).toBeTruthy();
  });

  it('shows the same full ledger balance when filtering by GST bills', async () => {
    await open();
    fireEvent.click(screen.getByTestId('po-kind-invoice'));
    await waitFor(() => expect(names()).toContain('CALIBER MINING'));
    expect(within(rowFor('CALIBER MINING')).getByText('₹20,700')).toBeTruthy();
    // OM has no GST bill at all, so there is nothing of theirs to show.
    expect(names()).not.toContain('OM Enterprice');
  });

  it('drops the supplier side, because a purchase has no sales-bill kind', async () => {
    await open();
    expect(names()).toContain('KEYAL TRADERS');
    fireEvent.click(screen.getByTestId('po-kind-cash'));
    await waitFor(() => expect(names()).not.toContain('KEYAL TRADERS'));
  });

  it('explains that the filter leaves the ledger balance intact', async () => {
    await open();
    expect(screen.queryByTestId('po-kind-note')).toBeNull();
    fireEvent.click(screen.getByTestId('po-kind-invoice'));
    await waitFor(() => expect(screen.getByTestId('po-kind-note').textContent).toMatch(/all ledger activity/i));
  });

  it('goes back to every party when All Bills is chosen again', async () => {
    await open();
    fireEvent.click(screen.getByTestId('po-kind-invoice'));
    await waitFor(() => expect(names()).not.toContain('KEYAL TRADERS'));
    fireEvent.click(screen.getByTestId('po-kind-all'));
    await waitFor(() => expect(names()).toContain('KEYAL TRADERS'));
    expect(within(rowFor('CALIBER MINING')).getByText('₹20,700')).toBeTruthy();
  });

  it('hides parties whose full ledger balance is settled', async () => {
    await open();
    fireEvent.click(screen.getByTestId('po-kind-invoice'));
    await waitFor(() => expect(names()).toContain('CALIBER MINING'));
    expect(names()).not.toContain('PAID UP TRADERS');
  });
});
