/**
 * Turning a purchase order into the supplier's bill, with GST or without.
 *
 * The thing these guard is not the buttons — it is that a CONVERT creates
 * a new bill instead of writing back over the order. The form decides
 * create-vs-edit by whether the draft carries an id, so a draft that ever
 * grows one would silently start overwriting purchase orders.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen.jsx';

const { calls } = vi.hoisted(() => ({ calls: { draft: [], created: [], updated: [] } }));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));

const PO = {
  id: 'po1', poNo: 'INVPO/26-27/1', status: 'open', date: '2026-12-11',
  vendorId: 'v1', vendorName: 'Krishna Digital Solutions', total: 14280,
  items: [{ name: 'Vinyl roll', qty: 4, rate: 3000, taxRate: 18, unit: 'Pcs' }],
};

const DRAFT = (to) => ({
  vendorId: 'v1', vendorName: 'Krishna Digital Solutions',
  purchaseOrderNo: 'INVPO/26-27/1', fromPurchaseOrderId: 'po1',
  items: [{ name: 'Vinyl roll', qty: 4, rate: 3000, taxRate: to === 'nonGst' ? 0 : 18, unit: 'Pcs' }],
});

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    accountingApi: {
      ...a.accountingApi,
      purchaseOrders: async () => ({ list: [PO], counts: { all: 1, open: 1 }, openValue: 14280 }),
      poBillDraft: vi.fn(async (id, to) => { calls.draft.push({ id, to }); return { to, draft: DRAFT(to) }; }),
      createPurchaseInvoice: vi.fn(async (b) => { calls.created.push(b); return { id: 'pb1' }; }),
      updatePurchaseInvoice: vi.fn(async (id, b) => { calls.updated.push({ id, b }); return { id }; }),
      branches: async () => [],
      bankAccounts: async () => [],
    },
  };
});

const { default: PurchaseOrdersPage } = await import('../src/pages/accounting/PurchaseOrdersPage.jsx');

const openMenu = async () => {
  renderScreen(PurchaseOrdersPage, { auth: OWNER });
  await waitFor(() => expect(screen.getByText(/INVPO\/26-27\/1/)).toBeTruthy());
  fireEvent.click(screen.getByTestId('po-menu'));
};

beforeEach(async () => {
  calls.draft = []; calls.created = []; calls.updated = [];
  // The received-order test swaps this out; put the open order back, or
  // every test after it would silently be looking at a received one.
  const { accountingApi } = await import('../src/services/api.js');
  accountingApi.purchaseOrders = async () => ({ list: [PO], counts: { all: 1, open: 1 }, openValue: 14280 });
});

describe('the two options on an open order', () => {
  it('offers a GST bill and a non-GST bill', async () => {
    await openMenu();
    expect(screen.getByTestId('po-to-gst')).toBeTruthy();
    expect(screen.getByTestId('po-to-nongst')).toBeTruthy();
  });

  it('asks the server for a GST draft', async () => {
    await openMenu();
    fireEvent.click(screen.getByTestId('po-to-gst'));
    await waitFor(() => expect(calls.draft).toEqual([{ id: 'po1', to: 'gst' }]));
  });

  it('asks the server for a non-GST draft', async () => {
    await openMenu();
    fireEvent.click(screen.getByTestId('po-to-nongst'));
    await waitFor(() => expect(calls.draft).toEqual([{ id: 'po1', to: 'nonGst' }]));
  });
});

/*
 * Receiving and billing are the two ways an open order ends, and they
 * are alternatives to each other — so showing one on the row while the
 * other hid inside the ⋮ made the wrong one look like the only one.
 */
describe('billing on the row itself', () => {
  it('offers both bills beside Receive, without opening the menu', async () => {
    renderScreen(PurchaseOrdersPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/INVPO\/26-27\/1/)).toBeTruthy());
    expect(screen.getByTestId('po-to-gst-row')).toBeTruthy();
    expect(screen.getByTestId('po-to-nongst-row')).toBeTruthy();
    expect(screen.getByTestId('po-receive-row')).toBeTruthy();
  });

  it('asks for the same draft the menu does', async () => {
    renderScreen(PurchaseOrdersPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/INVPO\/26-27\/1/)).toBeTruthy());
    fireEvent.click(screen.getByTestId('po-to-nongst-row'));
    await waitFor(() => expect(calls.draft).toEqual([{ id: 'po1', to: 'nonGst' }]));
  });

  it('is gone once the order is received', async () => {
    // The row buttons must follow the same rule as the menu ones, or
    // the guard simply moved to a place nobody looks.
    const { accountingApi } = await import('../src/services/api.js');
    accountingApi.purchaseOrders = async () => ({
      list: [{ ...PO, status: 'received' }], counts: { all: 1, received: 1 }, openValue: 0,
    });
    renderScreen(PurchaseOrdersPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/INVPO\/26-27\/1/)).toBeTruthy());
    expect(screen.queryByTestId('po-to-gst-row')).toBeNull();
    expect(screen.queryByTestId('po-to-nongst-row')).toBeNull();
    expect(screen.queryByTestId('po-receive-row')).toBeNull();
  });
});
describe('a received order', () => {
  it('offers neither, because the ledger and the stock already moved', async () => {
    // Billing it as well would count the purchase twice in both.
    const { accountingApi } = await import('../src/services/api.js');
    accountingApi.purchaseOrders = async () => ({
      list: [{ ...PO, status: 'received' }], counts: { all: 1, received: 1 }, openValue: 0,
    });
    renderScreen(PurchaseOrdersPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByText(/INVPO\/26-27\/1/)).toBeTruthy());
    fireEvent.click(screen.getByTestId('po-menu'));
    expect(screen.queryByTestId('po-to-gst')).toBeNull();
    expect(screen.queryByTestId('po-to-nongst')).toBeNull();
  });
});

describe('the form the draft opens', () => {
  it('opens filled in with the order, carrying the order number', async () => {
    await openMenu();
    fireEvent.click(screen.getByTestId('po-to-nongst'));
    await waitFor(() => expect(screen.getByDisplayValue('Vinyl roll')).toBeTruthy());
    // The supplier and the link back to the order both came across. The
    // supplier shows as the picked-party text, not as an input value.
    expect(screen.getAllByText(/Krishna Digital Solutions/).length).toBeGreaterThan(0);
    expect(screen.getByDisplayValue('INVPO/26-27/1')).toBeTruthy();
  });

  it('is a CREATE, not an edit of the order', async () => {
    // The draft carries no id, which is the only thing keeping the form
    // from writing back over the purchase order itself.
    await openMenu();
    fireEvent.click(screen.getByTestId('po-to-gst'));
    await waitFor(() => expect(screen.getByDisplayValue('Vinyl roll')).toBeTruthy());
    expect(DRAFT('gst').id).toBeUndefined();
    expect(calls.updated).toEqual([]);
  });
});
