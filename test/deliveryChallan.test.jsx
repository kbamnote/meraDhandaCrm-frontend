/**
 * The Delivery Challan screen, and the kind behind it.
 *
 * A challan is goods gone out, priced the way they will be billed, with
 * nothing owed yet. What has to hold:
 *   * the list opens on the OPEN ones — deliveries still waiting for a bill
 *   * the number, party and amount are there, and the number opens the document
 *   * a challan can be billed (GST or non-GST) and acknowledged as delivered
 *   * a billed challan offers neither again, and says what it became
 *   * it is reachable from the sidebar
 *   * the form carries the link back to whatever a bill was raised from —
 *     which is the bug that left every converted proforma open for ever
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const ROWS = [
  { id: 'c1', invoiceNo: 'MW-DC-26-27-0061', date: '2026-12-10', clientName: 'The Wings party Shop', total: 7400, status: 'open', vehicleNo: 'MH31 AB 1234', convertedToInvoiceNo: null },
  { id: 'c2', invoiceNo: 'MW-DC-26-27-0060', date: '2026-12-07', clientName: 'Agrawal disposable', total: 3570, status: 'delivered', vehicleNo: null, convertedToInvoiceNo: null },
  { id: 'c3', invoiceNo: 'MW-DC-26-27-0059', date: '2026-12-05', clientName: 'Gk Decoration', total: 6000, status: 'converted', vehicleNo: null, convertedToInvoiceNo: 'MW-26-27-0120' },
];

const calls = { list: [], status: [], draft: [] };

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
      deliveryChallans: async (params) => {
        calls.list.push(params);
        const wanted = (params && params.status) || 'open';
        const rows = wanted === 'all' ? ROWS : ROWS.filter((r) => r.status === wanted);
        return {
          from: '2025-12-10', to: '2026-12-10', today: '2026-12-10',
          statuses: ['open', 'delivered', 'converted'],
          rows,
          counts: { all: 3, open: 1, delivered: 1, converted: 1 },
          openValue: 10970,
        };
      },
      setChallanStatus: async (id, body) => { calls.status.push([id, body]); return { id, ...body }; },
      offerDraft: async (id, to) => { calls.draft.push([id, to]); return { type: to, challanId: id, challanNo: 'MW-DC-26-27-0061', items: [] }; },
    },
  };
});

const { default: DeliveryChallansPage } = await import('../src/pages/accounting/DeliveryChallansPage.jsx');

beforeEach(() => { calls.list = []; calls.status = []; calls.draft = []; });

describe('the delivery challan list', () => {
  it('opens on the open ones — goods sent that still owe a bill', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByText('MW-DC-26-27-0061')).toBeTruthy());
    expect(calls.list[0]).toEqual({ status: 'open' });
    // Only the open row, not the delivered or billed ones.
    expect(screen.getAllByTestId('dc-row')).toHaveLength(1);
  });

  it('shows the number, party and amount of each delivery', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByText('MW-DC-26-27-0061')).toBeTruthy());
    expect(screen.getByText('The Wings party Shop')).toBeTruthy();
    expect(screen.getByText('₹7,400')).toBeTruthy();
  });

  it('totals what has gone out and not been billed', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByTestId('dc-open-value')).toBeTruthy());
    expect(screen.getByTestId('dc-open-value').textContent).toContain('₹10,970');
  });

  it('can be switched to every challan, billed ones included', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByTestId('dc-status-filter')).toBeTruthy());
    fireEvent.change(screen.getByTestId('dc-status-filter'), { target: { value: 'all' } });
    await waitFor(() => expect(screen.getAllByTestId('dc-row')).toHaveLength(3));
    expect(screen.getByText('MW-DC-26-27-0059')).toBeTruthy();
  });

  it('bills an open challan as a GST invoice, through the ordinary form', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByTestId('dc-to-invoice-row')).toBeTruthy());
    fireEvent.click(screen.getByTestId('dc-to-invoice-row'));
    await waitFor(() => expect(calls.draft).toEqual([['c1', 'invoice']]));
  });

  it('bills one as a non-GST bill when the customer is not registered', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByTestId('dc-to-cash-row')).toBeTruthy());
    fireEvent.click(screen.getByTestId('dc-to-cash-row'));
    await waitFor(() => expect(calls.draft).toEqual([['c1', 'cash']]));
  });

  it('records the customer acknowledging the goods', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByTestId('dc-menu')).toBeTruthy());
    fireEvent.click(screen.getByTestId('dc-menu'));
    fireEvent.click(screen.getByTestId('dc-mark-delivered'));
    await waitFor(() => expect(calls.status).toEqual([['c1', { status: 'delivered' }]]));
  });

  it('offers no second bill for a challan already billed, and says what it became', async () => {
    renderScreen(DeliveryChallansPage);
    await waitFor(() => expect(screen.getByTestId('dc-status-filter')).toBeTruthy());
    fireEvent.change(screen.getByTestId('dc-status-filter'), { target: { value: 'converted' } });
    await waitFor(() => expect(screen.getByText('MW-DC-26-27-0059')).toBeTruthy());
    expect(screen.queryByTestId('dc-to-invoice-row')).toBeNull();
    expect(screen.queryByTestId('dc-to-cash-row')).toBeNull();
    expect(screen.getByText('MW-26-27-0120')).toBeTruthy();
  });

  it('is reachable from the sidebar, gated with the other sales documents', async () => {
    const { PERM_OF } = await import('../src/config/access.js');
    expect(PERM_OF['/accounting/challans']).toBe('invoices');
  });
});

describe('the challan as a document kind', () => {
  it('prints as a delivery challan and never as a tax invoice', async () => {
    const { deriveInvoiceView } = await import('../src/components/common/invoiceView.js');
    const v = deriveInvoiceView({ type: 'challan', docTitle: 'DELIVERY CHALLAN', items: [], total: 0 });
    expect(v.title).toBe('DELIVERY CHALLAN');
  });

  it('stays out of Total Sales — it is a delivery, not a bill', async () => {
    // Two copies of one list: the backend's NON_LEDGER_KINDS and this one. If
    // they drift, a challan counts as revenue and the customer is billed twice
    // over in the totals — once for the goods, again for the invoice that
    // follows. challan-verify.js guards the backend half.
    const { OFFER_KINDS, isOffer } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');
    expect(OFFER_KINDS).toContain('challan');
    expect(isOffer('challan')).toBe(true);
    expect(isOffer('invoice')).toBe(false);
    expect(isOffer('cash')).toBe(false);
  });

  it('carries the consignee copy set, not the tax invoice one', async () => {
    const { copyLabels } = await import('../src/components/common/invoiceView.js');
    const labels = copyLabels({ type: 'challan' }, 3);
    expect(labels[0]).toBe('ORIGINAL FOR CONSIGNEE');
    expect(labels[2]).toBe('TRIPLICATE FOR CONSIGNOR');
    // The tax invoice keeps its own wording.
    expect(copyLabels({ type: 'invoice' }, 3)[0]).toBe('ORIGINAL FOR RECIPIENT');
  });
});
