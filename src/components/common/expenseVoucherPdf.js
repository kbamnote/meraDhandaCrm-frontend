/**
 * The expense voucher as a real PDF file.
 *
 * Built with pdfmake and handed straight to the browser's downloader, the same
 * way the invoice is — a browser will not write a PDF of a page without going
 * through its own print dialog, and "Download PDF" should download.
 *
 * Every figure and label comes from deriveExpenseVoucher, which the printed
 * slip also uses, so the file and the paper cannot disagree.
 */
import { deriveExpenseVoucher, vMoney, voucherFileName } from './expenseVoucherView';
import { loadPdfMake } from './pdfMakeLoader';

const INK = '#111111';
const HEAD_FILL = '#e8e8e8';

const grid = {
  hLineWidth: () => 0.7,
  vLineWidth: () => 0.7,
  hLineColor: () => INK,
  vLineColor: () => INK,
  paddingLeft: () => 5,
  paddingRight: () => 5,
  paddingTop: () => 3,
  paddingBottom: () => 3,
};

/** label / value pairs, laid out the way the slip lays them out. */
function fieldRows(v) {
  const rows = [
    [{ text: 'Voucher No.', bold: true }, v.voucherNo, { text: 'Date', bold: true }, v.date],
    [{ text: 'Party Name', bold: true }, v.partyName, { text: 'Supply', bold: true }, v.supply],
    [{ text: 'Category', bold: true }, v.category, { text: 'Payment', bold: true }, v.payment],
    [{ text: 'Notes', bold: true }, { text: v.notes || '—', colSpan: 3 }, {}, {}],
  ];
  if (v.ref) rows.push([{ text: 'Ref', bold: true }, { text: v.ref, colSpan: 3 }, {}, {}]);
  return rows;
}

/**
 * The pdfmake document for one voucher. Pure — same input, same definition,
 * which is what makes it checkable without a PDF engine.
 */
export function buildExpenseVoucherDoc(v) {
  return {
    // A voucher book is half a sheet, landscape.
    pageSize: 'A5',
    pageOrientation: 'landscape',
    // The bottom margin is the band the signing lines sit in.
    pageMargins: [28, 26, 28, 52],
    defaultStyle: { fontSize: 9, color: INK, lineHeight: 1.2 },
    content: [
      { text: v.companyName, bold: true, fontSize: 16, alignment: 'center' },
      { text: v.title, bold: true, fontSize: 10, alignment: 'center', margin: [0, 2, 0, 0] },
      // The rule under the heading.
      { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 539, y2: 0, lineWidth: 1.2 }], margin: [0, 7, 0, 8] },
      {
        table: { widths: [66, '*', 54, '*'], body: fieldRows(v) },
        layout: 'noBorders',
      },
      {
        table: {
          widths: ['*', 32, 62, 58, 72],
          body: [
            [
              { text: 'Item', bold: true, fillColor: HEAD_FILL },
              { text: 'Qty', bold: true, alignment: 'center', fillColor: HEAD_FILL },
              { text: 'Price (₹)', bold: true, alignment: 'right', fillColor: HEAD_FILL },
              { text: 'Disc. (₹)', bold: true, alignment: 'right', fillColor: HEAD_FILL },
              { text: 'Amount (₹)', bold: true, alignment: 'right', fillColor: HEAD_FILL },
            ],
            ...v.items.map((it) => ([
              { text: it.name },
              { text: String(it.qty), alignment: 'center' },
              { text: vMoney(it.price), alignment: 'right' },
              { text: vMoney(it.disc), alignment: 'right' },
              { text: vMoney(it.amount), alignment: 'right' },
            ])),
          ],
        },
        layout: grid,
        margin: [0, 10, 0, 0],
      },
      { text: `Total: ₹ ${vMoney(v.total)}`, bold: true, fontSize: 12, alignment: 'right', margin: [0, 9, 0, 0] },
      {
        columns: [
          { text: v.words },
          { text: `Discount: ₹ ${vMoney(v.discount)}`, alignment: 'right' },
        ],
        margin: [0, 2, 0, 0],
      },
    ],
    // The signing space belongs at the FOOT of the slip, not wherever the
    // content happens to end — it is signed against the edge of the paper,
    // and on the screen version it is pinned there too.
    footer: () => ({
      columns: [
        { width: 150, stack: signLine('Received By') },
        { width: '*', text: '' },
        { width: 150, stack: signLine('Authorised Sign') },
      ],
      margin: [28, 0, 28, 0],
    }),
  };
}

/** A rule to sign on, with its caption under it. */
function signLine(caption) {
  return [
    { canvas: [{ type: 'line', x1: 0, y1: 0, x2: 150, y2: 0, lineWidth: 0.7 }] },
    { text: caption, fontSize: 8, alignment: 'center', margin: [0, 3, 0, 0] },
  ];
}

/**
 * Write the voucher to a PDF and hand it to the browser's downloader.
 *
 * @returns {Promise<string>} the filename written
 */
export async function downloadExpenseVoucher(expense, company, opts = {}) {
  const v = deriveExpenseVoucher(expense, company, opts);
  const pdfMake = await loadPdfMake();
  const name = `${voucherFileName(expense)}.pdf`;
  pdfMake.createPdf(buildExpenseVoucherDoc(v)).download(name);
  return name;
}

export default downloadExpenseVoucher;
