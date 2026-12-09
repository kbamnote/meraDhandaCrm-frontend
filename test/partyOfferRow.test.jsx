/**
 * A proforma on a party's Transactions list.
 *
 * It was there all along, but drawn half-finished next to the bills around
 * it: blank status column, and none of the actions its neighbours carry.
 * Beside rows reading "Unpaid · ₹9,623 · ⇄ 🗑" that looks like a document
 * the software failed to render, not like the offer it is.
 *
 * So it reports the only status an offer HAS — what it is, and whether it
 * has become a bill — and carries the one action a bill does not: becoming
 * one. What it must never say is Paid or Unpaid, which would claim money is
 * owed on work that was never billed.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const drafts = [];

// Exactly the rows GET /api/accounting/party/:id returns.
const ROWS = [
  {
    id: 'i1', docType: 'invoice', collectionName: 'invoices', label: 'Sales Invoice',
    number: 'MW-26-27-167', date: '2026-11-14', amount: 9623, unpaid: 9623,
    status: 'Unpaid', offer: false, countsToBalance: true,
  },
  {
    id: 'p1', docType: 'proforma', collectionName: 'invoices', label: 'Proforma Invoice',
    number: 'MW-26-27-005', date: '2026-12-03', amount: 6069, unpaid: 0,
    status: 'Open', offer: true, convertedToInvoiceNo: null, countsToBalance: false,
  },
  {
    id: 'p2', docType: 'proforma', collectionName: 'invoices', label: 'Proforma Invoice',
    number: 'MW-26-27-004', date: '2026-12-01', amount: 1000, unpaid: 0,
    status: 'Invoiced', offer: true, convertedToInvoiceNo: 'MW-26-27-090', countsToBalance: false,
  },
  {
    id: 'q1', docType: 'quotation', collectionName: 'invoices', label: 'Quotation',
    number: 'QT-26-27-005', date: '2026-12-08', amount: 7800, unpaid: 0,
    status: 'Open', offer: true, convertedToInvoiceNo: null, countsToBalance: false,
  },
];

const PARTY = { id: 'c1', name: 'U AND I RESOURCES PVT. LTD', type: 'client' };

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      offerDraft: vi.fn(async (id, to) => { drafts.push({ id, to }); return { type: to, items: [] }; }),
    },
  };
});

vi.mock('../src/components/common/CreateInvoiceFlow.jsx', () => ({
  default: () => <div data-testid="invoice-form" />,
}));

const { TransactionsTab } = await import('../src/pages/accounting/PartiesPage.jsx');
const { useT } = await import('../src/i18n/LanguageContext.jsx');

// The tab takes the page's own `t`; a pass-through is enough here, since
// what is asserted is the document numbers and statuses, not the wording.
function Harness() {
  const t = useT({});
  return <TransactionsTab rows={ROWS} t={t} party={PARTY} onChanged={() => {}} />;
}

const rowFor = (no) => screen.getByText(no).closest('[style*="grid"]');

beforeEach(() => { drafts.length = 0; renderScreen(Harness); });

describe('a proforma in a party’s transactions', () => {
  it('is listed, at its own amount, beside the bills', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-005')).toBeTruthy());
    expect(screen.getByText('MW-26-27-167'), 'the tax invoice too').toBeTruthy();
    expect(within(rowFor('MW-26-27-005')).getByText(/6,069/)).toBeTruthy();
  });

  it('fills the status column instead of leaving it blank', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-005')).toBeTruthy());
    const row = rowFor('MW-26-27-005');
    expect(within(row).getByText('Open')).toBeTruthy();
  });

  it('never claims money is owed on it', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-005')).toBeTruthy());
    const row = rowFor('MW-26-27-005');
    expect(within(row).queryByText('Unpaid')).toBeNull();
    expect(within(row).queryByText('Paid')).toBeNull();
    // The tax invoice above it does, and still should.
    expect(within(rowFor('MW-26-27-167')).getByText('Unpaid')).toBeTruthy();
  });

  it('carries the action a bill does not have: becoming one', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-005')).toBeTruthy());
    fireEvent.click(within(rowFor('MW-26-27-005')).getByTestId('txn-convert'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'p1', to: 'invoice' }]));
  });

  it('keeps the move and delete actions its neighbours have', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-005')).toBeTruthy());
    const row = rowFor('MW-26-27-005');
    expect(within(row).getByTestId('txn-move')).toBeTruthy();
    expect(within(row).getByTestId('txn-delete')).toBeTruthy();
  });

  it('stops offering to convert one that is already a bill', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-004')).toBeTruthy());
    const row = rowFor('MW-26-27-004');
    expect(within(row).queryByTestId('txn-convert')).toBeNull();
    expect(within(row).getByText('Invoiced')).toBeTruthy();
  });

  it('offers no conversion on a tax invoice', async () => {
    await waitFor(() => expect(screen.getByText('MW-26-27-167')).toBeTruthy());
    expect(within(rowFor('MW-26-27-167')).queryByTestId('txn-convert')).toBeNull();
  });

  it('offers GST Bill, Non-GST, and Proforma conversions on a quotation row', async () => {
    await waitFor(() => expect(screen.getByText('QT-26-27-005')).toBeTruthy());
    const row = rowFor('QT-26-27-005');
    fireEvent.click(within(row).getByTestId('txn-convert'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'invoice' }]));

    fireEvent.click(within(row).getByTestId('txn-to-cash'));
    await waitFor(() => expect(drafts).toEqual([
      { id: 'q1', to: 'invoice' },
      { id: 'q1', to: 'cash' },
    ]));

    fireEvent.click(within(row).getByTestId('txn-to-proforma'));
    await waitFor(() => expect(drafts).toEqual([
      { id: 'q1', to: 'invoice' },
      { id: 'q1', to: 'cash' },
      { id: 'q1', to: 'proforma' },
    ]));
  });
});
