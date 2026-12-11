/**
 * Purchase Orders as a real document.
 *
 * The page could only raise orders with an item name, a qty and a rate —
 * no HSN, no discount, no charges, no round-off — so an order and the bill
 * it became could price one job two different ways. And the list showed
 * `PO-2627-001`, a series invented here rather than the shop's own.
 *
 * What has to hold:
 *   * the list reads as the reference does: date, OUR number, party,
 *     valid till, amount, status
 *   * raising an order goes through the same form as a purchase bill, so
 *     the two cannot disagree
 *   * an order carries no payment — nothing has been paid on it
 *   * the printed document says PURCHASE ORDER and states no balance
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const ORDERS = [
  {
    id: 'o1', poNo: 'MWPO/26-27/108', date: '2026-12-11', validTill: '2026-12-31',
    vendorName: 'Krishna Digital Solutions', total: 14280, status: 'open',
    supplierRef: 'KDS-77',
  },
  {
    id: 'o2', poNo: 'MWPO/26-27/106', date: '2026-09-30',
    vendorName: 'SHREE SAI ENTERPRISES', total: 64900, status: 'open',
  },
  {
    id: 'o3', poNo: 'MWPO/26-27/101', date: '2026-04-02',
    vendorName: 'METRO SIGN', total: 5000, status: 'received',
  },
];

const { createPO } = vi.hoisted(() => ({
  createPO: vi.fn(async (b) => ({ id: 'new', poNo: 'MWPO/26-27/109', ...b })),
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      purchaseOrders: async ({ status } = {}) => {
        const rows = status && status !== 'all' ? ORDERS.filter((o) => o.status === status) : ORDERS;
        return {
          list: rows,
          counts: { all: 3, open: 2, received: 1, cancelled: 0 },
          openValue: 79180,
        };
      },
      purchaseOrderNumber: async () => ({ prefix: 'MWPO/26-27/', number: 109, poNo: 'MWPO/26-27/109' }),
      createPO,
      updatePO: vi.fn(async () => ({})),
      receivePO: vi.fn(async () => ({})),
      vendors: async () => [],
      products: async () => [],
      companySettings: async () => ({}),
      bankAccounts: async () => [],
    },
  };
});

const { default: PurchaseOrdersPage } = await import('../src/pages/accounting/PurchaseOrdersPage.jsx');
const { default: PurchaseDocument } = await import('../src/components/common/PurchaseDocument.jsx');

const rowFor = (no) => screen.getByText(no).closest('tr');

beforeEach(() => { createPO.mockClear(); });

describe('the purchase orders book', () => {
  it('numbers orders in the shop’s own series, not an invented one', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByText('MWPO/26-27/108')).toBeTruthy());
    // The old page produced PO-2627-001, which belongs to no series the
    // rest of the book uses.
    expect(screen.queryByText(/^PO-\d{4}-/)).toBeNull();
  });

  it('lays each order out as the reference does', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByText('MWPO/26-27/108')).toBeTruthy());
    const row = within(rowFor('MWPO/26-27/108'));
    expect(row.getByText('Krishna Digital Solutions')).toBeTruthy();
    expect(row.getByText(/14,280/)).toBeTruthy();
    expect(row.getByText('Open')).toBeTruthy();
    expect(row.getByText(/31 Dec 2026/)).toBeTruthy();
  });

  it('keeps the supplier’s own reference out of our number column', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByText('MWPO/26-27/108')).toBeTruthy());
    // Shown, but plainly marked as theirs — it is not our book's number.
    expect(within(rowFor('MWPO/26-27/108')).getByTestId('po-supplier-ref').textContent)
      .toMatch(/Supplier ref: KDS-77/);
  });

  it('heads the page with what is still open', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByTestId('po-open-count')).toBeTruthy());
    expect(within(screen.getByTestId('po-open-count')).getByText('2')).toBeTruthy();
    expect(within(screen.getByTestId('po-open-value')).getByText(/79,180/)).toBeTruthy();
  });

  it('opens the full purchase form to raise one, not a cut-down one', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByTestId('po-new')).toBeTruthy());
    fireEvent.click(screen.getByTestId('po-new'));
    // HSN and per-line discount are the fields the old inline form lacked;
    // their presence is what proves an order prices like the bill it becomes.
    await waitFor(() => expect(screen.getAllByPlaceholderText('HSN').length).toBeGreaterThan(0));
    expect(screen.getByTestId('po-valid-till')).toBeTruthy();
    expect(screen.getByTestId('po-supplier-ref-input')).toBeTruthy();
  });

  it('shows the number the order is about to take', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByTestId('po-new')).toBeTruthy());
    fireEvent.click(screen.getByTestId('po-new'));
    await waitFor(() => expect(screen.getByTestId('po-next-no').textContent).toBe('MWPO/26-27/109'));
  });

  it('offers no payment fields on an order', async () => {
    renderScreen(PurchaseOrdersPage, { route: '/accounting/purchase-orders' });
    await waitFor(() => expect(screen.getByTestId('po-new')).toBeTruthy());
    fireEvent.click(screen.getByTestId('po-new'));
    await waitFor(() => expect(screen.getAllByPlaceholderText('HSN').length).toBeGreaterThan(0));
    // Nothing has been paid on an order, so a paid box would be a lie.
    expect(screen.queryByText(/Mark as fully paid/i)).toBeNull();
  });
});

describe('the printed order', () => {
  const PO = {
    poNo: 'MWPO/26-27/108', date: '2026-12-11', validTill: '2026-12-31',
    vendorName: 'Krishna Digital Solutions', vendorGstNo: '23AFDPG5927N1ZB',
    items: [{ name: 'Ceramic Plate', hsn: '69120020', qty: 80, rate: 170, amount: 13600, taxRate: 5 }],
    subtotal: 13600, taxable: 13600, igst: 680, taxTotal: 680, total: 14280,
    interState: true, approvedBy: 'Abid Sir', terms: 'Rates shall remain fixed.',
  };

  it('says what it is', () => {
    renderScreen(() => <PurchaseDocument purchase={PO} asOrder />, { route: '/purchase-view' });
    expect(screen.getByText('PURCHASE ORDER')).toBeTruthy();
    expect(screen.getByText(/Our order on the supplier/)).toBeTruthy();
  });

  it('states no balance, because nothing is owed on an order yet', () => {
    renderScreen(() => <PurchaseDocument purchase={PO} asOrder />, { route: '/purchase-view' });
    expect(screen.queryByText('Balance Payable')).toBeNull();
    expect(screen.getByTestId('bill-total').textContent).toMatch(/14,280/);
  });

  it('still says Purchase Invoice when it is one', () => {
    renderScreen(() => <PurchaseDocument purchase={{ ...PO, dueDate: '2027-01-10' }} />, { route: '/purchase-view' });
    expect(screen.getByText('PURCHASE INVOICE')).toBeTruthy();
    expect(screen.getByText('Balance Payable')).toBeTruthy();
  });
});
