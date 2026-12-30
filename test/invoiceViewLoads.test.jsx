/** Opening one bill reads that bill, not every bill ever made. */
import { test, expect, vi, beforeEach } from 'vitest';
import { act, screen, fireEvent, waitFor } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const { watching } = vi.hoisted(() => ({ watching: [] }));
vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} }, authSocket: () => {},
  ref: (_db, path) => ({ path }),
  onValue: (r, cb, opts) => { const w = { path: r.path, opts, send: (v) => cb({ val: () => v }) }; watching.push(w); return () => watching.splice(watching.indexOf(w), 1); },
}));
const { default: InvoiceViewPage } = await import('../src/pages/InvoiceViewPage.jsx');
const bill = (n, more) => ({ type: 'cash', invoiceNo: `NG-${n}`, clientName: 'Sample', total: 900, subtotal: 900, status: 'unpaid', items: [{ name: `Board ${n}`, qty: 1, rate: 900, amount: 900 }], ...more });
const slim = ({ items, ...b }) => b;
const paths = () => watching.map((w) => w.path);
const send = (path, v) => act(async () => watching.find((w) => w.path === path).send(v));
beforeEach(() => { watching.length = 0; });

test('a linked bill is fetched alone and follows its own changes', async () => {
  renderScreen(InvoiceViewPage, { route: '/invoice-view?id=b1' });
  expect(paths()).toEqual(['mpw/invoices/b1']);
  expect(screen.getByTestId('inv-loading')).toBeTruthy();
  await send('mpw/invoices/b1', bill(1));
  await waitFor(() => expect(document.body.textContent).toContain('Board 1'));
  await send('mpw/invoices/b1', bill(1, { items: [{ name: 'Board new', qty: 1, rate: 900, amount: 900 }] }));
  await waitFor(() => expect(document.body.textContent).toContain('Board new'));
  expect(paths()).toEqual(['mpw/invoices/b1']);
});

test('a link to a deleted bill ends on the list', async () => {
  renderScreen(InvoiceViewPage, { route: '/invoice-view?id=gone' });
  await send('mpw/invoices/gone', null);
  await waitFor(() => expect(paths()).toContain('mpw/invoices'));
  await send('mpw/invoices', { b2: slim(bill(2)) });
  await waitFor(() => expect(document.body.textContent).toContain('NG-2'));
  expect(screen.queryByTestId('inv-loading')).toBeNull();
});

test('from the list, a bill is printed only once it is here whole, and Back returns to the list', async () => {
  renderScreen(InvoiceViewPage, { route: '/invoice-view' });
  const list = watching.find((w) => w.path === 'mpw/invoices');
  expect(list.opts.fields).not.toContain('items');
  await send('mpw/invoices', { b1: slim(bill(1)), b2: slim(bill(2)) });
  await waitFor(() => expect(paths()).toContain('mpw/invoices/b1'));
  expect(screen.getByTestId('inv-download-selected').disabled).toBe(true);
  await send('mpw/invoices/b1', bill(1));
  expect(screen.getByTestId('inv-download-selected').disabled).toBe(false);
  fireEvent.click(screen.getByText('NG-2'));
  await waitFor(() => expect(paths()).toEqual(['mpw/invoices/b2']));
  await send('mpw/invoices/b2', bill(2));
  await waitFor(() => expect(document.body.textContent).toContain('Board 2'));
  fireEvent.click(screen.getByTestId('inv-back'));
  await waitFor(() => expect(paths()).toContain('mpw/invoices'));
  expect(document.body.textContent).toContain('NG-1');
});
