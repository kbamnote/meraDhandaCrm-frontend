import { toDataUrl } from './invoicePdf';

const INK = '#252525';
const LINE = '#c7c7c7';
const money = (amount) => (Number(amount) || 0).toLocaleString('en-IN', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
const number = (amount) => ({ text: amount === null ? '' : money(amount), alignment: 'right' });
const border = { hLineWidth: () => 0.5, vLineWidth: () => 0.5, hLineColor: () => LINE, vLineColor: () => LINE,
  paddingLeft: () => 4, paddingRight: () => 4, paddingTop: () => 4, paddingBottom: () => 4 };

function contactDetails(person) {
  const details = [];
  if (person.phone) details.push({ text: 'Phone No: ', bold: true }, String(person.phone));
  if (person.gstNo) details.push({ text: `${details.length ? '   ' : ''}GSTIN: `, bold: true }, String(person.gstNo));
  return details.length ? { text: details, fontSize: 8 } : { text: '' };
}

function dateLabel(date) {
  return date ? String(date).split('-').reverse().join('-') : '';
}

function statementPeriod(from, to) {
  if (from && to) return `${dateLabel(from)} - ${dateLabel(to)}`;
  if (from) return `From ${dateLabel(from)}`;
  if (to) return `Up to ${dateLabel(to)}`;
  return 'All Time';
}

function entryStatus(row) {
  const due = row.dueText && row.dueText !== '-' ? row.dueText : '';
  if (row.isPaid) return { text: 'Paid', color: '#258043' };
  if (/partial/i.test(String(row.status || ''))) {
    return { text: ['Partially Paid', ...(due ? [`\n${due}`] : [])], color: '#b45309' };
  }
  return { text: due || (row.status === 'Cancelled' ? 'Cancelled' : ''), color: row.overdueBy > 0 ? '#b91c1c' : INK };
}

/** Use the same running balances and amounts the ledger has already computed. */
export function buildPartyLedgerPdf({ company, party, from, to, opening, closing, totals, rows, logo }) {
  const isClient = party.type !== 'vendor';
  const companyText = [
    { text: company.name || '', fontSize: 12, bold: true, margin: [0, 0, 0, 2] },
    { text: company.address || '' },
    contactDetails(company),
  ];
  const companyHeader = logo ? { columns: [{ image: logo, fit: [60, 30], width: 60, margin: [0, 14, 0, 0] }, { stack: companyText }], columnGap: 5 }
    : { stack: companyText };

  const amountSummary = (label, value) => ({ text: [label, { text: `₹${money(value)}`, bold: true }] });
  const summary = {
    table: { widths: ['*'], body: [
      [{ text: [{ text: 'Date: ', bold: true }, statementPeriod(from, to)] }],
      [{ stack: [amountSummary(isClient ? 'Total Receivable Amount: ' : 'Total Payable Amount: ', isClient ? totals.receivable : totals.payable),
        amountSummary('Overdue Amount: ', totals.overdue)], margin: [0, 1, 0, 1] }],
      [{ stack: [amountSummary(isClient ? 'Total Sales Amount: ' : 'Total Purchase Amount: ', isClient ? totals.invoiced : totals.purchased),
        amountSummary(isClient ? 'Total Received Amount: ' : 'Total Paid Amount: ', isClient ? totals.received : totals.paidOut)], margin: [0, 1, 0, 1] }],
    ] },
    layout: { ...border, paddingLeft: () => 6, paddingRight: () => 6 },
  };

  const openingRow = ['', 'Opening Balance', '', '', number(opening < 0 ? -opening : null), number(opening >= 0 ? opening : null), '', number(opening), ''];
  const closingRow = ['', 'Closing Balance', '', '', number(closing < 0 ? -closing : null), number(closing >= 0 ? closing : null), '', number(closing), ''];
  const detailRows = rows.map((row) => {
    const voucher = [{ text: row.label || '' }];
    if (row.reference) voucher.push({ text: row.reference, fontSize: 7.5 });
    const originalNo = row.origNo && row.origNo !== '-' && row.origNo !== row.number ? row.origNo : '';
    if (originalNo) voucher.push({ text: `Original: ${originalNo}`, fontSize: 7.5 });
    const mode = row.mode || '';
    const bank = row.bankLabel && !mode.includes(row.bankLabel) ? `\n(${row.bankLabel})` : '';
    return [row.displayDate || '', { stack: voucher }, row.number || '', mode + bank,
      number(row.credit || null), number(row.debit || null), number(row.tds || null), number(row.balance), entryStatus(row)];
  });
  const sum = (field) => rows.reduce((total, row) => total + (Number(row[field]) || 0), 0);
  const totalRow = [{ text: 'Total', bold: true }, '', '', '', { ...number(sum('credit')), bold: true }, { ...number(sum('debit')), bold: true }, { ...number(sum('tds')), bold: true }, '', ''];

  return {
    pageSize: 'A4', pageMargins: [27, 27, 27, 28], defaultStyle: { fontSize: 8.5, color: INK, lineHeight: 1.1 },
    content: [
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 541, y2: 0, lineWidth: 0.65, lineColor: LINE }], margin: [0, 0, 0, 10] },
      { columns: [companyHeader, { text: 'Party Ledger Report', alignment: 'right', fontSize: 10, bold: true, width: 115 }], columnGap: 6 },
      { columns: [
        { width: '*', stack: [{ text: 'To', color: '#999999', bold: true }, { text: party.name || '', bold: true },
          { text: party.billingAddress || party.address || '' }, contactDetails(party)] },
        { width: 210, stack: [summary] },
      ], columnGap: 16, margin: [3, 15, 0, 17] },
      {
        table: {
          headerRows: 1, widths: [42, '*', 62, 54, 42, 42, 42, 46, 66],
          body: [['Date', 'Voucher', 'Sr No', 'Payment Mode', 'Credit', 'Debit', 'TDS (Party)', 'Balance', 'Due Date (overdue by)'].map((text) => ({ text, bold: true, fontSize: 8 })),
            openingRow, ...detailRows, closingRow, totalRow],
        },
        layout: { ...border, vLineWidth: (index, node) => index === 0 || index === node.table.widths.length ? 0 : 0.5 },
      },
    ],
  };
}

export async function partyLedgerPdfDocument(input, logoUrl) {
  return buildPartyLedgerPdf({ ...input, logo: await toDataUrl(logoUrl) });
}
