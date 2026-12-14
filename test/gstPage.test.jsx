/** The GST page after the filing-focused rework (#18). */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen, OWNER } from './renderScreen';
import GstPage from '../src/pages/accounting/GstPage';
import { accountingApi, ledgerApi } from '../src/services/api';

const ROWS = [
  { invoiceNo: 'A-1', date: '2026-12-02', clientName: 'Alpha Traders', gstNo: '27AAA0000A1Z5', taxable: 1000, cgst: 90, sgst: 90, igst: 0, total: 1180 },
  { invoiceNo: 'A-2', date: '2026-12-05', clientName: 'Beta Walk-in', gstNo: '', taxable: 2000, cgst: 50, sgst: 50, igst: 0, total: 2100 },
  { invoiceNo: 'A-3', date: '2026-12-09', clientName: 'Gamma Exports', gstNo: '29BBB1111B2Z6', taxable: 5000, cgst: 0, sgst: 0, igst: 900, total: 5900 },
];
const REPORT = {
  rows: ROWS,
  summary: { taxable: 8000, cgst: 140, sgst: 140, igst: 900, total: 9180, count: 3 },
};

beforeEach(() => {
  vi.restoreAllMocks();
  vi.spyOn(ledgerApi, 'accounts').mockResolvedValue([]);
});

describe('the GST page', () => {
  it('opens on a real period instead of a blank all-time range', async () => {
    const rep = vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(rep).toHaveBeenCalled());
    const { from, to } = rep.mock.calls[0][0];
    // A GST page opened with no dates reports everything ever, which is
    // never what somebody filing a return wants.
    expect(from).toBeTruthy();
    expect(to).toBeTruthy();
    expect(from.slice(0, 7)).toBe(to.slice(0, 7));
  });

  it('re-runs with the right range when a preset is picked', async () => {
    const rep = vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('preset-last_month'));
    fireEvent.click(screen.getByTestId('preset-last_month'));
    await waitFor(() => expect(rep).toHaveBeenCalledTimes(2));
    const { from, to } = rep.mock.calls[1][0];
    expect(from.endsWith('-01')).toBe(true);
    expect(to >= from).toBe(true);
  });

  it('works out the tax rate from the tax actually charged', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(3));
    // 90+90 on 1000 is 18%; 50+50 on 2000 is 5%; 900 IGST on 5000 is 18%.
    fireEvent.change(screen.getByTestId('gst-rate'), { target: { value: '5' } });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(1));
    expect(screen.getByTestId('gst-row').textContent).toMatch(/Beta Walk-in/);
  });

  it('separates B2B from B2C by whether a GSTIN is present', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(3));
    fireEvent.change(screen.getByTestId('gst-kind'), { target: { value: 'b2c' } });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(1));
    fireEvent.change(screen.getByTestId('gst-kind'), { target: { value: 'b2b' } });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(2));
  });

  it('searches invoice number, customer and GSTIN', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(3));
    fireEvent.change(screen.getByTestId('gst-search'), { target: { value: 'gamma' } });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(1));
    fireEvent.change(screen.getByTestId('gst-search'), { target: { value: '29BBB' } });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(1));
  });

  it('totals the rows ON SCREEN, not the unfiltered report', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('total-taxable'));
    // Everything: 1000 + 2000 + 5000.
    expect(screen.getByTestId('total-taxable').textContent).toMatch(/8,000/);
    fireEvent.change(screen.getByTestId('gst-kind'), { target: { value: 'b2c' } });
    // A total that ignored the filter would still say 8,000 and be trusted.
    await waitFor(() => expect(screen.getByTestId('total-taxable').textContent).toMatch(/2,000/));
  });

  it('says how many rows the filter is hiding', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('row-count').textContent).toMatch(/3.*3/));
    fireEvent.change(screen.getByTestId('gst-kind'), { target: { value: 'b2c' } });
    await waitFor(() => expect(screen.getByTestId('row-count').textContent).toMatch(/1.*3/));
  });

  it('sorts a column both ways', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(3));
    fireEvent.click(screen.getByTestId('sort-total'));
    let first = screen.getAllByTestId('gst-row')[0].textContent;
    expect(first).toMatch(/A-1/);        // 1180, smallest
    fireEvent.click(screen.getByTestId('sort-total'));
    first = screen.getAllByTestId('gst-row')[0].textContent;
    expect(first).toMatch(/A-3/);        // 5900, largest
  });

  it('offers a way back when the report fails to load', async () => {
    const rep = vi.spyOn(accountingApi, 'gstReport').mockRejectedValue(new Error('down'));
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getByTestId('gst-failed')).toBeTruthy());
    rep.mockResolvedValue(REPORT);
    fireEvent.click(screen.getByText(/Try again/));
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(3));
  });

  it('shows which period the figures cover', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => screen.getByTestId('period-caption'));
    // The caption is what stops a printed sheet being undated.
    const cap = screen.getByTestId('period-caption').textContent;
    expect(cap).toMatch(/\d{4}-\d{2}-\d{2}.*\d{4}-\d{2}-\d{2}/);
  });

  it('keeps the export in step with the filter', async () => {
    vi.spyOn(accountingApi, 'gstReport').mockResolvedValue(REPORT);
    renderScreen(GstPage, { auth: OWNER });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(3));
    fireEvent.change(screen.getByTestId('gst-kind'), { target: { value: 'b2b' } });
    await waitFor(() => expect(screen.getAllByTestId('gst-row').length).toBe(2));
    // Exporting more rows than are on screen is the bug this guards.
    expect(screen.getByTestId('row-count').textContent).toMatch(/2/);
    expect(screen.getByTestId('totals-label').textContent).toMatch(/\(2\)/);
  });
});
