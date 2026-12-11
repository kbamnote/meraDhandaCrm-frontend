/**
 * What a document is called, and where it is allowed to appear.
 *
 * Two complaints, one root. Sales Invoices listed everything in the invoice
 * collection, so a QUOTATION — a price nobody has accepted — sat in the book
 * of bills looking like work already invoiced. And the Transaction Number
 * column on a party showed the INVOICE number against a receipt, so the same
 * number appeared on two rows and the receipt, which is the document the
 * customer quotes back at you, had no identity of its own.
 *
 * What has to hold:
 *   * Sales Invoices lists bills, and a quotation only after it is converted
 *     — at which point what shows is the invoice it became
 *   * a delivery challan is held out for the same reason
 *   * a purchase shows OUR number, with the supplier's kept alongside, since
 *     two suppliers can both send "001"
 */
import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const today = new Date().toISOString().slice(0, 10);

const INVOICES = {
  i1: { type: 'invoice',   invoiceNo: 'MW-26-27-172',     clientName: 'CONFIDENCE PETROLEUM', date: today, total: 3953, taxTotal: 603, paidAmount: 0, status: 'unpaid', createdAt: 5 },
  c1: { type: 'cash',      invoiceNo: 'MW-NG-26-27-0012', clientName: 'JENIPHER FERRAO',      date: today, total: 11800, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 4 },
  p1: { type: 'proforma',  invoiceNo: 'MW-PI-26-27-007',  clientName: 'vipin Kotari',         date: today, total: 900, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 3 },
  // Neither of these is a sale. Both have a screen of their own.
  q1: { type: 'quotation', invoiceNo: 'QT-26-27-002',     clientName: 'Sharma Traders',       date: today, total: 12272, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 2 },
  d1: { type: 'challan',   invoiceNo: 'MW-DC-26-27-0061', clientName: 'The Wings party Shop', date: today, total: 7400, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 1 },
};

const PURCHASES = {
  // Our own number, and a supplier whose bill is just "5".
  pu1: { docType: 'purchase_invoice', purchaseNo: 'MW/PU/26-27/158', poNo: '5', supplierInvoiceNo: '5', vendorName: 'PRINT WORLD', date: today, total: 23140, paidAmount: 0, status: 'received' },
};

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    const byPath = { 'mpw/invoices': INVOICES, 'mpw/purchaseOrders': PURCHASES };
    cb({ val: () => byPath[refObj.path] || {} });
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
      creditNotes: async () => [],
      invoicePayments: async () => [],
      vendors: async () => [],
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: SalesInvoicesPage, HIDDEN_KINDS } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');

describe('sales invoices lists bills, not offers', () => {
  it('shows the GST bill, the non-GST bill and the proforma', async () => {
    renderScreen(SalesInvoicesPage);
    await waitFor(() => expect(screen.getByText('MW-26-27-172')).toBeTruthy());
    expect(screen.getByText('MW-NG-26-27-0012')).toBeTruthy();
    // The proforma keeps its chip on this screen, as it always has.
    expect(screen.getByText('MW-PI-26-27-007')).toBeTruthy();
  });

  it('does NOT show a quotation — nobody has accepted that price', async () => {
    renderScreen(SalesInvoicesPage);
    await waitFor(() => expect(screen.getByText('MW-26-27-172')).toBeTruthy());
    expect(screen.queryByText('QT-26-27-002')).toBeNull();
  });

  it('does NOT show a delivery challan — the goods are not billed yet', async () => {
    renderScreen(SalesInvoicesPage);
    await waitFor(() => expect(screen.getByText('MW-26-27-172')).toBeTruthy());
    expect(screen.queryByText('MW-DC-26-27-0061')).toBeNull();
  });

  it('counts only what it lists', async () => {
    renderScreen(SalesInvoicesPage);
    // 3 of the 5 documents belong here, so the row count must say 3.
    await waitFor(() => expect(screen.getByText(/3 invoices/)).toBeTruthy());
  });

  it('names the kinds it holds back, so the reason is written down', () => {
    expect(HIDDEN_KINDS).toContain('quotation');
    expect(HIDDEN_KINDS).toContain('challan');
    // A bill is never hidden from the book of bills.
    expect(HIDDEN_KINDS).not.toContain('invoice');
    expect(HIDDEN_KINDS).not.toContain('cash');
    expect(HIDDEN_KINDS).not.toContain('proforma');
  });
});

describe('a purchase carries our number, not only the supplier\'s', () => {
  it('leads with our number and keeps the supplier bill underneath', async () => {
    const { default: PurchasesPage } = await import('../src/pages/accounting/PurchasesPage.jsx');
    renderScreen(PurchasesPage);
    await waitFor(() => expect(screen.getByTestId('purchase-no')).toBeTruthy());
    expect(screen.getByTestId('purchase-no').textContent).toBe('MW/PU/26-27/158');
    // "5" is what the supplier called it — useless as an identifier of ours,
    // since the next supplier can send a "5" too.
    expect(screen.getByTestId('purchase-supplier-no').textContent).toContain('5');
  });
});
