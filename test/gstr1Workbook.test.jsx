import * as XLSX from 'xlsx';
import { it, expect, vi } from 'vitest';
import { screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen';
import { buildGstr1Workbook } from '../src/pages/reports/gstr1Workbook';
import { Gstr1Page } from '../src/pages/reports/GstRegisterPage';
import { accountingApi } from '../src/services/api';

const writeFile = vi.hoisted(() => vi.fn());
vi.mock('xlsx', async (original) => ({ ...await original(), writeFile }));

const line = (taxable, rate, interstate = false) => {
  const tax = taxable * rate / 100;
  return { taxable, rate, cgst: interstate ? 0 : tax / 2, sgst: interstate ? 0 : tax / 2, igst: interstate ? tax : 0, total: tax };
};
const doc = (number, overrides = {}) => {
  const taxLines = overrides.taxLines || [line(1000, 18)];
  return { id: number, invoiceNo: number, gstin: '27ABCDE1234F1Z5', partyName: 'Demo Buyer', stateCode: '27', stateName: 'Maharashtra', date: '2026-12-10',
    value: taxLines.reduce((total, tax) => total + tax.taxable + tax.total, 0), interState: false, taxLines,
    items: taxLines.map((tax) => ({ ...tax, hsn: '4911', unit: 'pcs', description: 'Print', qty: 1, value: tax.taxable + tax.total })), ...overrides };
};
const data = {
  from: '2026-12-01', to: '2026-12-31', company: { name: 'Demo Company', phone: '1000000000' },
  sales: [doc('INV-1', { taxLines: [line(1000, 18), line(200, 5)] }), doc('INV-2', { gstin: '', taxLines: [line(500, 18)] }),
    doc('INV-3', { gstin: '', interState: true, stateCode: '24', stateName: 'Gujarat', taxLines: [line(100000, 18, true)] }), doc('INV-4', { cancelled: true })],
  credits: [doc('CN-1', { gstin: '', originalValue: 590, taxLines: [line(100, 18)] })],
  debits: [doc('DN-1', { taxLines: [line(200, 18)] })],
};

it('writes the ten sheets and exact reference header layout with numeric report values', () => {
  const built = buildGstr1Workbook(XLSX, data);
  const wb = XLSX.read(XLSX.write(built, { type: 'array', bookType: 'xlsx' }), { type: 'array' });
  expect(wb.SheetNames).toEqual(['gstr1', 'b2b', 'b2cl', 'b2cs', 'cdnr', 'cdnur', 'exemp', 'hsn(b2b)', 'hsn(b2c)', 'docs']);
  expect(wb.Sheets.gstr1.A1.v).toBe('Demo Company');
  expect(wb.Sheets.gstr1.A13.v).toBe('Sales');
  expect(wb.Sheets.gstr1.E15.v).toBe('Invoice Number');
  expect(wb.Sheets.b2b.A4.v).toBe('GSTIN/UIN of Recipient');
  expect(wb.Sheets.b2b.D5.v).toBe('10-Dec-2026');
  expect(wb.Sheets.b2b.E3.v).toBe(1390);
  expect(wb.Sheets.b2b.C3.v).toBe(1);
  expect(wb.Sheets.b2b.L3.v).toBe(1200);
  expect(wb.Sheets.b2cl.C3.v).toBe(118000);
  expect(wb.Sheets.b2cs.E3.v).toBe(400);
  expect(wb.Sheets.cdnr.B3.v).toBe(1);
  expect(wb.Sheets.cdnur.B3.v).toBe(0);
  expect(wb.Sheets['hsn(b2b)'].G3.v).toBe(1400);
  expect(wb.Sheets['hsn(b2c)'].G3.v).toBe(100400);
  expect(wb.Sheets.docs.D3.v).toBe(6);
  expect(wb.Sheets.docs.E3.v).toBe(1);
  expect(wb.Sheets.docs.C5.v).toBe('INV-4');
});

it('downloads the full workbook for the selected period even while the credit-note tab has no rows', async () => {
  vi.spyOn(accountingApi, 'gstr1').mockResolvedValue({ rows: [], totals: { taxable: 0, tax: 0, value: 0 } });
  const load = vi.spyOn(accountingApi, 'gstr1Workbook').mockResolvedValue(data);
  renderScreen(Gstr1Page);
  fireEvent.click(screen.getByRole('button', { name: 'Sales Return / Credit Note' }));
  fireEvent.click(screen.getByTestId('report-excel'));
  await waitFor(() => expect(writeFile).toHaveBeenCalled());
  expect(load).toHaveBeenCalledWith(expect.objectContaining({ from: expect.any(String), to: expect.any(String) }));
  expect(writeFile.mock.calls[0][0].SheetNames).toHaveLength(10);
});
