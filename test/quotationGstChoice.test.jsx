/**
 * A quotation is a price put to a customer, and the shop puts both kinds.
 *
 * Some customers are quoted a GST price and claim the tax back; others are
 * quoted one flat all-in rate. The quotation form could only ever produce
 * the first, because `forceType="quotation"` went straight past the type
 * picker into a layout that assumed GST. A flat quote therefore went out
 * with CGST and SGST rows and an HSN summary, every figure in them zero —
 * eleven of the shop's thirteen quotations were that shape.
 *
 * So the form asks, and the answer is stored on the document rather than
 * re-derived, so a reprint draws it the way it was sent.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

vi.mock('../src/services/realtime.js', () => ({
  db: { __backend: 'test' }, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (r, cb) => { cb({ val: () => ({}) }); return () => {}; },
  authSocket: () => {},
}));

const created = [];
vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    dbApi: { ...actual.dbApi, update: vi.fn(async () => ({})), create: vi.fn(async () => ({})) },
    accountingApi: {
      ...actual.accountingApi,
      invoiceDefaults: vi.fn(async () => ({
        invoicePrefix: 'MPW', invoiceNumber: '001', terms: '', states: [],
        companyState: 'Maharashtra', invoiceRounding: 'nearest',
      })),
      partyAdvance: vi.fn(async () => ({ available: 0 })),
      createInvoice: vi.fn(async (b) => { created.push(b); return { id: 'q1', invoiceNo: 'QT-001', ...b }; }),
    },
    ordersApi: { ...actual.ordersApi, searchClients: vi.fn(async () => []) },
  };
});

const { default: CreateInvoiceFlow } = await import('../src/components/common/CreateInvoiceFlow.jsx');
const { deriveInvoiceView, isNonGstDoc, defaultCopyCount } = await import('../src/components/common/invoiceView.js');

const openQuotation = () =>
  renderScreen(CreateInvoiceFlow, { props: { forceType: 'quotation', onClose: () => {}, onCreated: () => {} } });

beforeEach(() => { created.length = 0; });

describe('raising a quotation', () => {
  it('asks which kind before showing the form', async () => {
    openQuotation();
    await waitFor(() => expect(screen.getByTestId('quote-gst-picker')).toBeTruthy());
    expect(screen.getByTestId('quote-with-gst')).toBeTruthy();
    expect(screen.getByTestId('quote-without-gst')).toBeTruthy();
    // The form is not up yet: the question comes first.
    expect(screen.queryAllByPlaceholderText('Item')).toHaveLength(0);
  });

  it('does not guess for you', async () => {
    /*
     * There is no sensible default. The shop does both, and silently
     * picking one is exactly the bug being fixed — it is what made every
     * flat quote come out as a GST document.
     */
    openQuotation();
    await waitFor(() => expect(screen.getByTestId('quote-gst-picker')).toBeTruthy());
    // Nothing has been sent, and no form is open, until the question is answered.
    expect(created).toHaveLength(0);
  });

  it('opens the form once the question is answered', async () => {
    openQuotation();
    await waitFor(() => expect(screen.getByTestId('quote-without-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('quote-without-gst'));
    await waitFor(() => expect(screen.getAllByPlaceholderText('Item').length).toBeGreaterThan(0));
    expect(screen.queryByTestId('quote-gst-picker')).toBeNull();
  });

  it('drops the GST fields when the quote is a flat one', async () => {
    openQuotation();
    await waitFor(() => expect(screen.getByTestId('quote-without-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('quote-without-gst'));
    await waitFor(() => expect(screen.getAllByPlaceholderText('Item').length).toBeGreaterThan(0));
    // Place of Supply is a GST field and has no business on a flat quote.
    expect(screen.queryByText('Place of Supply')).toBeNull();
  });

  it('keeps the GST fields when the quote carries tax', async () => {
    openQuotation();
    await waitFor(() => expect(screen.getByTestId('quote-with-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('quote-with-gst'));
    await waitFor(() => expect(screen.getAllByPlaceholderText('Item').length).toBeGreaterThan(0));
    expect(screen.getByText('Place of Supply')).toBeTruthy();
  });

  it('lets the answer be changed on the form', async () => {
    // Picking wrong should not mean throwing the whole form away.
    openQuotation();
    await waitFor(() => expect(screen.getByTestId('quote-with-gst')).toBeTruthy());
    fireEvent.click(screen.getByTestId('quote-with-gst'));
    await waitFor(() => expect(screen.getByTestId('quote-gst-mode')).toBeTruthy());
    expect(screen.getByText('Place of Supply')).toBeTruthy();
    fireEvent.change(screen.getByTestId('quote-gst-mode'), { target: { value: 'none' } });
    await waitFor(() => expect(screen.queryByText('Place of Supply')).toBeNull());
  });
});

describe('what the document remembers', () => {
  it('treats a quotation raised without GST as a non-GST document', () => {
    expect(isNonGstDoc({ type: 'quotation', nonGst: true })).toBe(true);
    expect(isNonGstDoc({ type: 'quotation' })).toBe(false);
    expect(isNonGstDoc({ type: 'cash' })).toBe(true);
  });

  it('will not let a tax invoice opt out of GST', () => {
    /*
     * A quotation is an offer and may be either kind. A tax invoice is a
     * statutory document; a flag on the request does not get to turn one
     * into a bill of supply.
     */
    expect(isNonGstDoc({ type: 'invoice', nonGst: true })).toBe(false);
  });

  it('heads a quotation as a quotation, never as a tax invoice', () => {
    // A customer who files a quote as a bill was misled by the heading.
    expect(deriveInvoiceView({ type: 'quotation', items: [] }).title).toBe('QUOTATION / ESTIMATE');
    expect(deriveInvoiceView({ type: 'quotation', nonGst: true, items: [] }).title).toBe('QUOTATION / ESTIMATE');
  });

  it('prints a flat quote the way a non-GST bill is printed', () => {
    const v = deriveInvoiceView({ type: 'quotation', nonGst: true, items: [] });
    expect(v.isCash).toBe(true);     // the non-GST sheet, no tax rows, no HSN summary
    const gst = deriveInvoiceView({ type: 'quotation', items: [] });
    expect(gst.isCash).toBe(false);
  });

  it('gives a flat quote one sheet rather than three', () => {
    // Three designated copies are a tax-invoice rule; nothing else needs them.
    expect(defaultCopyCount({ type: 'quotation', nonGst: true })).toBe(1);
    expect(defaultCopyCount({ type: 'quotation' })).toBe(3);
  });
});
