import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { Route, Routes, useLocation } from 'react-router-dom';
import { afterEach, expect, it, vi } from 'vitest';
import { renderScreen } from './renderScreen';
import { accountingApi } from '../src/services/api';

const data = vi.hoisted(() => ({
  clients: { c1: { name: 'Example Customer' }, c2: { name: 'Other Customer' } },
  invoices: { i1: { type: 'invoice', invoiceNo: 'INV-101', clientName: 'Example Customer',
    date: '2026-03-01', total: 1000, subtotal: 1000, status: 'unpaid', items: [] } },
  transactions: [
    { id: 'i1', docType: 'invoice', collectionName: 'invoices', label: 'Sales Invoice', number: 'INV-101', date: '2026-03-01', amount: 1000, unpaid: 600, status: 'unpaid' },
    { id: 'p1', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'RCPT-101', date: '2026-03-02', amount: 400 },
    { id: 'p2', docType: 'payment_out', collectionName: 'payments', label: 'Payment Out', number: 'RCPT-102', date: '2026-03-03', amount: 100 },
    { id: 'n1', docType: 'credit_note', collectionName: 'creditNotes', label: 'Credit Note', number: 'CN-1', date: '2026-03-04', amount: 50 },
  ],
  payment: vi.fn(async (id) => ({ paymentNo: id === 'p1' ? 'RCPT-101' : 'RCPT-102',
    direction: id === 'p1' ? 'in' : 'out', amount: id === 'p1' ? 400 : 100, settled: [] })),
  undoPayment: vi.fn(),
  deleteInvoice: vi.fn(),
  bankTransactions: vi.fn(async () => ({ opening: 0, closing: 100, rows: [
    { id: 'bank-entry', date: '2026-03-03', type: 'payment-out', party: 'Example Customer',
      source: 'payments', sourceId: 'p2', paid: 100, received: 0, balance: 0 },
  ] })),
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
    undoPayment: data.undoPayment,
    deleteInvoice: data.deleteInvoice,
    bankAccounts: async () => ({ accounts: [
      { id: 'cash', type: 'cash', name: 'Cash in hand', balance: 0 },
      { id: 'bank1', type: 'bank', name: 'Example Bank', balance: 100 },
    ], totalBalance: 100 }),
    bankTransactions: data.bankTransactions,
    payments: async () => ({ rows: [
      { id: 'p1', paymentNo: 'RCPT-101', partyName: 'Example Customer', date: '2026-03-02', amount: 400, settled: 400, discount: 0, onAccount: 0, mode: 'Cash' },
    ] }),
  } };
});

const { default: PartiesPage } = await import('../src/pages/accounting/PartiesPage.jsx');
const { default: InvoiceViewPage } = await import('../src/pages/InvoiceViewPage.jsx');
const { default: PaymentViewPage } = await import('../src/pages/accounting/PaymentViewPage.jsx');
const { default: CashBankPage } = await import('../src/pages/accounting/CashBankPage.jsx');
const { PaymentInPage } = await import('../src/pages/accounting/PaymentsPage.jsx');
const { default: SalesInvoicesPage } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');

function Harness() {
  const location = useLocation();
  return <>
    <output data-testid="current-url">{location.pathname}{location.search}</output>
    <Routes>
      <Route path="/accounting/parties" element={<PartiesPage />} />
      <Route path="/invoice-view" element={<InvoiceViewPage />} />
      <Route path="/payment-view" element={<PaymentViewPage />} />
      <Route path="/accounting/cash" element={<CashBankPage />} />
      <Route path="/payments/in" element={<PaymentInPage />} />
      <Route path="/accounting/sales" element={<SalesInvoicesPage />} />
    </Routes>
  </>;
}

const route = '/accounting/parties?party=c1&tab=ledger&ledgerRange=custom&ledgerFrom=2026-03-01&ledgerTo=2026-03-31';
const currentUrl = () => screen.getByTestId('current-url').textContent;
const originalTransactions = [...data.transactions];

afterEach(() => {
  data.transactions = [...originalTransactions];
  data.undoPayment.mockReset();
  data.deleteInvoice.mockReset();
  data.bankTransactions.mockClear();
  vi.restoreAllMocks();
});

