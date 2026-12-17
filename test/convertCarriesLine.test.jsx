/**
 * Converting a quotation must hand over the WHOLE line.
 *
 * Reported from the shop: a quotation saved with a description came back
 * blank on the invoice. The cause was the form's seed mapping, which
 * spreads blankItem() and then re-states each field by hand — so a field
 * it forgets is not merely missing, it is actively blanked. Three were:
 *
 *   description  what prints under the item name (the reported bug)
 *   unit         pcs / sqft / kg
 *   extras       Transport, Installation and the rest
 *
 * `extras` is the one that mattered most and nobody had noticed. Those
 * rows carry an amount the server folds into the line's taxable value, so
 * losing them billed the customer LESS than the quotation they accepted.
 * That is why the money assertion below is here and not only the text one.
 *
 * The same mapping serves edit and duplicate, so all three were lost
 * every time an existing document was reopened, not only on convert.
 */
import { describe, it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, ref: (_d, p) => ({ path: p }),
  onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; }, authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const a = await vi.importActual('../src/services/api.js');
  return {
    ...a,
    accountingApi: {
      ...a.accountingApi,
      invoiceDefaults: vi.fn(async () => ({ prefix: 'MW-26-27-', number: '42', terms: '' })),
      parties: vi.fn(async () => ({ list: [] })),
      items: vi.fn(async () => ({ list: [] })),
      createInvoice: vi.fn(async () => ({ id: 'manual-bill', invoiceNo: 'MW-42' })),
      updateInvoice: vi.fn(async () => ({ id: 'manual-bill', invoiceNo: 'MW-42' })),
    },
  };
});

const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');
const { accountingApi } = await import('../src/services/api.js');

// What /offer/:id/convert-draft hands back for an accepted quotation.
const DRAFT = {
  type: 'invoice',
  clientName: 'The wings party',
  quotationId: 'q1',
  quotationNo: 'QT-26-27-009',
  gstRate: 18,
  items: [{
    name: 'WEDDING LOGO',
    description: 'Vinyl on sunboard, 4ft × 3ft, matte lamination',
    hsn: '4911',
    unit: 'Pcs',
    qty: 2,
    rate: 1500,
    extras: [
      { label: 'Transport', value: 'Nagpur site', amount: 400 },
      { label: 'Installation', value: '', amount: 600 },
    ],
  }],
};

const open = async () => {
  renderScreen(CreateInvoiceFlow, { props: { prefill: DRAFT, forceType: 'invoice', onClose: () => {}, onCreated: () => {} } });
  await waitFor(() => expect(screen.getByDisplayValue('WEDDING LOGO')).toBeTruthy());
};

describe('converting a quotation into an invoice', () => {
  it('brings the description across', async () => {
    await open();
    expect(screen.getByDisplayValue('Vinyl on sunboard, 4ft × 3ft, matte lamination')).toBeTruthy();
  });

  it('brings the unit across', async () => {
    await open();
    // A select, so read its value rather than a display label.
    expect(screen.getByTestId('line-unit').value).toBe('Pcs');
  });

  it('brings the extra charges across, with their money', async () => {
    await open();
    // Not just the labels — the amounts, which are what the customer pays.
    expect(screen.getByDisplayValue('Transport')).toBeTruthy();
    expect(screen.getByDisplayValue('Installation')).toBeTruthy();
    const amounts = screen.getAllByTestId('line-extra-amount').map((el) => el.value);
    expect(amounts).toEqual(['400', '600']);
  });

  it('prices the line at what the customer accepted, not less', async () => {
    await open();
    // 2 × 1500 = 3,000 of goods, plus 400 transport and 600 installation.
    // Dropping the extras quietly made this 3,000 and under-billed by 1,000.
    const line = screen.getByTestId('line-amount');
    expect(within(line).getByText(/4,000/)).toBeTruthy();
  });
});

