/** A GST bill shows the party's GST number, and lets one be typed when none is saved. */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

vi.mock('../src/services/realtime.js', () => ({
  db: { __backend: 'test' }, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (_ref, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

const saved = [];
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      invoiceDefaults: vi.fn(async () => ({
        invoicePrefix: 'MPW', invoiceNumber: '001', terms: '', companyState: 'Maharashtra', invoiceRounding: 'nearest',
        states: [{ code: '27', name: 'Maharashtra' }, { code: '29', name: 'Karnataka' }],
      })),
      partyAdvance: vi.fn(async () => ({ available: 0 })),
      createInvoice: vi.fn(async (b) => { saved.push(b); return { id: 'i1', invoiceNo: 'MPW-001', ...b }; }),
    },
    ordersApi: { ...actual.ordersApi, searchClients: vi.fn(async () => []) },
  };
});

const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');

const open = (party, forceType = 'invoice') => renderScreen(CreateInvoiceFlow, {
  props: { party: { id: 'c30', type: 'client', name: 'A.D Event', phone: '9021551746', ...party }, forceType, onClose: () => {}, onCreated: () => {} },
});
const box = () => screen.findByLabelText('Party GST No. (GSTIN)');

beforeEach(() => { saved.length = 0; });

describe("the party's GST number on a bill", () => {
  it('fills in from the party', async () => {
    open({ gstNo: '27AAACR5055K1Z7' });
    expect((await box()).value).toBe('27AAACR5055K1Z7');
    expect(screen.queryByRole('alert')).toBeNull();
  });

  it('can be typed when the party has none, and is saved on the bill', async () => {
    open({ gstNo: '' });
    const input = await box();
    expect(input.value).toBe('');
    fireEvent.change(input, { target: { value: '29aaacr5055k1z3' } });
    expect(input.value).toBe('29AAACR5055K1Z3');
    await waitFor(() => expect(screen.getByText(/Auto \(from GSTIN\) — Karnataka/)).toBeTruthy());
    fireEvent.change(screen.getByPlaceholderText('Item'), { target: { value: 'Flex' } });
    fireEvent.change(screen.getByPlaceholderText('Price'), { target: { value: '100' } });
    fireEvent.click(screen.getAllByRole('button', { name: 'Save' })[0]);
    await waitFor(() => expect(saved).toHaveLength(1));
    expect(saved[0].gstNo).toBe('29AAACR5055K1Z3');
  });

  it('says so when the number is not complete', async () => {
    open({ gstNo: '' });
    fireEvent.change(await box(), { target: { value: '27AAAC' } });
    expect(screen.getByRole('alert').textContent).toMatch(/not complete/);
  });

  it('is not asked for on a bill without GST', async () => {
    open({ gstNo: '' }, 'cash');
    await screen.findByPlaceholderText('Item');
    expect(screen.queryByLabelText('Party GST No. (GSTIN)')).toBeNull();
  });
});