it('shows the statement closing balance without quotation values in the party rail and receivable header', async () => {
  const list = vi.spyOn(accountingApi, 'ledger').mockResolvedValue([
    { clientId: 'c1', outstanding: 11261, statementClosing: 11261 },
  ]);
  vi.spyOn(accountingApi, 'party').mockResolvedValue({
    party: { id: 'c1', name: 'Example Customer', openingBalance: 1173 },
    summary: { outstanding: 11261, statementClosing: 11261, invoiced: 21688, paid: 11600 },
    transactions: [
      { id: 'i1', docType: 'cash', collectionName: 'invoices', label: 'Cash Bill', number: 'BILL-1', amount: 21688, date: '2026-12-03' },
      { id: 'q1', docType: 'quotation', collectionName: 'invoices', label: 'Quotation', number: 'QT-011', amount: 1050, date: '2026-12-10', countsToBalance: false },
      { id: 'q2', docType: 'quotation', collectionName: 'invoices', label: 'Quotation', number: 'QT-016', amount: 6850, date: '2026-12-16', countsToBalance: false },
      { id: 'p1', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'PAY-1', amount: 11600, date: '2026-12-18' },
    ],
  });

  renderScreen(Harness, { route: '/accounting/parties?party=c1&tab=ledger' });
  await screen.findByRole('link', { name: 'Open Cash Bill BILL-1' });
  expect(screen.queryByText('QT-011')).toBeNull();
  expect(screen.queryByText('QT-016')).toBeNull();
  const rail = screen.getByRole('button', { name: /Example Customer/ });
  expect(within(rail).getByTestId('rail-balance').textContent).toContain('₹11,261');
  const header = screen.getByText(/Aapko milenge|You will get/i).parentElement;
  expect(within(header).getByText('₹11,261')).toBeTruthy();
  const receivable = screen.getByText('Total Receivable Amount').parentElement;
  expect(within(receivable).getByText('₹11,261')).toBeTruthy();
  const closing = screen.getByText('Closing Balance').closest('tr');
  expect(within(closing).getByText('₹11,261')).toBeTruthy();
  expect(list).toHaveBeenCalledWith({ view: 'statement' });
});

it('keeps a fully paid customer settled even when a new quotation is created', async () => {
  vi.spyOn(accountingApi, 'ledger').mockResolvedValue([{ clientId: 'c1', statementClosing: 0 }]);
  vi.spyOn(accountingApi, 'party').mockResolvedValue({
    party: { id: 'c1', name: 'Example Customer', openingBalance: 0 },
    summary: { outstanding: 0, statementClosing: 0, invoiced: 10001, paid: 10001 },
    transactions: [
      { id: 'p1', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'PAY-1', amount: 5001, date: '2026-03-19' },
      { id: 'p2', docType: 'payment_in', collectionName: 'payments', label: 'Payment In', number: 'PAY-2', amount: 5000, date: '2026-04-16' },
      { id: 'i1', docType: 'invoice', collectionName: 'invoices', label: 'Sales Invoice', number: 'INV-1', amount: 10001, date: '2026-07-23', status: 'paid', unpaid: 0 },
      { id: 'q1', docType: 'quotation', collectionName: 'invoices', label: 'Quotation', number: 'QT-021', amount: 1392, date: '2026-12-19', countsToBalance: false },
    ],
  });
  renderScreen(Harness, { route: '/accounting/parties?party=c1&tab=ledger' });
  await screen.findByRole('link', { name: 'Open Sales Invoice INV-1' });
  expect(screen.queryByText('QT-021')).toBeNull();
  expect(within(screen.getByText('Closing Balance').closest('tr')).getByText('₹0')).toBeTruthy();
  expect(within(screen.getByRole('button', { name: /Example Customer/ })).getByTestId('rail-balance').textContent.trim()).toBe('₹0');
  expect(screen.queryByText('Advance held', { exact: false })).toBeNull();
  fireEvent.click(screen.getByRole('button', { name: /Transactions/ }));
  const quotation = await screen.findByText('QT-021');
  expect(within(quotation.closest('[title="Open QT-021"]')).getByText('₹1,392')).toBeTruthy();
});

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

