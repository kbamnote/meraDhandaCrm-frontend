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
import { screen, waitFor, within } from '@testing-library/react';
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
    },
  };
});

const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');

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
