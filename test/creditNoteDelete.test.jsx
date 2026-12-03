/**
 * Undoing a credit note.
 *
 * A credit note is itself a correction, and a correction can be wrong: the
 * wrong invoice, the wrong figure, or one raised twice. There was no way
 * back, so the only remedy was a debit note cancelling it out — which
 * leaves two wrong documents on the customer's statement instead of none.
 *
 * The customer owes the amount again the moment it goes, so the question
 * names the note, the amount and the invoice before anything happens.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const deleted = [];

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
      creditNotes: async () => [
        { id: 'c1', creditNo: 'CRN-26-27-001', date: '2026-10-02', invoiceId: 'i1', invoiceNo: 'MW-26-27-12', clientName: 'Sharma', total: 1180, reason: 'Goods returned' },
        { id: 'c2', creditNo: 'CRN-26-27-002', date: '2026-10-05', invoiceId: 'i2', invoiceNo: 'MW-26-27-19', clientName: 'Verma', total: 500, reason: null },
      ],
      gstReport: async () => ({ rows: [] }),
      ledger: async () => [],
      deleteCreditNote: vi.fn(async (id) => { deleted.push(id); return { deleted: true, id }; }),
    },
  };
});

const { default: CreditNotesPage } = await import('../src/pages/accounting/CreditNotesPage.jsx');

const rowFor = (no) => screen.getByText(no).closest('tr');

beforeEach(() => { deleted.length = 0; });

describe('the credit notes list', () => {
  it('offers Delete on every note', async () => {
    renderScreen(CreditNotesPage);
    await waitFor(() => expect(screen.getAllByTestId('cn-delete')).toHaveLength(2));
  });

  it('names the note, the amount and the invoice before doing anything', async () => {
    const ask = vi.spyOn(window, 'confirm').mockReturnValue(false);
    renderScreen(CreditNotesPage);
    await waitFor(() => expect(screen.getAllByTestId('cn-delete').length).toBeGreaterThan(0));
    fireEvent.click(within(rowFor('CRN-26-27-001')).getByTestId('cn-delete'));
    await waitFor(() => expect(ask).toHaveBeenCalled());
    const asked = ask.mock.calls[0][0];
    expect(asked).toContain('CRN-26-27-001');
    expect(asked).toContain('₹1,180');
    expect(asked).toContain('MW-26-27-12');
    // Answered no, so nothing went.
    expect(deleted).toEqual([]);
  });

  it('deletes the one that was asked for, and no other', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderScreen(CreditNotesPage);
    await waitFor(() => expect(screen.getAllByTestId('cn-delete').length).toBeGreaterThan(0));
    fireEvent.click(within(rowFor('CRN-26-27-002')).getByTestId('cn-delete'));
    await waitFor(() => expect(deleted).toEqual(['c2']));
  });

  it('takes the row off the list without waiting for a reload', async () => {
    vi.spyOn(window, 'confirm').mockReturnValue(true);
    renderScreen(CreditNotesPage);
    await waitFor(() => expect(screen.getAllByTestId('cn-delete')).toHaveLength(2));
    fireEvent.click(within(rowFor('CRN-26-27-001')).getByTestId('cn-delete'));
    await waitFor(() => expect(screen.queryByText('CRN-26-27-001')).toBeNull());
    expect(screen.getByText('CRN-26-27-002'), 'the other one stays').toBeTruthy();
  });
});
