/**
 * Sales invoices: Cancel keeps the bill at ₹0, Delete removes it.
 *
 *   * a cancelled bill shows ₹0 with the original amount struck through — the
 *     whole point of cancelling instead of deleting
 *   * Cancel and Delete are offered only where the server accepts them (not
 *     once money has been received)
 *   * Delete goes through the accounting endpoint that unwinds the ledger, never
 *     a raw document delete
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, within, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const calls = { void: [], del: [], undone: [] };

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }), onValue: (_r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      voidInvoice: vi.fn(async (id) => { calls.void.push(id); return { status: 'void' }; }),
      deleteInvoice: vi.fn(async (id) => { calls.del.push(id); return { deleted: true }; }),
      invoicePayments: vi.fn(async () => [
        { id: 'p1', amount: 300, date: '2026-09-01', mode: 'Cash' },
        { id: 'p2', amount: 200, date: '2026-09-05', mode: 'Bank Transfer' },
      ]),
      undoPayment: vi.fn(async (id) => { calls.undone.push(id); return { deleted: true }; }),
    },
  };
});

const { accountingApi } = await import('../src/services/api.js');
const { InvoiceRow } = await import('../src/pages/accounting/SalesInvoicesPage.jsx');
const t = (k) => ({ voidInv: 'Cancel', del: 'Delete', void: 'Cancelled', edit: 'Edit', view: 'View' }[k] || k);

const LIVE = { id: 'i1', invoiceNo: 'INV-1', clientName: 'Sharma', status: 'unpaid', total: 1180, subtotal: 1000, taxTotal: 180, paidAmount: 0 };
const CANCELLED = { ...LIVE, id: 'i2', invoiceNo: 'INV-2', status: 'void', voided: true, voidedAt: '2026-09-20' };
const PART_PAID = { ...LIVE, id: 'i3', invoiceNo: 'INV-3', status: 'partial', paidAmount: 500 };

beforeEach(() => {
  calls.void.length = 0; calls.del.length = 0; calls.undone.length = 0;
  vi.spyOn(window, 'confirm').mockReturnValue(true);
});

describe('sales invoice row', () => {
  it('a cancelled bill is listed at ₹0, with what it was for', () => {
    renderScreen(InvoiceRow, { props: { inv: CANCELLED, t } });
    expect(screen.getByTestId('invoice-amount').textContent).toBe('₹0');
    expect(screen.getByText('₹1,180').tagName).toBe('S');
    expect(screen.queryByText('Cancel'), 'already cancelled').toBeNull();
    // Edit stays on the row, disabled and saying why. Removing it read as
    // "this build has no Edit" rather than "not on this bill".
    const edit = screen.getByTestId('invoice-edit');
    expect(edit.disabled).toBe(true);
    expect(edit.title).toMatch(/whyCancelled/);
    expect(screen.queryByText('Delete'), 'a cancelled bill can still be deleted').toBeTruthy();
  });

  it('a live bill shows its full amount and both actions', () => {
    renderScreen(InvoiceRow, { props: { inv: LIVE, t } });
    expect(screen.getByTestId('invoice-amount').textContent).toBe('₹1,180');
    expect(screen.queryByText('Cancel')).toBeTruthy();
    expect(screen.queryByText('Delete')).toBeTruthy();
  });

  it('a paid bill can still be worked on — the button clears its own way', async () => {
    // The server refuses all three while a receipt is allocated to the old
    // total, so the button undoes the receipts first rather than being
    // greyed out and leaving you to find the Payments panel.
    renderScreen(InvoiceRow, { props: { inv: PART_PAID, t } });
    for (const id of ['invoice-edit', 'invoice-void', 'invoice-delete']) {
      expect(screen.getByTestId(id).disabled, `${id} must be usable`).toBe(false);
    }
    expect(screen.getByTestId('undo-receipt'), 'and the panel is still reachable').toBeTruthy();
  });

  it('deleting a paid bill undoes its receipts first, then deletes', async () => {
    renderScreen(InvoiceRow, { props: { inv: PART_PAID, t } });
    fireEvent.click(screen.getByTestId('invoice-delete'));
    await waitFor(() => expect(calls.del).toEqual(['i3']));
    // Both of them, in order, each through the endpoint that reverses the
    // ledger — not a raw delete that would leave the entries behind.
    expect(calls.undone).toEqual(['p1', 'p2']);
  });

  it('says what it is about to undo, and stops if the answer is no', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(InvoiceRow, { props: { inv: PART_PAID, t } });
    fireEvent.click(screen.getByTestId('invoice-delete'));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    // 2 receipts, ₹500 between them — named before anything happens.
    const asked = ask.mock.calls[0][0];
    expect(asked).toContain('INV-3');
    expect(asked).toContain('2 receipts');
    expect(asked).toContain('₹500');
    expect(calls.undone, 'nothing undone on a no').toEqual([]);
    expect(calls.del, 'and nothing deleted').toEqual([]);
  });

  it('Cancel and Delete call the accounting endpoints', async () => {
    renderScreen(InvoiceRow, { props: { inv: LIVE, t } });
    fireEvent.click(screen.getByText('Cancel'));
    await waitFor(() => expect(calls.void).toEqual(['i1']));
    fireEvent.click(screen.getByText('Delete'));
    await waitFor(() => expect(calls.del).toEqual(['i1']));
  });

  it('nothing happens if the confirmation is declined', async () => {
    window.confirm.mockReturnValue(false);
    renderScreen(InvoiceRow, { props: { inv: LIVE, t } });
    fireEvent.click(screen.getByText('Delete'));
    fireEvent.click(screen.getByText('Cancel'));
    await new Promise((r) => setTimeout(r, 20));
    expect(calls.del).toEqual([]);
    expect(calls.void).toEqual([]);
  });
});

describe('printed invoice', () => {
  it('a cancelled invoice prints with a CANCELLED mark; a live one does not', async () => {
    const { default: InvoiceDocument } = await import('../src/components/common/InvoiceDocument.jsx');
    const { unmount } = renderScreen(InvoiceDocument, { props: { invoice: { ...CANCELLED, items: [] } } });
    expect(screen.queryAllByTestId('inv-cancelled').length).toBeGreaterThan(0);
    unmount();
    renderScreen(InvoiceDocument, { props: { invoice: { ...LIVE, items: [] } } });
    expect(screen.queryAllByTestId('inv-cancelled')).toHaveLength(0);
  });
});

/**
 * A receipt paid against several bills at once.
 *
 * MW-25-26-010 could not be deleted: the server said ₹10,195 had been
 * received, and the Payments panel showed nothing at all. The lookup
 * matched only `payments.invoiceId`, which is stamped only on a receipt
 * that settled exactly ONE bill — this one was part of a ₹1,07,222 receipt
 * covering nine. A dead end with no way out of it.
 *
 * It is found now, and because undoing it would unpay the other eight, the
 * screen says so before anything happens.
 */
