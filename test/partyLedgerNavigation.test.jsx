import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { expect, it, vi } from 'vitest';
import { renderScreen } from './renderScreen';

const data = vi.hoisted(() => ({
  clients: { c1: { name: 'Example Customer' }, c2: { name: 'Other Customer' } },
  invoices: { i1: { type: 'invoice', invoiceNo: 'INV-101', clientName: 'Example Customer',
    date: '2026-03-01', total: 1000, subtotal: 1000, status: 'unpaid', items: [] } },
  transactions: [
    { id: 'i1', docType: 'invoice', collectionName: 'invoices', label: 'Sales Invoice', number: 'INV-101', date: '2026-03-01', amount: 1000, unpaid: 600 },
    { id: 'p1', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'RCPT-101', date: '2026-03-02', amount: 400 },
    { id: 'p2', docType: 'payment_out', collectionName: 'payments', label: 'Payment Out', number: 'RCPT-102', date: '2026-03-03', amount: 100 },
    { id: 'n1', docType: 'credit_note', collectionName: 'creditNotes', label: 'Credit Note', number: 'CN-1', date: '2026-03-04', amount: 50 },
  ],
  payment: vi.fn(async (id) => ({ paymentNo: id === 'p1' ? 'RCPT-101' : 'RCPT-102',
    direction: id === 'p1' ? 'in' : 'out', amount: id === 'p1' ? 400 : 100, settled: [] })),
}));

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_db, path) => ({ path }),
  onValue: (refObj, callback) => {
    callback({ val: () => refObj.path === 'mpw/clients' ? data.clients : refObj.path === 'mpw/invoices' ? data.invoices : {} });
    return () => {};
  },
  authSocket: () => {},
}));
vi.mock('../src/services/api.js', async (original) => {
  const actual = await original();
  return { ...actual, accountingApi: { ...actual.accountingApi,
    ledger: async () => [], vendorLedger: async () => [],
    party: async (id) => ({ transactions: id === 'c1' ? data.transactions : [], summary: null }),
    payment: data.payment,
  } };
});

const { default: PartiesPage } = await import('../src/pages/accounting/PartiesPage.jsx');
const { default: InvoiceViewPage } = await import('../src/pages/InvoiceViewPage.jsx');
const { default: PaymentViewPage } = await import('../src/pages/accounting/PaymentViewPage.jsx');

function Harness() {
  const location = useLocation();
  return <>
    <output data-testid="current-url">{location.pathname}{location.search}</output>
    <Routes>
      <Route path="/accounting/parties" element={<PartiesPage />} />
      <Route path="/invoice-view" element={<InvoiceViewPage />} />
      <Route path="/payment-view" element={<PaymentViewPage />} />
    </Routes>
  </>;
}

const route = '/accounting/parties?party=c1&tab=ledger&ledgerRange=custom&ledgerFrom=2026-03-01&ledgerTo=2026-03-31';
const currentUrl = () => screen.getByTestId('current-url').textContent;

it('opens the selected receipt when its amount is clicked and Back restores the ledger date range', async () => {
  renderScreen(Harness, { route });
  const receipt = (await screen.findByRole('link', { name: 'Open Payment In RCPT-101' })).closest('tr');
  fireEvent.click(within(receipt).getByText('₹400'));
  expect(currentUrl()).toBe('/payment-view?id=p1');
  expect(await screen.findByRole('heading', { name: 'Payment In RCPT-101' })).toBeTruthy();
  expect(data.payment).toHaveBeenLastCalledWith('p1');
  fireEvent.click(screen.getByTestId('pay-back'));

  await screen.findByRole('link', { name: 'Open Payment In RCPT-101' });
  expect(currentUrl()).toBe(route);
  expect(screen.getByTestId('range-from').value).toBe('2026-03-01');
  expect(screen.getByTestId('range-to').value).toBe('2026-03-31');
});

it('opens the sales invoice from its ledger row and returns to the same ledger', async () => {
  renderScreen(Harness, { route });
  const invoice = await screen.findByRole('link', { name: 'Open Sales Invoice INV-101' });
  expect(invoice.getAttribute('href')).toBe('/invoice-view?id=i1');
  fireEvent.click(within(invoice.closest('tr')).getByText('Sales Invoice'));
  expect(currentUrl()).toBe('/invoice-view?id=i1');
  fireEvent.click(await screen.findByRole('button', { name: /Back/ }));
  await screen.findByRole('link', { name: 'Open Sales Invoice INV-101' });
  expect(currentUrl()).toBe(route);
});

it('opens a payment-out voucher through its reference and keeps non-document rows static', async () => {
  renderScreen(Harness, { route });
  fireEvent.click(await screen.findByText('CN-1'));
  expect(currentUrl()).toBe(route);
  fireEvent.click(screen.getByRole('link', { name: 'Open Payment Out RCPT-102' }));
  expect(await screen.findByRole('heading', { name: 'Payment Out RCPT-102' })).toBeTruthy();
  expect(data.payment).toHaveBeenLastCalledWith('p2');
});

it('updates custom dates in place and clears the ledger selection for a different party', async () => {
  renderScreen(Harness, { route });
  await screen.findByRole('link', { name: 'Open Sales Invoice INV-101' });
  fireEvent.change(screen.getByTestId('range-from'), { target: { value: '2026-03-02' } });
  await waitFor(() => expect(screen.queryByRole('link', { name: 'Open Sales Invoice INV-101' })).toBeNull());
  expect(currentUrl()).toContain('ledgerFrom=2026-03-02');
  fireEvent.click(screen.getByText('Other Customer').closest('button'));
  expect(currentUrl()).toBe('/accounting/parties?party=c2');
});
