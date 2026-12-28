/**
 * A quotation carries the customer's address and phone number: on the form, on
 * the page and PDF, and on the invoice made from it. Older quotations were
 * saved without them, so the party's saved details fill the gap.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const { sent } = vi.hoisted(() => ({ sent: [] }));
const PARTY = { id: 'c1', name: 'Asha Events', phone: '9812345678', address: '12 MG Road, Nagpur' };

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
      party: vi.fn(async () => ({ party: PARTY, summary: { outstanding: 0 } })),
      invoiceDefaults: vi.fn(async () => ({ prefix: 'QT-26-27-', number: '001', terms: '' })),
      parties: vi.fn(async () => ({ list: [] })),
      items: vi.fn(async () => ({ list: [] })),
      createInvoice: vi.fn(async (body) => { sent.push(body); return { id: 'n1', ...body }; }),
    },
  };
});

const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');
const { withPreviousBalance } = await import('../src/components/common/previousBalance.js');
const { accountingApi } = await import('../src/services/api.js');

const show = (props) => renderScreen(() => <CreateInvoiceFlow onClose={() => {}} onCreated={() => {}} {...props} />);
const line = [{ name: 'Flex banner', qty: 1, rate: 500 }];

beforeEach(() => { sent.length = 0; accountingApi.party.mockClear(); });

describe('the quotation form', () => {
  it('fills what the quotation is missing from the party', async () => {
    show({ forceType: 'quotation', prefill: { type: 'quotation', nonGst: false, clientId: 'c1', clientName: 'Asha Events', items: line } });
    await waitFor(() => expect(screen.getByTestId('quote-address').value).toBe('12 MG Road, Nagpur'));
    expect(screen.getByTestId('quote-phone').value).toBe('9812345678');
  });

  it('keeps an address typed for this quotation', async () => {
    show({ forceType: 'quotation', prefill: { type: 'quotation', nonGst: false, clientId: 'c1', clientName: 'Asha Events', clientAddress: 'Site office', items: line } });
    await waitFor(() => expect(screen.getByTestId('quote-phone').value).toBe('9812345678'));
    expect(screen.getByTestId('quote-address').value).toBe('Site office');
  });

  it('lets a new customer be typed in full', async () => {
    show({ forceType: 'quotation', prefill: { type: 'quotation', nonGst: false, items: line } });
    const name = await screen.findByPlaceholderText('Or type a new party name');
    fireEvent.change(name, { target: { value: 'N' } });
    fireEvent.change(screen.getByPlaceholderText('Or type a new party name'), { target: { value: 'New Shop' } });
    expect(screen.getByPlaceholderText('Or type a new party name').value).toBe('New Shop');
  });

  it('carries them onto the invoice made from an old quotation', async () => {
    show({ forceType: 'invoice', prefill: { type: 'invoice', quotationId: 'q1', clientId: 'c1', clientName: 'Asha Events', items: line } });
    await waitFor(() => expect(screen.getByText(/12 MG Road, Nagpur/)).toBeTruthy());
    expect(screen.getByText(/9812345678/)).toBeTruthy();
  });
});

describe('the printed quotation', () => {
  it('shows the party’s details when none were saved on it', async () => {
    const out = await withPreviousBalance({ type: 'quotation', clientId: 'c1', clientName: 'Asha Events' });
    expect(out).toMatchObject({ clientAddress: '12 MG Road, Nagpur', clientPhone: '9812345678' });
    expect(out.currentBalance).toBeUndefined();
  });

  it('is left alone when it already has them', async () => {
    const quote = { type: 'quotation', clientId: 'c1', clientAddress: 'A', clientPhone: '1' };
    expect(await withPreviousBalance(quote)).toBe(quote);
    expect(accountingApi.party).not.toHaveBeenCalled();
  });
});