describe('the new bill item grid', () => {
  it('uses manual quantity and area independently in the price and submits both', async () => {
    renderScreen(CreateInvoiceFlow, { props: { forceType: 'cash', onClose: () => {} } });
    fireEvent.change(await screen.findByPlaceholderText('Or type a new party name'), { target: { value: 'Test Client' } });
    fireEvent.change(screen.getByPlaceholderText('Item'), { target: { value: 'Flex banner' } });
    fireEvent.change(screen.getByPlaceholderText('Qty'), { target: { value: '3.5' } });
    fireEvent.change(screen.getByTestId('line-length'), { target: { value: '4' } });
    fireEvent.change(screen.getByTestId('line-width'), { target: { value: '8' } });
    fireEvent.change(screen.getByPlaceholderText('Price'), { target: { value: '120' } });
    const area = screen.getByTestId('line-area');
    expect(area.placeholder).toBe('112');
    fireEvent.change(area, { target: { value: '54.5' } });
    expect(screen.getByTestId('line-amount').textContent).toContain('₹420');
    fireEvent.change(screen.getByTestId('line-rate-on'), { target: { value: 'area' } });
    expect(screen.getByTestId('line-amount').textContent).toContain('₹6,540');
    fireEvent.click(screen.getByRole('button', { name: 'Save', exact: true }));
    await waitFor(() => expect(accountingApi.createInvoice).toHaveBeenCalledWith(expect.objectContaining({
      items: [expect.objectContaining({ qty: 3.5, areaOverride: 54.5, rateOn: 'area', rate: 120 })],
    })));
  });

  it('restores a saved manual area in Edit and clears it to return to the dimension calculation', async () => {
    renderScreen(CreateInvoiceFlow, { props: {
      invoice: {
        id: 'manual-bill', invoiceNo: 'MW-42', type: 'cash', clientName: 'Test Client',
        items: [{ name: 'Flex banner', length: 4, width: 8, qty: 2, area: 50, areaOverride: 50, rate: 10, rateOn: 'area' }],
      },
      onClose: () => {},
    } });
    const area = await screen.findByTestId('line-area');
    expect(area.value).toBe('50');
    expect(screen.getByTestId('line-amount').textContent).toContain('₹500');
    fireEvent.change(area, { target: { value: '' } });
    expect(area.placeholder).toBe('64');
    expect(screen.getByTestId('line-amount').textContent).toContain('₹640');
    fireEvent.click(screen.getByRole('button', { name: 'Save changes' }));
    await waitFor(() => expect(accountingApi.updateInvoice).toHaveBeenCalledWith('manual-bill', expect.objectContaining({
      items: [expect.objectContaining({ qty: 2, areaOverride: null, rateOn: 'area' })],
    })));
  });

  it('edits transport and installation in the Particular cell without a second item row', async () => {
    renderScreen(CreateInvoiceFlow, { props: { forceType: 'cash', onClose: () => {} } });
    const grid = await screen.findByRole('region', { name: 'Items / Services' });
    const table = within(grid).getByRole('table');
    expect([...table.tHead.rows[0].cells].map((cell) => cell.textContent)).toEqual([
      'Sr No.', 'Job Category', 'Particular', 'Length', 'Width', 'Qty', 'Area',
      'Unit', 'HSN Code', 'Rate', 'Amount', 'Discount ₹/%', '',
    ]);
    const item = within(table).getByPlaceholderText('Item');
    const particular = item.closest('td');
    fireEvent.click(within(particular).getByTestId('line-extra-add'));
    fireEvent.change(within(particular).getByTestId('line-extra-label'), { target: { value: 'Transport' } });
    fireEvent.change(within(particular).getByTestId('line-extra-amount'), { target: { value: '45' } });
    expect(table.tBodies[0].rows).toHaveLength(1);
    expect(within(particular).getByDisplayValue('Transport')).toBeTruthy();
    expect(within(table).getByTestId('line-amount').textContent).toContain('₹45');
    expect(within(table).getByTestId('lines-amount-total').cellIndex + 3)
      .toBe([...table.tHead.rows[0].cells].findIndex((cell) => cell.textContent === 'Amount'));
  });
});