it('opens a payment-out voucher through its reference and links credit notes to their document view', async () => {
  renderScreen(Harness, { route });
  const cnLink = await screen.findByRole('link', { name: 'Open Credit Note CN-1' });
  expect(cnLink.getAttribute('href')).toBe('/accounting/credit-notes?view=n1');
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

it('deleting a payment from a ledger returns to the same statement with its dates', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.undoPayment.mockImplementation(async (id) => {
    data.transactions = data.transactions.filter((row) => row.id !== id);
  });
  renderScreen(Harness, { route });
  fireEvent.click(await screen.findByRole('link', { name: 'Open Payment In RCPT-101' }));
  fireEvent.click(await screen.findByTestId('payment-view-delete'));

  await screen.findByRole('link', { name: 'Open Sales Invoice INV-101' });
  expect(data.undoPayment).toHaveBeenCalledWith('p1');
  expect(currentUrl()).toBe(route);
  expect(screen.getByTestId('range-from').value).toBe('2026-03-01');
  expect(screen.getByTestId('range-to').value).toBe('2026-03-31');
  expect(screen.queryByRole('link', { name: 'Open Payment In RCPT-101' })).toBeNull();
});

it('deleting a bill restores the party transaction period, type and status filters', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.deleteInvoice.mockImplementation(async (id) => {
    data.transactions = data.transactions.filter((row) => row.id !== id);
  });
  renderScreen(Harness, { route: '/accounting/parties?party=c1' });
  await screen.findByText('INV-101');
  const filters = screen.getAllByRole('combobox');
  fireEvent.change(filters[0], { target: { value: 'custom' } });
  fireEvent.change(screen.getByTestId('range-from'), { target: { value: '2026-03-01' } });
  fireEvent.change(screen.getByTestId('range-to'), { target: { value: '2026-03-31' } });
  fireEvent.change(filters[1], { target: { value: 'invoice' } });
  fireEvent.change(filters[2], { target: { value: 'unpaid' } });
  fireEvent.click(await screen.findByTitle('Open INV-101'));
  fireEvent.click(await screen.findByTestId('inv-delete'));

  await waitFor(() => expect(currentUrl()).toBe('/accounting/parties?party=c1'));
  await screen.findByTestId('range-from');
  const restored = screen.getAllByRole('combobox');
  expect(restored[0].value).toBe('custom');
  expect(restored[1].value).toBe('invoice');
  expect(restored[2].value).toBe('unpaid');
  expect(screen.getByTestId('range-from').value).toBe('2026-03-01');
  expect(screen.getByTestId('range-to').value).toBe('2026-03-31');
  expect(data.deleteInvoice).toHaveBeenCalledWith('i1');
  expect(screen.queryByText('INV-101')).toBeNull();
});

it('deleting a bill from the ledger returns to the selected ledger range', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.deleteInvoice.mockImplementation(async (id) => {
    data.transactions = data.transactions.filter((row) => row.id !== id);
  });
  renderScreen(Harness, { route });
  fireEvent.click(await screen.findByRole('link', { name: 'Open Sales Invoice INV-101' }));
  fireEvent.click(await screen.findByTestId('inv-delete'));

  await screen.findByRole('link', { name: 'Open Payment In RCPT-101' });
  expect(currentUrl()).toBe(route);
  expect(screen.getByTestId('range-from').value).toBe('2026-03-01');
  expect(screen.getByTestId('range-to').value).toBe('2026-03-31');
  expect(data.deleteInvoice).toHaveBeenCalledWith('i1');
  expect(screen.queryByRole('link', { name: 'Open Sales Invoice INV-101' })).toBeNull();
});

it('stays on the payment when a deletion fails', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.undoPayment.mockRejectedValueOnce(new Error('Payment is locked'));
  renderScreen(Harness, { route });
  fireEvent.click(await screen.findByRole('link', { name: 'Open Payment Out RCPT-102' }));
  fireEvent.click(await screen.findByTestId('payment-view-delete'));
  await waitFor(() => expect(data.undoPayment).toHaveBeenCalledWith('p2'));
  await waitFor(() => expect(screen.getByTestId('payment-view-delete').disabled).toBe(false));
  expect(currentUrl()).toBe('/payment-view?id=p2');
});

