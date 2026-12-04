/**
 * The accounting lists ask for the fields they draw, and nothing else.
 *
 * Measured on a real tenant: the invoices collection is 1,154 KB of JSON,
 * 411 documents, and 88% of that weight is line items — which no list on
 * any of these screens shows. It was downloaded again on every visit to
 * Sales Invoices, Proforma, the dashboard and the notes screens, and again
 * in full after every save or delete. Asking for the ~20 fields the cards
 * draw takes it to 206 KB and the query from 564 ms to 136 ms.
 *
 * The trap this creates is the thing worth pinning: a row from a slim list
 * has no `items`, so anything that OPENS a document has to load it by id.
 * If that is ever lost, Edit silently opens a bill with no lines on it and
 * saving wipes the invoice.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const subscriptions = [];
const fetched = [];

const SLIM = {
  i1: {
    id: 'i1', type: 'invoice', invoiceNo: 'MW-26-27-11', clientName: 'Sharma',
    date: '2026-12-01', total: 1180, subtotal: 1000, taxTotal: 180,
    paidAmount: 0, status: 'unpaid', createdAt: 2,
    // deliberately NO items — this is what the list now receives
  },
};

// The whole document, as the server returns it for one id.
const FULL = { ...SLIM.i1, items: [{ name: 'Flex banner', qty: 2, rate: 500, amount: 1000 }] };

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb, opts) => {
    subscriptions.push({ path: refObj.path, fields: (opts && opts.fields) || null });
    cb({ val: () => (refObj.path === 'mpw/invoices' ? SLIM : {}) });
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dbApi: { ...actual.dbApi, get: vi.fn(async (col, id) => { fetched.push([col, id]); return FULL; }) },
    accountingApi: { ...actual.accountingApi, creditNotes: async () => [], invoicePayments: async () => [] },
  };
});

// The form is stubbed: what matters is WHICH object it is handed.
let handed = null;
vi.mock('../src/components/common/CreateInvoiceFlow.jsx', () => ({
  default: ({ invoice }) => { handed = invoice; return <div data-testid="invoice-form" />; },
}));

const { default: SalesInvoicesPage, INVOICE_LIST_FIELDS } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');

beforeEach(() => { subscriptions.length = 0; fetched.length = 0; handed = null; });

describe('the sales invoices list', () => {
  it('subscribes with a field list instead of the whole document', async () => {
    renderScreen(SalesInvoicesPage);
    await waitFor(() => expect(subscriptions.length).toBeGreaterThan(0));
    const inv = subscriptions.find((s) => s.path === 'mpw/invoices');
    expect(inv.fields, 'the invoices subscription must name its fields').toBeTruthy();
    expect(inv.fields).toContain('invoiceNo');
    expect(inv.fields).toContain('total');
    // The point of the exercise.
    expect(inv.fields).not.toContain('items');
  });

  it('asks for every field the Excel export writes', () => {
    // Leave one out and that column exports blank, with nothing to show for it.
    ['clientGstNo', 'taxableValue', 'cgst', 'sgst', 'igst', 'discount', 'roundOff']
      .forEach((f) => expect(INVOICE_LIST_FIELDS, `${f} is exported`).toContain(f));
  });

  it('never asks for an internal field', () => {
    ['_id', '_tenant', 'passwordHash'].forEach((f) => expect(INVOICE_LIST_FIELDS).not.toContain(f));
  });

  it('loads the whole bill before opening it to edit', async () => {
    renderScreen(SalesInvoicesPage);
    await waitFor(() => expect(screen.getByText('MW-26-27-11')).toBeTruthy());
    fireEvent.click(within(screen.getByTestId('invoice-row')).getByTestId('invoice-edit'));
    await waitFor(() => expect(screen.getByTestId('invoice-form')).toBeTruthy());
    expect(fetched, 'the document itself is fetched by id').toEqual([['invoices', 'i1']]);
    // Handed the full document, not the list row — otherwise a save would
    // write the bill back with no lines on it.
    expect(handed.items).toHaveLength(1);
  });
});
