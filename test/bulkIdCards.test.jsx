import fs from 'node:fs';
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { PDFDocument } from 'pdf-lib';
import BulkIdCards from '../src/components/employee/BulkIdCards';
import { idCardsPdf } from '../src/components/employee/idCardArt';

const m = vi.hoisted(() => ({ download: vi.fn() }));
vi.mock('../src/components/employee/idCardArt', async (load) => ({ ...(await load()), downloadIdCards: m.download }));
const PNG = Buffer.from('iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==', 'base64');
const person = (id, name, department, photo = `https://files.test/${id}.png`, more = {}) => ({ id, name, department, customRole: 'Designer', employeeId: `MRPW ${id}`, idCard: { blood: 'B+', photo }, ...more });
const staff = [person('1', 'Asha Rao', 'Design'), person('2', 'Ravi Shah', 'Print'), person('3', 'No Photo', 'Print', ''), person('4', 'आशा', 'Design'), person('5', 'Mina Das', 'Print', undefined, { idCard: { blood: '', photo: 'https://files.test/5.png' } })];
const names = () => m.download.mock.calls.at(-1)[0].map((d) => d.name);
beforeEach(() => { m.download.mockReset().mockResolvedValue([]); });
afterEach(() => vi.unstubAllGlobals());
const open = () => { render(<BulkIdCards staff={staff} />); fireEvent.click(screen.getByRole('button', { name: 'Download ID cards' })); };

it('downloads only the people ticked', async () => {
  open();
  expect(screen.getByRole('button', { name: /Download selected/ }).disabled).toBe(true);
  fireEvent.click(screen.getByLabelText('Ravi Shah'));
  fireEvent.change(screen.getByLabelText('Date of expire'), { target: { value: '2030' } });
  fireEvent.click(screen.getByRole('button', { name: 'Download selected (1)' }));
  await waitFor(() => expect(m.download).toHaveBeenCalled());
  expect(names()).toEqual(['Ravi Shah']);
  expect(m.download.mock.calls[0][0][0]).toMatchObject({ designation: 'Designer', employeeNo: 'MRPW 2', blood: 'B+', expire: '2030', photo: 'https://files.test/2.png' });
});

it('downloads everybody ready, leaving out and explaining those who are not', async () => {
  open();
  expect(screen.getByLabelText('No Photo').disabled).toBe(true); expect(screen.getByText('ID card photo not added')).toBeTruthy();
  expect(screen.getByLabelText('आशा').disabled).toBe(true); expect(screen.getByText('Will print without: Blood group')).toBeTruthy();
  fireEvent.click(screen.getByRole('button', { name: 'Download all (3)' }));
  await waitFor(() => expect(m.download).toHaveBeenCalled());
  expect(names()).toEqual(['Asha Rao', 'Ravi Shah', 'Mina Das']);
});

it('select all follows the department, and keeps earlier ticks', async () => {
  open();
  fireEvent.click(screen.getByLabelText('Asha Rao'));
  fireEvent.change(screen.getByLabelText('Department'), { target: { value: 'Print' } });
  fireEvent.click(screen.getByLabelText('Select all'));
  fireEvent.click(screen.getByRole('button', { name: 'Download selected (3)' }));
  await waitFor(() => expect(names()).toEqual(['Asha Rao', 'Ravi Shah', 'Mina Das']));
});

it('names anybody whose photo would not load', async () => {
  m.download.mockResolvedValue(['Ravi Shah']); open();
  fireEvent.click(screen.getByRole('button', { name: /Download all/ }));
  expect((await screen.findByRole('alert')).textContent).toMatch(/without Ravi Shah/);
});

it('puts two pages per person in one PDF and skips a broken photo', async () => {
  vi.stubGlobal('fetch', async (url) => (url.includes('bad') ? { ok: false } : { ok: true, arrayBuffer: async () => Uint8Array.from(url.startsWith('http') ? PNG : fs.readFileSync(`public${url}`)).buffer }));
  const d = (name, photo) => ({ name, designation: 'Designer', employeeNo: '1', blood: 'B+', issue: '2027', expire: '2028', photo });
  const seen = [];
  const { file, failed } = await idCardsPdf([d('A', 'https://x/a.png'), d('B', 'https://x/bad.png'), d('C', 'https://x/c.png')], (n) => seen.push(n));
  expect((await PDFDocument.load(file)).getPageCount()).toBe(4);
  expect(failed).toEqual(['B']); expect(seen).toEqual([1, 2, 3]);
  await expect(idCardsPdf([d('B', 'https://x/bad.png')])).rejects.toThrow();
}, 20000);
