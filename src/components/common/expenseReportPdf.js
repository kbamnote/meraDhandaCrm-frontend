/**
 * Expense Report PDF builder (A4 landscape, pdfmake).
 *
 * Uses plain en-IN formatted numbers (no `₹` glyph) because pdfmake's built-in
 * Roboto font does not include the rupee symbol.
 */
const INK = '#252525';
const MUTED = '#666666';
const LINE = '#c7c7c7';
const SOFT_BG = '#f5f7f7';

const fmtMoney = (n) => (Number(n) || 0).toLocaleString('en-IN', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
});

const fmtDate = (iso) => (iso ? String(iso).slice(0, 10).split('-').reverse().join('-') : '');

function periodText(from, to) {
  if (from && to) return `${fmtDate(from)} to ${fmtDate(to)}`;
  if (from) return `From ${fmtDate(from)}`;
  if (to) return `Up to ${fmtDate(to)}`;
  return 'All Dates';
}

const tableLayout = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => LINE,
  vLineColor: () => LINE,
  paddingLeft: () => 5,
  paddingRight: () => 5,
  paddingTop: () => 4,
  paddingBottom: () => 4,
};

export function buildExpenseReportPdf({
  company,
  rows,
  bankNames = {},
  from = '',
  to = '',
  category = '',
  search = '',
  opening = 0,
  periodTotal = 0,
  closing = 0,
}) {
  const companyName = (company && company.name) || 'Expense Report';
  const filters = [];
  if (category) filters.push(`Category: ${category}`);
  if (search) filters.push(`Search: ${search}`);

  const openingRow = [
    { text: from ? fmtDate(from) : '-', color: MUTED, fillColor: SOFT_BG },
    { text: from ? `Opening Balance (before ${fmtDate(from)})` : 'Opening Balance', colSpan: 6, bold: true, fillColor: SOFT_BG },
    {}, {}, {}, {}, {},
    { text: '-', alignment: 'right', color: MUTED, fillColor: SOFT_BG },
    { text: fmtMoney(opening), alignment: 'right', bold: true, fillColor: SOFT_BG },
  ];

  const detailRows = (rows || []).map((e) => {
    const modeLabel = e.paymentMode === 'bank'
      ? (e.bankAccountId && bankNames[e.bankAccountId] ? `Bank (${bankNames[e.bankAccountId]})` : 'Bank')
      : 'Cash';
    return [
      { text: fmtDate(e.date) || '-', fontSize: 7.5 },
      { text: e.voucherNo || 'Not numbered', fontSize: 7.5 },
      { text: e.category || 'General', fontSize: 7.5 },
      { text: e.description || '-', fontSize: 7.5 },
      { text: e.vendor || '-', fontSize: 7.5 },
      { text: e.invoiceRef || '-', fontSize: 7 },
      { text: modeLabel, fontSize: 7 },
      { text: fmtMoney(e.amount), alignment: 'right', fontSize: 7.5 },
      { text: fmtMoney(e.runningBalance ?? 0), alignment: 'right', fontSize: 7.5, bold: true },
    ];
  });

  const periodTotalRow = [
    { text: 'Period Total (Expenses Deducted)', colSpan: 7, bold: true, alignment: 'right' },
    {}, {}, {}, {}, {}, {},
    { text: fmtMoney(periodTotal), alignment: 'right', bold: true },
    { text: fmtMoney(closing), alignment: 'right', bold: true },
  ];

  const closingRow = [
    { text: to ? fmtDate(to) : '-', color: MUTED, fillColor: SOFT_BG },
    { text: to ? `Closing Balance (up to ${fmtDate(to)})` : 'Closing Balance', colSpan: 6, bold: true, fillColor: SOFT_BG },
    {}, {}, {}, {}, {},
    { text: '-', alignment: 'right', color: MUTED, fillColor: SOFT_BG },
    { text: fmtMoney(closing), alignment: 'right', bold: true, fillColor: SOFT_BG },
  ];

  return {
    pageSize: 'A4',
    pageOrientation: 'landscape',
    pageMargins: [24, 24, 24, 28],
    defaultStyle: { fontSize: 8.5, color: INK, lineHeight: 1.15 },
    content: [
      {
        columns: [
          {
            stack: [
              { text: companyName, fontSize: 15, bold: true },
              { text: `Period: ${periodText(from, to)}`, fontSize: 9, color: MUTED, margin: [0, 2, 0, 0] },
              ...(filters.length ? [{ text: filters.join('  |  '), fontSize: 8.5, color: MUTED, margin: [0, 1, 0, 0] }] : []),
            ],
          },
          {
            width: 240,
            stack: [
              { text: 'Expense Report', fontSize: 12, bold: true, alignment: 'right' },
              { text: `Generated: ${new Date().toLocaleDateString('en-IN')}`, fontSize: 8, color: MUTED, alignment: 'right', margin: [0, 2, 0, 0] },
            ],
          },
        ],
        margin: [0, 0, 0, 10],
      },
      {
        table: {
          widths: ['*', '*', '*', '*'],
          body: [[
            { stack: [{ text: 'Opening Balance', fontSize: 7.5, color: MUTED }, { text: fmtMoney(opening), fontSize: 10.5, bold: true }] },
            { stack: [{ text: 'Period Expenses', fontSize: 7.5, color: MUTED }, { text: fmtMoney(periodTotal), fontSize: 10.5, bold: true }] },
            { stack: [{ text: 'Closing Balance', fontSize: 7.5, color: MUTED }, { text: fmtMoney(closing), fontSize: 10.5, bold: true }] },
            { stack: [{ text: 'Entries', fontSize: 7.5, color: MUTED }, { text: String((rows || []).length), fontSize: 10.5, bold: true }] },
          ]],
        },
        layout: tableLayout,
        margin: [0, 0, 0, 12],
      },
      {
        table: {
          headerRows: 1,
          widths: [54, 74, 68, '*', 70, 58, 72, 62, 66],
          body: [
            ['Date', 'Voucher No.', 'Category', 'Description', 'Vendor', 'Invoice Ref', 'Payment Mode', 'Amount', 'Balance'].map((text, idx) => ({
              text,
              bold: true,
              fontSize: 7.5,
              fillColor: SOFT_BG,
              alignment: idx >= 7 ? 'right' : 'left',
            })),
            openingRow,
            ...detailRows,
            periodTotalRow,
            closingRow,
          ],
        },
        layout: tableLayout,
      },
    ],
  };
}
