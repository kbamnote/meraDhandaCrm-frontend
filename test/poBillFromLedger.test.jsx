/**
 * Billing a purchase order from the supplier's own ledger.
 *
 * The convert buttons in this list only ever appeared on a CUSTOMER's
 * offer — `canConvert` wants `party.type === 'client'` and `r.offer`. A
 * purchase order is neither, so a PO row sitting in a supplier's ledger
 * had no way to become a bill, even though the Purchase Orders page has
 * had exactly that option since the PO convert work.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const drafts = [];
const poDrafts = [];
const navigated = [];

const PO = (over) => ({
  id: 'po1', docType: 'purchase_order', collectionName: 'purchaseOrders',
  label: 'Purchase', number: 'INVPO/26-27/1', supplierInvoiceNo: null,
  date: '2026-12-11', amount: 14280, unpaid: 0, status: 'Open',
  countsToBalance: false, ...over,
});

const SUPPLIER = { id: 'v1', name: 'Krishna Digital Solutions', type: 'supplier' };
const CLIENT = { id: 'c1', name: 'U AND I RESOURCES PVT. LTD', type: 'client' };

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
      poBillDraft: vi.fn(async (id, to) => {
        poDrafts.push({ id, to });
        return { to, draft: { type: to, vendorName: 'Krishna Digital Solutions', items: [] } };
      }),
    },
  };
});

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => (to) => navigated.push(to) };
});

vi.mock('../src/components/common/CreateInvoiceFlow.jsx', () => ({
  default: () => <div data-testid="invoice-form" />,
}));
vi.mock('../src/components/common/CreatePurchaseFlow.jsx', () => ({
  default: () => <div data-testid="purchase-form" />,
}));

const { TransactionsTab } = await import('../src/pages/accounting/PartiesPage.jsx');
const { useT } = await import('../src/i18n/LanguageContext.jsx');

function Harness({ rows, party }) {
  const t = useT({});
  return <TransactionsTab rows={rows} t={t} party={party} onChanged={() => {}} />;
}

const show = (rows, party = SUPPLIER) => {
  renderScreen(Harness, { props: { rows, party } });
};
const row = (no) => screen.getByText(no).closest('[style*="grid"]');

beforeEach(() => { drafts.length = 0; poDrafts.length = 0; navigated.length = 0; });

describe('an open purchase order in a supplier\u2019s ledger', () => {
  it('offers both GST and non-GST, where before it offered nothing', async () => {
    show([PO()]);
    await waitFor(() => expect(screen.getByText('INVPO/26-27/1')).toBeTruthy());
    const r = row('INVPO/26-27/1');
    expect(within(r).getByTestId('txn-po-to-gst')).toBeTruthy();
    expect(within(r).getByTestId('txn-po-to-nongst')).toBeTruthy();
  });

  it('asks the server for a GST draft, by the order\u2019s id', async () => {
    show([PO()]);
    await waitFor(() => expect(screen.getByTestId('txn-po-to-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('txn-po-to-gst'));
    await waitFor(() => expect(poDrafts.length).toBe(1));
    expect(poDrafts[0]).toEqual({ id: 'po1', to: 'gst' });
  });

  it('asks for a non-GST draft from the other button', async () => {
    show([PO()]);
    await waitFor(() => expect(screen.getByTestId('txn-po-to-nongst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('txn-po-to-nongst'));
    await waitFor(() => expect(poDrafts.length).toBe(1));
    expect(poDrafts[0].to).toBe('nonGst');
  });

  it('opens the PURCHASE flow, not the sales one', async () => {
    // A purchase order becomes a purchase bill. Opening the invoice
    // flow would raise a sale against the supplier.
    show([PO()]);
    await waitFor(() => expect(screen.getByTestId('txn-po-to-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('txn-po-to-gst'));
    await waitFor(() => expect(screen.getByTestId('purchase-form')).toBeTruthy());
    expect(screen.queryByTestId('invoice-form')).toBeNull();
  });

  it('does not go through the offer endpoint', async () => {
    // offerDraft is the sales path and knows nothing about a PO.
    show([PO()]);
    await waitFor(() => expect(screen.getByTestId('txn-po-to-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('txn-po-to-gst'));
    await waitFor(() => expect(poDrafts.length).toBe(1));
    expect(drafts).toEqual([]);
  });

  it('does not open the order when the button is clicked', async () => {
    // The whole row is a button that navigates to the document, so
    // without stopPropagation the click bills the order AND walks off
    // the page before the draft comes back.
    show([PO()]);
    await waitFor(() => expect(screen.getByTestId('txn-po-to-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('txn-po-to-gst'));
    await waitFor(() => expect(poDrafts.length).toBe(1));
    expect(navigated).toEqual([]);
  });

  it('still opens the order when the row itself is clicked', async () => {
    // The guard above must not have cost the row its own job.
    show([PO()]);
    await waitFor(() => expect(screen.getByText('INVPO/26-27/1')).toBeTruthy());
    fireEvent.click(row('INVPO/26-27/1'));
    expect(navigated).toEqual(['/purchase-view?id=po1']);
  });
});

describe('an order that is not open', () => {
  /*
   * Billing is an ALTERNATIVE to receiving, never a step after it.
   * Receiving posts the ledger and moves stock, and the bill does both
   * again — so a received order must not offer it. The server refuses
   * it anyway; this is about not showing a button that can only fail.
   */
  it('is not offered once it has been received', async () => {
    show([PO({ status: 'Received' })]);
    await waitFor(() => expect(screen.getByText('INVPO/26-27/1')).toBeTruthy());
    expect(screen.queryByTestId('txn-po-to-gst')).toBeNull();
    expect(screen.queryByTestId('txn-po-to-nongst')).toBeNull();
  });

  it('is not offered once it has been cancelled', async () => {
    show([PO({ status: 'Cancelled' })]);
    await waitFor(() => expect(screen.getByText('INVPO/26-27/1')).toBeTruthy());
    expect(screen.queryByTestId('txn-po-to-gst')).toBeNull();
  });

  it('is not offered when the status is missing altogether', async () => {
    // Older orders were written before the statuses settled.
    show([PO({ status: null })]);
    await waitFor(() => expect(screen.getByText('INVPO/26-27/1')).toBeTruthy());
    expect(screen.queryByTestId('txn-po-to-gst')).toBeNull();
  });
});

