/**
 * An offer is not a bill — and it needs a way to become one.
 *
 * A customer had a ₹6,069 proforma and nothing else. The party screen read
 * Total Sales ₹0, Received ₹0, which is right: a proforma is an offer, it
 * posts to no ledger and is excluded from the bills a receipt may settle.
 * But the document showed "Unpaid", a label it could never shed, and a
 * Payment In recorded for that customer had nothing to land on. From the
 * outside that is indistinguishable from the software being broken.
 *
 * Two things fix it, and both are pinned here:
 *   * an offer shows no payment status and offers no Record payment
 *   * an offer can be converted into the document that IS billable
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const iso = (d) => d.toISOString().slice(0, 10);
const today = iso(new Date());
const drafts = [];

const INVOICES = {
  p1: { type: 'proforma', invoiceNo: 'PI-0001', clientName: 'OM Enterprice', date: today, total: 6069, subtotal: 5143, taxTotal: 926, paidAmount: 0, status: 'unpaid', createdAt: 3 },
  p2: { type: 'proforma', invoiceNo: 'PI-0002', clientName: 'Done Co', date: today, total: 1000, subtotal: 847, taxTotal: 153, paidAmount: 0, status: 'unpaid', createdAt: 2, convertedToInvoiceNo: 'MW-26-27-77', convertedToInvoiceId: 'i9' },
  i1: { type: 'invoice', invoiceNo: 'MW-26-27-50', clientName: 'Sharma', date: today, total: 25000, subtotal: 21186, taxTotal: 3814, paidAmount: 0, status: 'unpaid', createdAt: 4 },
};

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    cb({ val: () => (refObj.path === 'mpw/invoices' ? INVOICES : {}) });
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
      quotations: async () => ({
        rows: [{ id: 'q1', invoiceNo: 'QT-0001', clientName: 'Sharma', total: 5000, status: 'accepted', daysLeft: 3 }],
      }),
      offerDraft: vi.fn(async (id, to) => { drafts.push({ id, to }); return { type: to, clientName: 'OM Enterprice', items: [] }; }),
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: ProformaPage } = await import('../src/pages/accounting/ProformaPage.jsx');
const { isOffer, OFFER_KINDS } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');

beforeEach(() => { drafts.length = 0; });

describe('a proforma in the list', () => {
  beforeEach(() => { renderScreen(ProformaPage); });

  it('does not claim to be unpaid', async () => {
    await waitFor(() => expect(screen.getByText('PI-0001')).toBeTruthy());
    // The word belongs to a bill. Nothing can ever pay a proforma, so the
    // badge was reporting a category error, not a state.
    expect(screen.queryByText('Unpaid')).toBeNull();
    expect(screen.getAllByText('Proforma').length).toBeGreaterThan(0);
  });

  it('offers no way to record a payment against it', async () => {
    await waitFor(() => expect(screen.getByText('PI-0001')).toBeTruthy());
    expect(screen.queryByText('Record payment')).toBeNull();
    expect(screen.queryByText('Credit note')).toBeNull();
    expect(screen.queryByText('Debit note')).toBeNull();
  });

  it('can be turned into the tax invoice it was promising', async () => {
    await waitFor(() => expect(screen.getByText('PI-0001')).toBeTruthy());
    const row = screen.getByText('PI-0001').closest('div[data-testid="invoice-row"]').parentElement;
    fireEvent.click(within(row).getByTestId('pi-convert'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'p1', to: 'invoice' }]));
  });

  it('says which bill it became, instead of offering to convert twice', async () => {
    await waitFor(() => expect(screen.getByText('PI-0002')).toBeTruthy());
    const row = screen.getByText('PI-0002').closest('div[data-testid="invoice-row"]').parentElement;
    expect(within(row).queryByTestId('pi-convert')).toBeNull();
    expect(within(row).getByTestId('pi-became').textContent).toContain('MW-26-27-77');
  });
});

describe('what counts as an offer', () => {
  it('is a list, not a check for one word', () => {
    // Every place that said `type !== 'proforma'` treated a QUOTATION as a
    // billable document, which it is not.
    expect(OFFER_KINDS).toContain('proforma');
    expect(OFFER_KINDS).toContain('quotation');
    expect(isOffer('invoice')).toBe(false);
    expect(isOffer('cash')).toBe(false);
  });
});

describe('a quotation', () => {
  it('can become either a proforma or a tax invoice', async () => {
    const { default: QuotationsPage } = await import('../src/pages/accounting/QuotationsPage.jsx');
    renderScreen(QuotationsPage);
    await waitFor(() => expect(screen.getByText('QT-0001')).toBeTruthy());
    fireEvent.click(screen.getByTestId('quote-menu'));
    // A customer who said yes to the price usually wants something to pay
    // against before the work ships; the tax invoice follows at delivery.
    fireEvent.click(screen.getByTestId('quote-to-proforma'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'proforma' }]));

    fireEvent.click(screen.getByTestId('quote-menu'));
    fireEvent.click(screen.getByTestId('quote-convert'));
    await waitFor(() => expect(drafts).toHaveLength(2));
    expect(drafts[1]).toEqual({ id: 'q1', to: 'invoice' });
  });
});

describe('a proforma that became a bill', () => {
  it('is counted as invoiced, not as cancelled', async () => {
    renderScreen(ProformaPage);
    await waitFor(() => expect(screen.getByText('PI-0002')).toBeTruthy());
    const card = (label) => {
      const c = screen.getAllByText(label).map((n) => n.closest('.card'))
        .find((x) => x && within(x).queryByTestId('kpi-value'));
      return within(c).getByTestId('kpi-value').textContent;
    };
    // PI-0001 open, PI-0002 invoiced, nothing cancelled. Putting a
    // successful conversion in the Cancelled bucket would read as the
    // document having been scrapped.
    expect(card('Proformas')).toBe('1');
    expect(card('Invoiced')).toBe('1');
    expect(card('Cancelled')).toBe('0');
    // And its value is not quoted again here — Sales has it now.
    expect(card('Quoted value')).toContain('6,069');
  });
});

describe('converting a quotation is on the row, not hidden in a menu', () => {
  // Reported as "there is no option to convert it into proforma or GST
  // bill". Both options existed — inside a ⋮ menu, which is where you put
  // the things people rarely do. Turning an accepted quote into something
  // the customer can act on is the whole point of the screen.
  const open = async () => {
    const { default: QuotationsPage } = await import('../src/pages/accounting/QuotationsPage.jsx');
    renderScreen(QuotationsPage);
    await waitFor(() => expect(screen.getByText('QT-0001')).toBeTruthy());
  };

  it('shows both without opening anything first', async () => {
    await open();
    expect(screen.getByTestId('quote-to-proforma-row')).toBeTruthy();
    expect(screen.getByTestId('quote-to-invoice-row')).toBeTruthy();
  });

  it('raises a proforma from the row', async () => {
    await open();
    fireEvent.click(screen.getByTestId('quote-to-proforma-row'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'proforma' }]));
  });

  it('raises the GST bill from the row', async () => {
    await open();
    fireEvent.click(screen.getByTestId('quote-to-invoice-row'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'invoice' }]));
  });
});