it('returns to the selected bank statement, custom dates and sort order after deleting a payment', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.undoPayment.mockResolvedValue({});
  renderScreen(Harness, { route: '/accounting/cash' });
  fireEvent.click(await screen.findByRole('button', { name: /Example Bank/ }));
  fireEvent.change(screen.getByTestId('statement-range'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByTestId('statement-from'), { target: { value: '2026-03-01' } });
  fireEvent.change(screen.getByTestId('statement-to'), { target: { value: '2026-03-31' } });
  fireEvent.click(screen.getByRole('button', { name: /Oldest first/ }));
  fireEvent.click(await screen.findByTestId('statement-row'));
  fireEvent.click(await screen.findByTestId('payment-view-delete'));

  await screen.findByTestId('statement-row');
  expect(currentUrl()).toBe('/accounting/cash');
  expect(screen.getByTestId('statement-range').value).toBe('custom');
  expect(screen.getByTestId('statement-from').value).toBe('2026-03-01');
  expect(screen.getByTestId('statement-to').value).toBe('2026-03-31');
  expect(screen.getByRole('button', { name: /Newest first/ })).toBeTruthy();
  expect(data.bankTransactions).toHaveBeenLastCalledWith('bank1', { from: '2026-03-01', to: '2026-03-31' });
});

it('restores the payment register search and custom period after deletion', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.undoPayment.mockResolvedValue({});
  renderScreen(Harness, { route: '/payments/in' });
  await screen.findByTestId('payment-row');
  fireEvent.change(screen.getByTestId('payment-search'), { target: { value: 'RCPT-101' } });
  fireEvent.change(screen.getByTestId('report-period'), { target: { value: 'custom' } });
  const dates = Array.from(document.querySelectorAll('input[type="date"]'));
  fireEvent.change(dates[0], { target: { value: '2026-03-01' } });
  fireEvent.change(dates[1], { target: { value: '2026-03-31' } });
  fireEvent.click(await screen.findByTestId('payment-row'));
  fireEvent.click(await screen.findByTestId('payment-view-delete'));

  await screen.findByTestId('payment-row');
  expect(currentUrl()).toBe('/payments/in');
  expect(screen.getByTestId('payment-search').value).toBe('RCPT-101');
  expect(screen.getByTestId('report-period').value).toBe('custom');
  expect(Array.from(document.querySelectorAll('input[type="date"]')).map((input) => input.value)).toEqual(['2026-03-01', '2026-03-31']);
});

it('restores bill list search, period and amount filters after deletion', async () => {
  vi.spyOn(window, 'confirm').mockReturnValue(true);
  data.deleteInvoice.mockResolvedValue({});
  renderScreen(Harness, { route: '/accounting/sales' });
  await screen.findByTestId('invoice-row');
  fireEvent.change(screen.getByPlaceholderText(/Search invoice/i), { target: { value: 'INV-101' } });
  fireEvent.change(screen.getByTestId('invoice-period'), { target: { value: 'custom' } });
  fireEvent.change(screen.getByTestId('invoice-from'), { target: { value: '2026-03-01' } });
  fireEvent.change(screen.getByTestId('invoice-to'), { target: { value: '2026-03-31' } });
  fireEvent.change(screen.getByTestId('invoice-min'), { target: { value: '500' } });
  fireEvent.click(within(await screen.findByTestId('invoice-row')).getByRole('button', { name: 'View' }));
  fireEvent.click(await screen.findByTestId('inv-delete'));

  await screen.findByTestId('invoice-period');
  expect(currentUrl()).toBe('/accounting/sales');
  expect(screen.getByPlaceholderText(/Search invoice/i).value).toBe('INV-101');
  expect(screen.getByTestId('invoice-period').value).toBe('custom');
  expect(screen.getByTestId('invoice-from').value).toBe('2026-03-01');
  expect(screen.getByTestId('invoice-to').value).toBe('2026-03-31');
  expect(screen.getByTestId('invoice-min').value).toBe('500');
});