describe('a bill paid as part of a batch', () => {
  const BATCH = {
    id: 'p9', amount: 107222, appliedHere: 10195, coversBills: 9,
    date: '2026-04-09', mode: 'Bank Transfer',
  };
  const PAID = { ...LIVE, id: 'i9', invoiceNo: 'MW-25-26-010', status: 'paid', total: 10195, paidAmount: 10195 };

  beforeEach(() => {
    accountingApi.invoicePayments.mockResolvedValue([BATCH]);
  });

  it('warns that the other bills go unpaid too, and names how many', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(InvoiceRow, { props: { inv: PAID, t } });
    fireEvent.click(screen.getByTestId('invoice-delete'));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    const asked = ask.mock.calls[0][0];
    expect(asked).toContain('₹1,07,222');
    expect(asked, 'the other eight').toContain('8 other bills');
    expect(asked).toMatch(/unpaid again/i);
    // And points at the thing that does not wreck eight other bills.
    expect(asked).toMatch(/credit note/i);
    expect(calls.undone, 'nothing undone on a no').toEqual([]);
  });

  it('a bill marked paid with no receipt at all is refused, not half-done', async () => {
    // paidAmount says money arrived and nothing can be found for it. The
    // server would refuse anyway; saying so here beats an error telling you
    // to remove a payment you cannot see.
    accountingApi.invoicePayments.mockResolvedValue([]);
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderScreen(InvoiceRow, { props: { inv: PAID, t } });
    fireEvent.click(screen.getByTestId('invoice-delete'));
    await waitFor(() => expect(accountingApi.invoicePayments).toHaveBeenCalled());
    expect(calls.del, 'the delete must not be attempted').toEqual([]);
  });
});
