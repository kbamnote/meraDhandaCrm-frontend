/**
 * A return of work sold by area is worth its area, not its pieces: a 900
 * banner (50 sq ft at 18) used to be offered back at 18.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { lineForQty, lineGross } from '../src/utils/lineSize.js';

const bill = {
  id: 'i1', type: 'invoice', invoiceNo: 'INV-1', clientName: 'Sample Traders', date: '2026-12-30', status: 'unpaid', gstRate: 18,
  cgst: 81, sgst: 81, subtotal: 900, total: 1062, paidAmount: 0,
  items: [{ name: 'Flex', length: 10, width: 5, qty: 1, rate: 18, rateOn: 'area', area: 50, taxRate: 18 }],
};
const sent = [];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, authSocket: () => {},
  ref: (_db, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => (r.path === 'mpw/invoices' ? { i1: bill } : {}) }); return () => {}; },
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dbApi: { ...actual.dbApi, get: async () => bill },
    accountingApi: {
      ...actual.accountingApi,
      invoiceDefaults: async () => ({}),
      creditNoteReturnable: async () => ({ items: [{ index: 0, remainingQty: 1 }] }),
      creditNote: async (b) => { sent.push(b); return { id: 'n', creditNo: 'SRN-1' }; },
    },
  };
});
const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');

beforeEach(() => { sent.length = 0; });

describe('part of a line', () => {
  it('takes its share of an area typed whole, and leaves L x W to work itself out', () => {
    expect(lineGross(lineForQty({ qty: 4, area: 200, rate: 18, rateOn: 'area' }, 1))).toBe(900);
    expect(lineGross(lineForQty({ qty: 4, length: 10, width: 5, area: 200, rate: 18, rateOn: 'area' }, 1))).toBe(900);
    expect(lineGross(lineForQty({ qty: 100, rate: 2 }, 40))).toBe(80);
  });
});

describe('the sales return form', () => {
  it('offers the billed amount back and sends the size with it', async () => {
    renderScreen(CreateInvoiceFlow, { props: { forceType: 'sales_return', onClose: () => {} } });
    const pick = await waitFor(() => {
      const s = [...document.querySelectorAll('select')].find((x) => [...x.options].some((o) => o.value === 'i1'));
      expect(s).toBeTruthy(); return s;
    });
    fireEvent.change(pick, { target: { value: 'i1' } });
    await waitFor(() => expect(Number(screen.getAllByTestId('line-amount-input')[0].value)).toBe(900));
    fireEvent.click(screen.getAllByRole('button').find((b) => /^(save|create|confirm)/i.test(b.textContent.trim())));
    await waitFor(() => expect(sent).toHaveLength(1));
    expect(sent[0].items[0]).toMatchObject({ qty: 1, rate: 18, length: 10, width: 5, area: 50, rateOn: 'area' });
  });
});
