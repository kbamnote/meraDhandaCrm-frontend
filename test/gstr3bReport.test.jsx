import * as XLSX from 'xlsx';
import { it, expect, vi } from 'vitest';
import { fireEvent, screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen';
import Gstr3bPage from '../src/pages/reports/Gstr3bPage';
import { accountingApi } from '../src/services/api';

const writeFile = vi.hoisted(() => vi.fn());
vi.mock('xlsx', async (original) => ({ ...await original(), writeFile }));

it('displays and exports all GSTR-3B sections without turning unrecorded classifications into zero', async () => {
  const outward = { taxable: 1200, igst: 0, cgst: 108, sgst: 108, cess: 0 };
  const itc = { taxable: 500, igst: 0, cgst: 45, sgst: 45, cess: 0 };
  vi.spyOn(accountingApi, 'gstr3b').mockResolvedValue({
    from: '2026-11-01', to: '2026-11-30', outward, itc,
    interStateUnregistered: [{ placeOfSupply: 'Gujarat', taxable: 200, igst: 36 }],
  });

  renderScreen(Gstr3bPage);
  await screen.findByText('Gujarat');
  const pos = within(screen.getByTestId('gstr3b-pos-row')).getAllByRole('cell');
  expect(pos.map((cell) => cell.textContent)).toEqual(['Gujarat', '200.00', '36.00', '—', '—', '—', '—']);
  expect(screen.getByText('Supplies to composition taxable persons')).toBeTruthy();
  expect(screen.getByText('Supplies to UIN holders')).toBeTruthy();
  expect(screen.getByText(/Import of goods/)).toBeTruthy();
  expect(screen.getByText(/Section 17\(5\)/)).toBeTruthy();
  expect(screen.getByText(/Net ITC available/)).toBeTruthy();
  expect(screen.getByText(/Non-GST inward supplies/)).toBeTruthy();

  fireEvent.click(screen.getByTestId('report-excel'));
  await waitFor(() => expect(writeFile).toHaveBeenCalled());
  const workbook = writeFile.mock.calls[0][0];
  const exported = XLSX.utils.sheet_to_json(workbook.Sheets.Report, { header: 1 });
  expect(exported.find((row) => row[0] === '3.1(a)')[2]).toBe(1200);
  expect(exported.find((row) => row[0] === '3.1(b)')[2]).toBe('Not recorded');
  expect(exported.filter((row) => row[0] === '3.2')).toHaveLength(3);
  expect(exported.find((row) => row[0] === '4(A)(5)')[4]).toBe(45);
  expect(exported.find((row) => row[0] === '4(C)')[3]).toBe('Not recorded');
  expect(exported.find((row) => row[0] === '5(b)')[7]).toBe('Not recorded');
});
