/**
 * Telling the two kinds of bill apart, and getting out of a quotation.
 *
 * Once the shop started raising non-GST bills, Sales Invoices listed both
 * kinds with no way to see one at a time — the chips were all about payment
 * status, and the only kind chip was Proforma.
 *
 * On Quotations, View and the conversions were in the ⋮ menu. An action
 * nobody can find is an action that does not exist, which is how "there is
 * no option to view quotation" and "no option to convert" both got reported
 * about buttons that were already written.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const today = new Date().toISOString().slice(0, 10);
const drafts = [];
const opened = [];

const INVOICES = {
  i1: { type: 'invoice', invoiceNo: 'MW-26-27-172', clientName: 'CONFIDENCE PETROLEUM', date: today, total: 3953, taxTotal: 603, paidAmount: 0, status: 'unpaid', createdAt: 4 },
  c1: { type: 'cash', invoiceNo: 'MW-NG-26-27-0012', clientName: 'JENIPHER FERRAO', date: today, total: 11800, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 3 },
  p1: { type: 'proforma', invoiceNo: 'MW-PI-26-27-007', clientName: 'vipin Kotari', date: today, total: 900, taxTotal: 0, paidAmount: 0, status: 'unpaid', createdAt: 2 },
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

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => (to) => opened.push(to) };
});

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      creditNotes: async () => [],
      quotations: async () => ({
        rows: [{ id: 'q1', invoiceNo: 'QT-26-27-002', clientName: 'JENIPHER FERRAO', total: 12272, status: 'open', daysLeft: 3 }],
      }),
      offerDraft: vi.fn(async (id, to) => { drafts.push({ id, to }); return { type: to, items: [] }; }),
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: SalesInvoicesPage } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');
const { default: QuotationsPage } = await import('../src/pages/accounting/QuotationsPage.jsx');

const chip = (label) => screen.getAllByText(label).find((n) => n.tagName === 'BUTTON');

beforeEach(() => { drafts.length = 0; opened.length = 0; });

describe('filtering Sales Invoices by kind', () => {
  beforeEach(async () => {
    renderScreen(SalesInvoicesPage);
    await waitFor(() => expect(screen.getByText('MW-26-27-172')).toBeTruthy());
  });

  it('lists every kind under All', () => {
    expect(screen.getByText('MW-26-27-172')).toBeTruthy();
    expect(screen.getByText('MW-NG-26-27-0012')).toBeTruthy();
    expect(screen.getByText('MW-PI-26-27-007')).toBeTruthy();
  });

  it('narrows to the GST bills', async () => {
    fireEvent.click(chip('GST Bills'));
    await waitFor(() => expect(screen.queryByText('MW-NG-26-27-0012')).toBeNull());
    expect(screen.getByText('MW-26-27-172')).toBeTruthy();
    expect(screen.queryByText('MW-PI-26-27-007')).toBeNull();
  });

  it('narrows to the non-GST bills', async () => {
    fireEvent.click(chip('Non-GST Bills'));
    await waitFor(() => expect(screen.queryByText('MW-26-27-172')).toBeNull());
    expect(screen.getByText('MW-NG-26-27-0012')).toBeTruthy();
    // A proforma is not a non-GST bill — it is not a bill at all.
    expect(screen.queryByText('MW-PI-26-27-007')).toBeNull();
  });

  it('leaves the payment-status chips working', async () => {
    fireEvent.click(chip('Paid'));
    await waitFor(() => expect(screen.queryByText('MW-26-27-172')).toBeNull());
  });
});

describe('what you can do to a quotation without opening a menu', () => {
  beforeEach(async () => {
    renderScreen(QuotationsPage);
    await waitFor(() => expect(screen.getByText('QT-26-27-002')).toBeTruthy());
  });

  it('can be read', async () => {
    fireEvent.click(screen.getByTestId('quote-view-row'));
    await waitFor(() => expect(opened[0]).toContain('/invoice-view?id=q1'));
  });

  it('offers all three documents it can become', () => {
    expect(screen.getByTestId('quote-to-proforma-row')).toBeTruthy();
    expect(screen.getByTestId('quote-to-invoice-row')).toBeTruthy();
    expect(screen.getByTestId('quote-to-cash-row')).toBeTruthy();
  });

  it('raises a non-GST bill from it', async () => {
    fireEvent.click(screen.getByTestId('quote-to-cash-row'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'cash' }]));
  });
});
