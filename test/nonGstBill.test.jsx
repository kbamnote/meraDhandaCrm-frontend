/**
 * The non-GST bill — the sale with no tax on it.
 *
 * The shop bills plenty of customers who are not registered for GST. Having
 * found no screen for that, they had been raising PROFORMAS instead and then
 * asking why the party read "Total Sales ₹0": a proforma is an offer, so it
 * posts to nothing. All five of theirs carried zero tax, which is what gave
 * the game away.
 *
 * The kind they wanted already existed — `type: 'cash'`, "CASH BILL" in
 * print, tax forced to zero by the create route — with no way to reach it
 * but the type picker on a blank form. So it gets the screen, and it is
 * modelled on Sales, not on Proforma, because the difference is the point:
 * a cash bill is REAL. It is owed, it is paid, it is revenue. The only thing
 * it stays out of is the GST return.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const iso = (d) => d.toISOString().slice(0, 10);
const today = iso(new Date());
const drafts = [];

const INVOICES = {
  // Two non-GST bills: one half paid, one not paid at all.
  c1: { type: 'cash', invoiceNo: 'MW-NG-26-27-001', clientName: 'Dinesh lonare', date: today, total: 8300, subtotal: 8300, taxTotal: 0, paidAmount: 4000, status: 'partial', createdAt: 5 },
  c2: { type: 'cash', invoiceNo: 'MW-NG-26-27-002', clientName: 'Police station Kalamna', date: today, total: 600, subtotal: 600, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 4 },
  // A cancelled one, which is not a sale at any price.
  c3: { type: 'cash', invoiceNo: 'MW-NG-26-27-003', clientName: 'Scrapped', date: today, total: 9999, subtotal: 9999, taxTotal: 0, paidAmount: 0, status: 'void', createdAt: 3 },
  // Neither of these belongs on this screen.
  i1: { type: 'invoice', invoiceNo: 'MW-26-27-050', clientName: 'Rokde', date: today, total: 25000, subtotal: 21186, taxTotal: 3814, paidAmount: 0, status: 'unpaid', createdAt: 2 },
  p1: { type: 'proforma', invoiceNo: 'MW-PI-26-27-001', clientName: 'OM Enterprice', date: today, total: 6069, subtotal: 6069, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 1 },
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
      quotations: async () => ({ rows: [] }),
      offerDraft: vi.fn(async (id, to) => { drafts.push({ id, to }); return { type: to, items: [] }; }),
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: CashBillsPage } = await import('../src/pages/accounting/CashBillsPage.jsx');
const { isOffer } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');

const cardValue = (label) => {
  const c = screen.getAllByText(label).map((n) => n.closest('.card'))
    .find((x) => x && within(x).queryByTestId('kpi-value'));
  return within(c).getByTestId('kpi-value').textContent;
};

beforeEach(() => { drafts.length = 0; });

describe('the Non-GST Bills screen', () => {
  beforeEach(() => { renderScreen(CashBillsPage); });

  it('shows the non-GST bills and nothing else', async () => {
    await waitFor(() => expect(screen.getByText('MW-NG-26-27-001')).toBeTruthy());
    expect(screen.getByText('MW-NG-26-27-002')).toBeTruthy();
    // A tax invoice and a proforma are different documents and belong on
    // their own screens; letting either leak in here is how a figure gets
    // counted twice.
    expect(screen.queryByText('MW-26-27-050')).toBeNull();
    expect(screen.queryByText('MW-PI-26-27-001')).toBeNull();
  });

  it('counts money, not documents — this is a sale', async () => {
    await waitFor(() => expect(screen.getByText('MW-NG-26-27-001')).toBeTruthy());
    // 8,300 + 600. The cancelled 9,999 is not a sale and is left out of
    // every one of the three figures.
    expect(cardValue('Total')).toContain('8,900');
    expect(cardValue('Received')).toContain('4,000');
    expect(cardValue('Outstanding')).toContain('4,900');
    expect(cardValue('Bills')).toBe('2');
  });

  it('says what is owed on each one, unlike a proforma', async () => {
    await waitFor(() => expect(screen.getByText('MW-NG-26-27-002')).toBeTruthy());
    // The word the proforma screen must never print is exactly the word
    // this screen exists to print.
    const chips = screen.getAllByText('Unpaid');
    expect(chips.length).toBeGreaterThan(1); // the filter chip AND a row badge
  });

  it('filters by payment status', async () => {
    await waitFor(() => expect(screen.getByText('MW-NG-26-27-001')).toBeTruthy());
    fireEvent.click(screen.getByTestId('cb-chip-paid'));
    await waitFor(() => expect(screen.queryByText('MW-NG-26-27-001')).toBeNull());
    expect(screen.queryByText('MW-NG-26-27-002')).toBeNull();

    fireEvent.click(screen.getByTestId('cb-chip-partial'));
    await waitFor(() => expect(screen.getByText('MW-NG-26-27-001')).toBeTruthy());
    expect(screen.queryByText('MW-NG-26-27-002')).toBeNull();
  });

  it('keeps the amount filter Sales has', async () => {
    await waitFor(() => expect(screen.getByText('MW-NG-26-27-001')).toBeTruthy());
    fireEvent.change(screen.getByTestId('cb-min'), { target: { value: '1000' } });
    await waitFor(() => expect(screen.queryByText('MW-NG-26-27-002')).toBeNull());
    expect(screen.getByText('MW-NG-26-27-001')).toBeTruthy();
  });
});

describe('a non-GST bill is not an offer', () => {
  it('so nothing treats it as one', () => {
    // Every screen gates Record payment, Credit note and Debit note on this.
    // A cash bill answering `true` here would be unpayable, which is the
    // bug that sent the shop to proformas in the first place.
    expect(isOffer('cash')).toBe(false);
    expect(isOffer('proforma')).toBe(true);
  });
});

describe('getting the existing proformas across', () => {
  it('raises a non-GST bill from a proforma', async () => {
    const { default: ProformaPage } = await import('../src/pages/accounting/ProformaPage.jsx');
    renderScreen(ProformaPage);
    await waitFor(() => expect(screen.getByText('MW-PI-26-27-001')).toBeTruthy());
    fireEvent.click(screen.getByTestId('pi-to-cash'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'p1', to: 'cash' }]));
  });

  it('still offers the tax invoice alongside it', async () => {
    const { default: ProformaPage } = await import('../src/pages/accounting/ProformaPage.jsx');
    renderScreen(ProformaPage);
    await waitFor(() => expect(screen.getByText('MW-PI-26-27-001')).toBeTruthy());
    fireEvent.click(screen.getByTestId('pi-convert'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'p1', to: 'invoice' }]));
  });
});
