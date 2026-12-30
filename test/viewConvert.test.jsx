/**
 * Convert the quotation you are looking at.
 *
 * The list has offered this for a while, but somebody who opened the
 * quotation to read it before deciding had to go back to the list to act
 * on the decision they had just made.
 *
 * Both destinations are offered rather than one, because which it is
 * depends on the CUSTOMER, not the quotation: a registered buyer wants
 * the tax invoice, a walk-in wants a bill with no GST on it, and the same
 * quotation can legitimately go either way.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const { drafts } = vi.hoisted(() => ({ drafts: [] }));

const QUOTE = {
  id: 'q1', type: 'quotation', invoiceNo: 'QT-26-27-012', clientName: 'Royal Wedding',
  date: '2026-12-11', status: 'unpaid', gstRate: 18,
  subtotal: 1200, taxTotal: 0, total: 1200, paidAmount: 0,
  items: [{ name: 'WEDDING LOGO', description: '2mm Golden mirror clear acrylic', qty: 2, rate: 600 }],
};
const DONE = { ...QUOTE, id: 'q2', invoiceNo: 'QT-26-27-013', convertedToInvoiceId: 'i7', convertedToInvoiceNo: 'MW-26-27-80' };
const BILL = { ...QUOTE, id: 'i1', type: 'invoice', invoiceNo: 'MW-26-27-50' };

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (r, cb) => {
    const all = { q1: QUOTE, q2: DONE, i1: BILL }, id = r.path.split('/')[2];
    cb({ val: () => (id ? all[id] || null : all) });
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    dbApi: { ...a.dbApi, get: vi.fn(async (_c, id) => ({ q1: QUOTE, q2: DONE, i1: BILL }[id])) },
    accountingApi: {
      ...a.accountingApi,
      invoiceDefaults: vi.fn(async () => ({ prefix: 'MW-26-27-', number: '51', terms: '' })),
      parties: vi.fn(async () => ({ list: [] })),
      items: vi.fn(async () => ({ list: [] })),
      offerDraft: vi.fn(async (id, to) => {
        drafts.push({ id, to });
        return { ...QUOTE, type: to, quotationId: id, quotationNo: QUOTE.invoiceNo };
      }),
    },
  };
});

const { default: InvoiceViewPage } = await import('../src/pages/InvoiceViewPage.jsx');

const open = async (id) => {
  renderScreen(InvoiceViewPage, { route: `/invoice-view?id=${id}` });
  await waitFor(() => expect(screen.getByTestId('inv-back')).toBeTruthy());
};

beforeEach(() => { drafts.length = 0; });

describe('a quotation on screen', () => {
  it('offers both bills, so the customer decides which', async () => {
    await open('q1');
    expect(screen.getByTestId('inv-to-gst')).toBeTruthy();
    expect(screen.getByTestId('inv-to-cash')).toBeTruthy();
  });

  it('asks the server for a GST draft', async () => {
    await open('q1');
    fireEvent.click(screen.getByTestId('inv-to-gst'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'invoice' }]));
    // A tax invoice keeps its GST rate control.
    await waitFor(() => expect(screen.getByTestId('invoice-gst')).toBeTruthy());
  });

  it('asks for a non-GST draft, and opens it with no tax on it', async () => {
    await open('q1');
    fireEvent.click(screen.getByTestId('inv-to-cash'));
    await waitFor(() => expect(drafts).toEqual([{ id: 'q1', to: 'cash' }]));
    // The quotation carried gstRate 18. A non-GST bill must not, and the
    // form must agree with the server, which zeroes tax for a cash bill —
    // otherwise the total on screen is not the total that gets created.
    // The rate control is simply absent on a cash bill; asserting on the
    // word CGST would instead match the quotation rendered behind it.
    await waitFor(() => expect(screen.getByDisplayValue('WEDDING LOGO')).toBeTruthy());
    expect(screen.queryByTestId('invoice-gst')).toBeNull();
  });
});

describe('what must not offer conversion', () => {
  it('a quotation already billed', async () => {
    // Converting twice bills the same work twice. The server refuses it;
    // the button should not be there to try.
    await open('q2');
    expect(screen.queryByTestId('inv-to-gst')).toBeNull();
    expect(screen.queryByTestId('inv-to-cash')).toBeNull();
  });

  it('a document that is already a bill', async () => {
    await open('i1');
    expect(screen.queryByTestId('inv-to-gst')).toBeNull();
    expect(screen.queryByTestId('inv-to-cash')).toBeNull();
  });
});
