import { fireEvent, screen, waitFor } from '@testing-library/react';
import { expect, it, vi } from 'vitest';
import fs from 'node:fs';
import { renderScreen, OWNER } from './renderScreen';
import { LedgerTab } from '../src/pages/accounting/PartiesPage';
import { accountingApi } from '../src/services/api';
import { buildPartyLedgerPdf } from '../src/components/common/partyLedgerPdf';

const downloaded = vi.hoisted(() => []);
vi.mock('../src/components/common/pdfMakeLoader', () => ({
  loadPdfMake: async () => ({ createPdf: (definition) => ({ download: (name) => downloaded.push({ definition, name }) }) }),
}));

const party = { id: 'customer', type: 'client', name: 'Example Customer', billingAddress: 'Mill Road, Nagpur, Maharashtra', phone: '9000000000' };
const company = { name: 'Example Print Company', address: 'Workshop Road, Nagpur, Maharashtra', phone: '9111111111', gstNo: '27ABCDE1234F1Z5' };
const logo = 'data:image/png;base64,' + fs.readFileSync('public/logo.png').toString('base64');
const feed = [
  { id: 'pay', collectionName: 'payments', docType: 'payment_in', label: 'Payment In', number: 'PAY/26-27/279', date: '2026-07-27', amount: 8400, mode: 'Cheque', reference: 'BB/CHQ DEP/00015/27-07-2026/EXAMPLE', bankLabel: 'IDFB 6206' },
  { id: 'inv', collectionName: 'invoices', docType: 'invoice', label: 'Sales Invoice', number: 'INV/26-27/73', date: '2026-07-30', amount: 12000, unpaid: 3600, status: 'Partial Paid' },
  { id: 'quote', collectionName: 'invoices', docType: 'quotation', label: 'Quotation', number: 'QT-EXAMPLE', date: '2026-07-31', amount: 5000, countsToBalance: false },
];

it('downloads the branded statement through the actual ledger PDF action', async () => {
  vi.spyOn(accountingApi, 'invoiceDefaults').mockResolvedValue({ company });
  const auth = { ...OWNER, tenant: { ...OWNER.tenant, settings: { branding: { logo } } } };
  renderScreen(LedgerTab, { auth, route: '/accounting/parties?party=customer&tab=ledger&ledgerRange=custom&ledgerFrom=2026-07-01&ledgerTo=2026-07-31',
    props: { party, partyDetails: party, feed, openingBalance: 0, t: (key) => key } });
  fireEvent.click(screen.getByRole('button', { name: 'Download PDF' }));
  await waitFor(() => expect(downloaded.length).toBe(1));
  const { definition, name } = downloaded[0];
  expect(name).toBe('statement-Example-Customer.pdf');
  expect(definition.content[1].columns[0].columns[0].image).toBe(logo);
  const json = JSON.stringify(definition);
  expect(json).toContain('Example Print Company');
  expect(json).toContain('Mill Road');
  expect(json).toContain('01-07-2026 - 31-07-2026');
  expect(json).toContain('IDFB 6206');
  expect(json).toContain('Partially Paid');
  expect(json).not.toContain('QT-EXAMPLE');
  expect(json).not.toContain('Quotation');
  const body = definition.content[3].table.body;
  expect(body[0].map((cell) => cell.text)).toEqual(['Date', 'Voucher', 'Sr No', 'Payment Mode', 'Credit', 'Debit', 'Balance', 'Due Date (overdue by)']);
  expect(body[2][4].text).toBe('8,400.00');
  expect(body[3][6].text).toBe('3,600.00');
  expect(body.at(-1)[4].text).toBe('8,400.00');
  expect(body.at(-1)[5].text).toBe('12,000.00');
});

async function renderPdf(definition) {
  const fonts = (await import('pdfmake/build/vfs_fonts')).default;
  const { default: PdfPrinter } = await import('pdfmake/src/printer.js');
  const font = (file) => Buffer.from(fonts[file], 'base64');
  const printer = new PdfPrinter({ Roboto: { normal: font('Roboto-Regular.ttf'), bold: font('Roboto-Medium.ttf'),
    italics: font('Roboto-Italic.ttf'), bolditalics: font('Roboto-MediumItalic.ttf') } });
  const pdf = printer.createPdfKitDocument(definition);
  const chunks = [];
  return new Promise((resolve, reject) => {
    pdf.on('data', (chunk) => chunks.push(chunk));
    pdf.on('end', () => resolve(Buffer.concat(chunks)));
    pdf.on('error', reject);
    pdf.end();
  });
}

it('renders a one-page statement and paginates a longer ledger through the real PDF engine', async () => {
  const rows = [
    { ...feed[0], displayDate: '27 Jul 2026', debit: 0, credit: 8400, balance: -8400 },
    { ...feed[1], displayDate: '30 Jul 2026', debit: 12000, credit: 0, balance: 3600 },
  ];
  const input = { company, party, logo, from: '2025-12-20', to: '2026-12-19', opening: 0, closing: 3600,
    totals: { receivable: 3600, overdue: 0, invoiced: 12000, received: 8400 }, rows };
  const pdf = await renderPdf(buildPartyLedgerPdf(input));
  expect(pdf.subarray(0, 5).toString()).toBe('%PDF-');
  expect(pdf.toString('latin1').match(/\/Count (\d+)/)?.[1]).toBe('1');
  if (process.env.PARTY_LEDGER_PDF_PREVIEW) fs.writeFileSync(process.env.PARTY_LEDGER_PDF_PREVIEW, pdf);

  const longPdf = await renderPdf(buildPartyLedgerPdf({ ...input, rows: Array.from({ length: 45 }, (_, index) => ({ ...rows[index % 2], number: `REF-${index}` })) }));
  expect(Number(longPdf.toString('latin1').match(/\/Count (\d+)/)?.[1])).toBeGreaterThan(1);
}, 60000);
