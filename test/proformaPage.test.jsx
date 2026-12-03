/**
 * The Proforma Invoices screen, and its place in the sidebar.
 *
 * It exists because the proformas were only reachable as one chip inside
 * Sales Invoices. What has to hold:
 *   * it lists proformas and NOTHING else — a tax invoice appearing here
 *     would be read as quoted work that has already been billed
 *   * it keeps the same filters Sales has (period, amount band, search)
 *   * it leaves out what cannot apply to a proforma: no Unpaid/Paid chips
 *     and no Record payment, because a proforma is not a demand for payment
 *   * the sidebar entry is there, and gated with the other sales documents
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const iso = (d) => d.toISOString().slice(0, 10);

const INVOICES = {
  p1: { type: 'proforma', invoiceNo: 'PI-2627-0001', clientName: 'Sharma Traders', date: iso(new Date()), total: 11800, subtotal: 10000, taxTotal: 1800, paidAmount: 0, status: 'unpaid', createdAt: 3 },
  p2: { type: 'proforma', invoiceNo: 'PI-2627-0002', clientName: 'Verma Press', date: '2020-04-01', total: 500, subtotal: 424, taxTotal: 76, paidAmount: 0, status: 'unpaid', createdAt: 2 },
  p3: { type: 'proforma', invoiceNo: 'PI-2627-0003', clientName: 'Gone Co', date: iso(new Date()), total: 9000, subtotal: 7627, taxTotal: 1373, paidAmount: 0, status: 'void', createdAt: 1 },
  // A real tax invoice: it must never show up on this screen.
  i1: { type: 'invoice', invoiceNo: 'MW-26-27-50', clientName: 'Sharma Traders', date: iso(new Date()), total: 25000, subtotal: 21186, taxTotal: 3814, paidAmount: 0, status: 'unpaid', createdAt: 4 },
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
      invoicePayments: async () => [],
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: ProformaPage } = await import('../src/pages/accounting/ProformaPage.jsx');
const { PERM_OF } = await import('../src/config/access.js');

const shown = () => ['PI-2627-0001', 'PI-2627-0002', 'PI-2627-0003', 'MW-26-27-50']
  .filter((no) => screen.queryByText(no));
const kpi = (label) => {
  const card = screen.getAllByText(label).map((n) => n.closest('.card')).find((c) => c && within(c).queryByTestId('kpi-value'));
  return within(card).getByTestId('kpi-value').textContent;
};

describe('the proforma invoices screen', () => {
  beforeEach(() => { renderScreen(ProformaPage); });

  it('lists the proformas and leaves the tax invoices alone', async () => {
    await waitFor(() => expect(screen.getByText('PI-2627-0001')).toBeTruthy());
    expect(shown()).not.toContain('MW-26-27-50');
    expect(shown()).toHaveLength(3);
  });

  it('values the live ones and counts the cancelled separately', async () => {
    // ₹11,800 + ₹500; the cancelled ₹9,000 is worth nothing.
    await waitFor(() => expect(kpi('Quoted value')).toContain('12,300'));
    expect(kpi('Proformas')).toBe('2');
    expect(kpi('Cancelled')).toBe('1');
  });

  it('offers no way to take payment against a proforma', async () => {
    await waitFor(() => expect(screen.getByText('PI-2627-0001')).toBeTruthy());
    expect(screen.queryByText('Record payment')).toBeNull();
    // Nor the status chips that only a tax invoice can carry.
    expect(screen.queryByTestId('pi-chip-paid')).toBeNull();
  });

  it('carries the same period and amount filters as Sales', async () => {
    await waitFor(() => expect(shown()).toHaveLength(3));
    fireEvent.change(screen.getByTestId('pi-period'), { target: { value: 'month' } });
    await waitFor(() => expect(shown()).not.toContain('PI-2627-0002')); // dated 2020
    fireEvent.change(screen.getByTestId('pi-min'), { target: { value: '10000' } });
    await waitFor(() => expect(shown()).toEqual(['PI-2627-0001']));
  });

  it('searches by number and by client', async () => {
    await waitFor(() => expect(shown()).toHaveLength(3));
    fireEvent.change(screen.getByTestId('pi-search'), { target: { value: 'verma' } });
    await waitFor(() => expect(shown()).toEqual(['PI-2627-0002']));
  });

  it('separates the live from the cancelled', async () => {
    await waitFor(() => expect(shown()).toHaveLength(3));
    fireEvent.click(screen.getByTestId('pi-chip-void'));
    await waitFor(() => expect(shown()).toEqual(['PI-2627-0003']));
    fireEvent.click(screen.getByTestId('pi-chip-live'));
    await waitFor(() => expect(shown()).not.toContain('PI-2627-0003'));
  });

  it('clears back to everything', async () => {
    await waitFor(() => expect(shown()).toHaveLength(3));
    fireEvent.change(screen.getByTestId('pi-min'), { target: { value: '10000' } });
    await waitFor(() => expect(screen.getByTestId('pi-clear')).toBeTruthy());
    fireEvent.click(screen.getByTestId('pi-clear'));
    await waitFor(() => expect(shown()).toHaveLength(3));
  });
});

describe('its place in the app', () => {
  it('is gated with the other sales documents, not left open', () => {
    expect(PERM_OF['/accounting/proforma']).toBe('invoices');
  });

  it('has its own sidebar entry, beside Sales Invoices', async () => {
    const { default: Sidebar } = await import('../src/components/layout/Sidebar.jsx');
    renderScreen(Sidebar, { props: { open: true, onClose: () => {} } });
    // Sections start collapsed, so the rows exist once the heading is open.
    fireEvent.click(screen.getByText('Accounting'));
    const link = await screen.findByText(/Proforma Invoices/);
    expect(link.closest('a').getAttribute('href')).toBe('/accounting/proforma');
  });
});