describe('what it must not change', () => {
  it('leaves a sales invoice alone', async () => {
    const inv = {
      id: 'i1', docType: 'invoice', collectionName: 'invoices', label: 'Sales Invoice',
      number: 'MW-26-27-167', date: '2026-11-14', amount: 9623, unpaid: 9623,
      status: 'Unpaid', offer: false, countsToBalance: true,
    };
    show([inv], CLIENT);
    await waitFor(() => expect(screen.getByText('MW-26-27-167')).toBeTruthy());
    expect(screen.queryByTestId('txn-po-to-gst')).toBeNull();
  });

  it('still converts a customer\u2019s quotation through the sales path', async () => {
    const q = {
      id: 'q1', docType: 'quotation', collectionName: 'invoices', label: 'Quotation',
      number: 'QT-26-27-005', date: '2026-12-08', amount: 7800, unpaid: 0,
      status: 'Open', offer: true, convertedToInvoiceNo: null, countsToBalance: false,
    };
    show([q], CLIENT);
    await waitFor(() => expect(screen.getByTestId('txn-convert')).toBeTruthy());
    fireEvent.click(screen.getByTestId('txn-convert'));
    await waitFor(() => expect(drafts.length).toBe(1));
    expect(poDrafts).toEqual([]);
    expect(screen.getByTestId('invoice-form')).toBeTruthy();
  });
});
