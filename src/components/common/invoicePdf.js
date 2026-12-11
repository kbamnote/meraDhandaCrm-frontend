/**
 * invoicePdf — the bill as a real PDF file.
 *
 * A browser cannot be made to write a PDF of a page without going through its
 * own print dialog, so "Download PDF" builds the document itself with pdfmake
 * (already in the bundle, used by the reports and the salary slip) and hands
 * the file straight to the browser's downloader.
 *
 * It is a SECOND rendering of the bill, next to InvoiceDocument's on-screen A4
 * page, and the two must never disagree about the numbers. Every figure, flag
 * and label here comes from deriveInvoiceView — the same derivation the page
 * uses — so the only thing that can drift between them is layout, which is
 * visible to anyone comparing a sheet with the file.
 */
import {
  deriveInvoiceView, money, plain, fmtDate, round2, defaultCopyCount,
} from './invoiceView';
import { loadPdfMake } from './pdfMakeLoader';

const INK = '#111111';
const HEAD_FILL = '#e8f0e4';
const DASH = '—';

/** pdfmake only embeds raster data URLs; anything else would throw mid-build. */
const usableImage = (src) => (
  typeof src === 'string' && /^data:image\/(png|jpe?g);base64,/i.test(src) ? src : null
);

/**
 * A picture the PDF can embed. Already-inlined uploads pass straight through;
 * a hosted one (the UPI QR, a logo on a CDN) is fetched and inlined. A picture
 * that cannot be had is simply left out — a bill without its logo still states
 * everything it has to, and a failed download would state nothing.
 */
export async function toDataUrl(src) {
  if (!src || typeof src !== 'string') return null;
  if (src.startsWith('data:')) return usableImage(src);
  const ctrl = typeof AbortController !== 'undefined' ? new AbortController() : null;
  const timer = ctrl ? setTimeout(() => ctrl.abort(), 4000) : null;
  try {
    const res = await fetch(src, { mode: 'cors', ...(ctrl ? { signal: ctrl.signal } : {}) });
    if (!res.ok) return null;
    const blob = await res.blob();
    const url = await new Promise((resolve, reject) => {
      const fr = new FileReader();
      fr.onload = () => resolve(String(fr.result));
      fr.onerror = reject;
      fr.readAsDataURL(blob);
    });
    return usableImage(url);
  } catch {
    return null;
  } finally {
    if (timer) clearTimeout(timer);
  }
}

/** Every picture the document may carry, gathered before the build. */
export async function collectInvoiceImages(v) {
  const [logo, signature, qr, panCard, cheque] = await Promise.all([
    toDataUrl(v.co.logo),
    toDataUrl(v.inv.signatureImage),
    toDataUrl(v.qr),
    toDataUrl(v.inv.panCardImage),
    toDataUrl(v.inv.cancelledChequeImage),
  ]);
  return { logo, signature, qr, panCard, cheque };
}

// ── Table furniture ───────────────────────────────────────────────────────
// One hairline grid in the invoice's ink, matching the printed sheet.
const grid = {
  hLineWidth: () => 0.5,
  vLineWidth: () => 0.5,
  hLineColor: () => INK,
  vLineColor: () => INK,
  paddingLeft: () => 3,
  paddingRight: () => 3,
  paddingTop: () => 2,
  paddingBottom: () => 2,
};

const th = (text, extra) => ({
  text, bold: true, fontSize: 6.5, alignment: 'center', fillColor: HEAD_FILL, ...extra,
});
const r = (text, extra) => ({ text, alignment: 'right', ...extra });
const c = (text, extra) => ({ text, alignment: 'center', ...extra });
/** Cells that a colSpan swallows. pdfmake still wants them in the row. */
const spanned = (n) => Array.from({ length: Math.max(0, n) }, () => ({}));

/** A label spanning everything left of the money column, then the money. */
function spanRow(v, label, value) {
  return [
    { text: label, colSpan: v.labelSpan, alignment: 'right', italics: true },
    ...spanned(v.labelSpan - 1),
    r(value),
  ];
}

function companyBlock(v, images) {
  const { co } = v;
  const text = [
    { text: co.name || DASH, bold: true, fontSize: 10.5, color: '#2e7d32' },
  ];
  if (co.address) text.push({ text: co.address, margin: [0, 2, 0, 0] });
  const idLine = [];
  if (co.gstNo) idLine.push({ text: 'GSTIN: ', bold: true }, { text: `${co.gstNo}   ` });
  if (co.phone) idLine.push({ text: 'Mobile: ', bold: true }, { text: co.phone });
  if (idLine.length) text.push({ text: idLine, margin: [0, 2, 0, 0] });
  if (co.pan) text.push({ text: [{ text: 'PAN Number: ', bold: true }, { text: co.pan }] });
  if (co.email) text.push({ text: [{ text: 'Email: ', bold: true }, { text: co.email }] });

  if (!images.logo) return { stack: text };
  return {
    columns: [
      { image: images.logo, fit: [66, 34], width: 70 },
      { stack: text },
    ],
    columnGap: 6,
  };
}

function metaTable(v) {
  const { inv } = v;
  const body = [
    [th('Invoice No.'), th('Invoice Date'), th('Due Date')],
    [c(inv.invoiceNo || DASH), c(fmtDate(inv.date)), c(fmtDate(inv.dueDate))],
    [th('Approved By'), th('Event Type'), th('Sales Person')],
    [c(inv.approvedBy || DASH), c(inv.eventType || DASH), c(inv.salesPerson || DASH)],
  ];
  if (inv.ewayBillNo || inv.poNumber) {
    body.push([th('E-Way Bill No.'), th('P.O. No.', { colSpan: 2 }), {}]);
    body.push([
      c(inv.ewayBillNo || DASH),
      { ...c(inv.poNumber || DASH), colSpan: 2 },
      {},
    ]);
  }
  body.push([th('Delivery Type', { colSpan: 3, alignment: 'left' }), {}, {}]);
  body.push([{ text: inv.deliveryType || DASH, colSpan: 3 }, {}, {}]);
  return {
    table: { widths: ['34%', '33%', '33%'], body },
    layout: grid,
  };
}

function headerTable(v, images) {
  return {
    table: {
      widths: ['56%', '44%'],
      body: [[
        companyBlock(v, images),
        { ...metaTable(v), margin: [-3, -2, -3, -2] },
      ]],
    },
    layout: grid,
  };
}

function partyTable(v) {
  const { inv, partyState, partyStateCode } = v;
  const billTo = [{ text: inv.clientName || DASH, bold: true }];
  if (inv.clientAddress) billTo.push({ text: [{ text: 'Address: ', bold: true }, { text: inv.clientAddress }] });
  const ids = [];
  if (inv.clientGstNo) ids.push({ text: 'GSTIN: ', bold: true }, { text: `${inv.clientGstNo}   ` });
  if (partyState) ids.push({ text: 'State: ', bold: true }, { text: `${partyState}   ` });
  if (partyStateCode) ids.push({ text: 'Code: ', bold: true }, { text: String(partyStateCode) });
  if (ids.length) billTo.push({ text: ids });
  if (inv.placeOfSupply) billTo.push({ text: [{ text: 'Place of Supply: ', bold: true }, { text: inv.placeOfSupply }] });
  const contact = [];
  if (inv.clientPhone) contact.push({ text: 'Mobile: ', bold: true }, { text: `${inv.clientPhone}   ` });
  if (inv.clientPan) contact.push({ text: 'PAN Number: ', bold: true }, { text: inv.clientPan });
  if (contact.length) billTo.push({ text: contact });

  const shipTo = [{ text: inv.shipToName || inv.clientName || DASH, bold: true }];
  if (inv.shipToAddress || inv.clientAddress) shipTo.push({ text: inv.shipToAddress || inv.clientAddress });
  if (ids.length) shipTo.push({ text: ids });

  return {
    table: {
      widths: ['50%', '50%'],
      body: [
        [th('BILL TO', { alignment: 'left' }), th('SHIP TO', { alignment: 'left' })],
        [{ stack: billTo }, { stack: shipTo }],
      ],
    },
    layout: grid,
    margin: [0, 5, 0, 0],
  };
}

/** The item columns, in printed order, with the widths the sheet gives them. */
function itemColumns(v) {
  const cols = [
    { key: 'sno', head: 'S.NO.', width: 20 },
    { key: 'name', head: 'ITEMS', width: '*', align: 'left' },
  ];
  if (v.hasJob) cols.push({ key: 'category', head: 'CATEGORY', width: 44 });
  if (v.hasJob) cols.push({ key: 'size', head: 'SIZE', width: 36 });
  if (v.hasWeight) cols.push({ key: 'weight', head: 'WT.', width: 24 });
  if (v.hasJob) cols.push({ key: 'area', head: 'AREA', width: 38 });
  cols.push({ key: 'hsn', head: 'HSN', width: 34 });
  cols.push({ key: 'qty', head: 'QTY.', width: 32 });
  cols.push({ key: 'rate', head: 'RATE', width: 34, align: 'right' });
  if (v.hasLineDisc) cols.push({ key: 'disc', head: 'DISC.', width: 28 });
  if (v.showGstCol) cols.push({ key: 'gst', head: 'GST', width: 24 });
  if (v.hasJob) cols.push({ key: 'taxAmt', head: 'TAX AMT', width: 36, align: 'right' });
  cols.push({ key: 'amount', head: 'AMOUNT', width: 42, align: 'right' });
  if (v.hasJob) cols.push({ key: 'gtotal', head: 'G TOTAL', width: 42, align: 'right' });
  return cols;
}

function itemCell(v, col, it, i) {
  const { inv } = v;
  switch (col.key) {
    case 'sno': return c(String(i + 1));
    case 'name': {
      const stack = [{ text: it.name || '', bold: true }];
      if (it.description) stack.push({ text: it.description, fontSize: 6, color: '#555555' });
      if (Array.isArray(it.extras) && it.extras.length) {
        it.extras.forEach((e) => {
          const parts = [];
          if (e.label) parts.push({ text: `${e.label}: `, bold: true });
          if (e.value) parts.push({ text: `${e.value} ` });
          // A charge has to show its amount, or the line total cannot be
          // checked against the parts.
          if (Number(e.amount) > 0) parts.push({ text: plain(e.amount) });
          if (parts.length) stack.push({ text: parts, fontSize: 6 });
        });
      }
      return { stack };
    }
    case 'category': return c(it.jobCategory || DASH);
    case 'size': return c(v.sizeOf(it));
    case 'weight': return c(v.jobNum(it, 'weight') > 0 ? plain(it.weight) : DASH);
    case 'area': return c(v.jobNum(it, 'area') > 0 ? `${plain(it.area)}${it.unit ? ` ${it.unit}` : ''}` : DASH);
    case 'hsn': return c(it.hsn || DASH);
    case 'qty': return c(`${plain(it.qty)}${it.unit ? ` ${it.unit}` : ''}`);
    case 'rate': {
      const stack = [r(plain(it.rate))];
      // What the rate is per, when it is not the obvious one.
      if (v.hasJob && it.rateOn === 'area') {
        stack.push(r('per area', { fontSize: 5.5, color: '#555555' }));
      }
      return { stack };
    }
    case 'disc': return c(v.lineDisc(it) > 0 ? v.discLabel(it) : DASH);
    case 'gst': return c(`${v.lineRate(it)}%`);
    case 'taxAmt': return r(plain(v.lineTax(it)));
    // Goods less discount, PLUS this line's own charges — the same figure the
    // subtotal is built from.
    case 'amount': return r(plain(v.lineNet(it)));
    // What this line comes to with its tax on — the figure a customer checks a
    // job against.
    case 'gtotal': return r(plain(round2(v.lineNet(it) + v.lineTax(it))));
    default: return { text: inv.invoiceNo ? '' : '' };
  }
}

function itemsTable(v) {
  const cols = itemColumns(v);
  const body = [cols.map((col) => th(col.head, col.align === 'left' ? { alignment: 'left' } : null))];

  v.items.forEach((it, i) => body.push(cols.map((col) => itemCell(v, col, it, i))));

  if (v.discountBeforeTax && v.billDiscount > 0) {
    body.push(spanRow(v, 'Discount', `− ${plain(v.billDiscount)}`));
  }
  // A charge GST was charged on is printed ABOVE the tax rows: it is part of
  // the value taxed, and a reader checking the bill must see what the tax was
  // charged on.
  v.taxedCharges.forEach((ch) => {
    const label = `${ch.label || 'Charge'}${v.mixedRates ? '' : ` (GST @${ch.taxRate}%)`}`;
    body.push(spanRow(v, label, plain(ch.amount)));
  });

  if (!v.isCash) {
    if (v.inv.interState) {
      body.push(spanRow(v, `IGST${v.mixedRates ? '' : `@${v.inv.gstRate || 0}%`}`, money(v.inv.igst)));
    } else {
      body.push(spanRow(v, `CGST${v.mixedRates ? '' : `@${v.halfRate}%`}`, money(v.inv.cgst)));
      body.push(spanRow(v, `SGST${v.mixedRates ? '' : `@${v.halfRate}%`}`, money(v.inv.sgst)));
    }
  }

  if (!v.discountBeforeTax && v.billDiscount > 0) {
    body.push(spanRow(v, 'Discount', `− ${plain(v.billDiscount)}`));
  }
  // Freight, packing and the like that carry no GST — billed after tax, printed
  // where they were added so the total adds up on inspection.
  v.plainCharges.forEach((ch) => {
    body.push(spanRow(v, ch.label || 'Charge', plain(ch.amount)));
  });

  // Without this line the invoice doesn't add up: TOTAL is the rounded figure,
  // while the taxable value and tax above sum to the exact one.
  if (v.inv.roundOff != null && Number(v.inv.roundOff) !== 0) {
    const sign = Number(v.inv.roundOff) > 0 ? '+ ' : '− ';
    body.push(spanRow(v, 'Round Off', `${sign}${plain(Math.abs(Number(v.inv.roundOff)))}`));
  }

  // TOTAL sits beside the qty it totals: S.NO + ITEMS + HSN, plus the job
  // columns when they are on.
  const totalSpan = (v.hasJob ? 6 : 3) + (v.hasWeight ? 1 : 0);
  const totalRow = [
    { text: 'TOTAL', colSpan: totalSpan, alignment: 'right', bold: true, fillColor: HEAD_FILL },
    ...spanned(totalSpan - 1),
    c(plain(v.qtyTotal), { bold: true, fillColor: HEAD_FILL }),
    { text: '', fillColor: HEAD_FILL },
  ];
  if (v.hasLineDisc) totalRow.push({ text: '', fillColor: HEAD_FILL });
  if (v.showGstCol) totalRow.push({ text: '', fillColor: HEAD_FILL });
  if (v.hasJob) totalRow.push({ text: '', fillColor: HEAD_FILL });
  if (v.hasJob) totalRow.push({ text: '', fillColor: HEAD_FILL });
  totalRow.push(r(money(v.inv.total), { bold: true, fillColor: HEAD_FILL }));
  body.push(totalRow);

  return {
    table: { widths: cols.map((col) => col.width), headerRows: 1, body },
    layout: grid,
    fontSize: v.hasJob ? 6.2 : 7,
    margin: [0, 5, 0, 0],
  };
}

/** HSN-wise tax summary — omitted on a non-GST bill. */
function hsnTable(v) {
  if (v.isCash || !v.hsnRows.length) return null;
  const inter = !!v.inv.interState;
  const head1 = [
    th('HSN/SAC', { rowSpan: 2 }),
    th('Taxable Value', { rowSpan: 2 }),
    th(inter ? 'IGST' : 'CGST', { colSpan: 2 }), {},
  ];
  if (!inter) head1.push(th('SGST', { colSpan: 2 }), {});
  head1.push(th('Total Tax Amount', { rowSpan: 2 }));

  const head2 = [{}, {}, th('Rate'), th('Amount')];
  if (!inter) head2.push(th('Rate'), th('Amount'));
  head2.push({});

  const body = [head1, head2];
  v.hsnRows.forEach((row) => {
    const cells = [c(row.hsn), r(plain(row.taxable))];
    if (inter) cells.push(c(`${row.igstRate}%`), r(plain(row.igst)));
    else cells.push(c(`${row.cgstRate}%`), r(plain(row.cgst)), c(`${row.sgstRate}%`), r(plain(row.sgst)));
    cells.push(r(money(row.totalTax)));
    body.push(cells);
  });
  const tot = [c('Total', { bold: true }), r(plain(v.hsnTotals.taxable), { bold: true })];
  if (inter) tot.push({ text: '' }, r(plain(v.hsnTotals.igst), { bold: true }));
  else {
    tot.push({ text: '' }, r(plain(v.hsnTotals.cgst), { bold: true }));
    tot.push({ text: '' }, r(plain(v.hsnTotals.sgst), { bold: true }));
  }
  tot.push(r(money(v.hsnTotals.totalTax), { bold: true }));
  body.push(tot);

  const widths = inter
    ? [70, 70, 40, '*', '*']
    : [70, 70, 34, 56, 34, 56, '*'];
  return { table: { widths, body }, layout: grid, margin: [0, 5, 0, 0] };
}

function bankTable(v, images) {
  const { bank, co } = v;
  const left = [
    { text: [{ text: 'Name: ', bold: true }, { text: bank.holderName || co.name || DASH }] },
    { text: [{ text: 'IFSC Code: ', bold: true }, { text: bank.ifsc || DASH }] },
    { text: [{ text: 'Account No: ', bold: true }, { text: bank.accountNumber || DASH }] },
    { text: [{ text: 'Bank: ', bold: true }, { text: bank.branch || DASH }] },
  ];
  let right;
  if (bank.upiId) {
    right = [{ text: [{ text: 'UPI ID: ', bold: true }, { text: bank.upiId }] }];
    if (images.qr) right.push({ image: images.qr, width: 72, alignment: 'center', margin: [0, 3, 0, 0] });
  } else {
    right = [{ text: 'Set a UPI ID in Company Settings to show a payment QR.', color: '#555555' }];
  }
  return {
    table: {
      widths: ['62%', '38%'],
      body: [
        [th('Bank Details', { alignment: 'left' }), th('Payment QR Code', { alignment: 'left' })],
        [{ stack: left }, { stack: right }],
      ],
    },
    layout: grid,
    margin: [0, 5, 0, 0],
  };
}

function termsTable(v, images) {
  const sign = [];
  if (images.signature) sign.push({ image: images.signature, fit: [110, 40], alignment: 'center' });
  sign.push({ text: 'Authorised Signatory For', alignment: 'center', margin: [0, 3, 0, 0] });
  sign.push({ text: v.inv.authorizedSignatory || v.co.name || DASH, bold: true, alignment: 'center' });
  return {
    table: {
      widths: ['62%', '38%'],
      body: [
        [
          th('Terms and Conditions', { alignment: 'left' }),
          // One tall box to sign in, rather than a rule drawn across the
          // signing space.
          { stack: sign, rowSpan: 2, margin: [0, 8, 0, 0] },
        ],
        [{ text: v.inv.terms || DASH, fontSize: 6.2 }, {}],
      ],
    },
    layout: grid,
    margin: [0, 5, 0, 0],
  };
}

function boxed(label, value, extra) {
  return {
    table: { widths: ['*'], body: [[{ stack: [{ text: label, bold: true }, { text: value }] }]] },
    layout: grid,
    margin: [0, 5, 0, 0],
    ...extra,
  };
}

/**
 * The PAN card / cancelled cheque this bill was asked to carry, on their own
 * sheet: a customer's accounts team files these separately from the bill, and
 * shrinking them to fit beside the totals would make them unreadable.
 */
function enclosures(v, images) {
  if (!images.panCard && !images.cheque) return [];
  const out = [{
    text: `Enclosed with ${v.inv.invoiceNo || ''}`.trim(),
    bold: true,
    pageBreak: 'before',
    margin: [0, 0, 0, 5],
  }];
  if (images.panCard) {
    out.push({ text: 'PAN Card', bold: true, fontSize: 7 });
    out.push({ image: images.panCard, fit: [520, 300], margin: [0, 2, 0, 8] });
  }
  if (images.cheque) {
    out.push({ text: 'Cancelled Cheque', bold: true, fontSize: 7 });
    out.push({ image: images.cheque, fit: [520, 300], margin: [0, 2, 0, 0] });
  }
  return out;
}

/** Non-GST Bill ("BILL OF SUPPLY") — clean MyBillBook/Vyapar style page. */
function oneCashPage(v, images, copy, first) {
  const { inv, co, bank, items, allCharges, qtyTotal, lineDisc, billDiscount, jobNum, sizeOf, lineNet, words } = v;
  const totalLineDisc = round2(items.reduce((s, it) => s + lineDisc(it), 0));
  const itemsNetTotal = round2(items.reduce((s, it) => s + lineNet(it), 0));
  const received = round2(Number(inv.paidAmount) || 0);
  const balance = round2(Math.max(0, (Number(inv.total) || 0) - received));
  const hasBank = Boolean(bank.holderName || bank.ifsc || bank.accountNumber || bank.branch);

  // Header left: logo + company
  const sellerText = [{ text: co.name || DASH, bold: true, fontSize: 11, color: INK }];
  if (co.address) sellerText.push({ text: co.address, margin: [0, 2, 0, 0], fontSize: 7.5, color: '#222222' });
  if (co.phone) sellerText.push({ text: [{ text: 'Mobile : ', bold: true }, { text: co.phone }], margin: [0, 2, 0, 0], fontSize: 7.5 });
  if (co.email) sellerText.push({ text: [{ text: 'Email : ', bold: true }, { text: co.email }], fontSize: 7.5 });

  const headerLeft = images.logo
    ? { columns: [{ image: images.logo, fit: [64, 46], width: 70 }, { stack: sellerText }], columnGap: 8, width: '56%' }
    : { stack: sellerText, width: '56%' };

  // Header right: BILL OF SUPPLY + copy + meta
  const titleRow = [{ text: v.title, bold: true, fontSize: 10.5, color: INK }];
  if (copy) titleRow.push({ text: copy, fontSize: 6.5, color: '#444444', alignment: 'right', margin: [0, 2, 0, 0] });

  const metaRows = [
    [{ text: 'Invoice No.', color: '#333333' }, { text: ':', color: '#333333' }, { text: inv.invoiceNo || DASH, bold: true, alignment: 'right' }],
    [{ text: 'Invoice Date', color: '#333333' }, { text: ':', color: '#333333' }, { text: fmtDate(inv.date), bold: true, alignment: 'right' }],
  ];
  if (inv.dueDate) {
    metaRows.push([{ text: 'Due Date', color: '#333333' }, { text: ':', color: '#333333' }, { text: fmtDate(inv.dueDate), bold: true, alignment: 'right' }]);
  }

  const headerRight = {
    width: '44%',
    stack: [
      { columns: titleRow, margin: [0, 0, 0, 5] },
      { table: { widths: ['*', 8, 'auto'], body: metaRows }, layout: 'noBorders' },
    ],
  };

  // BILL TO
  const billToBlock = [
    {
      table: {
        widths: [110],
        body: [[{ text: 'BILL TO', bold: true, fontSize: 7.5, fillColor: '#e5e7eb', margin: [4, 2, 4, 2] }]],
      },
      layout: 'noBorders',
      margin: [0, 12, 0, 4],
    },
    { text: inv.clientName || DASH, bold: true, fontSize: 8.5 },
  ];
  if (inv.clientAddress) billToBlock.push({ text: inv.clientAddress, fontSize: 7.5, margin: [0, 1, 0, 0], color: '#222222' });
  if (inv.clientPhone) billToBlock.push({ text: [{ text: 'Mobile : ', bold: true }, { text: inv.clientPhone }], fontSize: 7.5, margin: [0, 1, 0, 0] });

  // Items table
  const thCash = (text, align = 'right') => ({ text, bold: true, fontSize: 7.5, alignment: align, fillColor: '#e5e7eb', margin: [0, 3, 0, 3] });
  const itemBody = [[
    thCash('S.NO.', 'center'),
    thCash('SERVICES', 'left'),
    thCash('QTY.'),
    thCash('RATE'),
    thCash('DISC.'),
    thCash('AMOUNT'),
  ]];

  items.forEach((it, i) => {
    const disc = lineDisc(it);
    const rawAmt = Number(it.amount) || 0;
    const pct = disc > 0 && rawAmt > 0
      ? (it.discountType === 'percent' && Number(it.discountValue) > 0
        ? plain(it.discountValue)
        : plain((disc / rawAmt) * 100))
      : null;
    const sz = sizeOf(it);
    const hasArea = jobNum(it, 'area') > 0;

    const svcStack = [{ text: it.name || '', bold: true, fontSize: 7.5 }];
    if (it.description) svcStack.push({ text: it.description, fontSize: 6.8, color: '#555555', margin: [0, 1, 0, 0] });
    const jobParts = [
      it.jobCategory,
      sz !== DASH ? `Size: ${sz}` : null,
      hasArea ? `Area: ${plain(it.area)}${it.unit ? ` ${it.unit}` : ''}` : null,
    ].filter(Boolean);
    if (jobParts.length) svcStack.push({ text: jobParts.join(' · '), fontSize: 6.8, color: '#555555', margin: [0, 1, 0, 0] });
    if (Array.isArray(it.extras) && it.extras.length) {
      it.extras.forEach((e) => {
        const parts = [];
        if (e.label) parts.push({ text: `${e.label}: `, bold: true });
        if (e.value) parts.push({ text: `${e.value} ` });
        if (Number(e.amount) > 0) parts.push({ text: plain(e.amount) });
        if (parts.length) svcStack.push({ text: parts, fontSize: 6.5 });
      });
    }

    const discCell = disc > 0
      ? {
          stack: [
            { text: plain(disc), alignment: 'right' },
            ...(pct ? [{ text: `(${pct}%)`, alignment: 'right', fontSize: 6, color: '#666666' }] : []),
          ],
        }
      : { text: DASH, alignment: 'right' };

    itemBody.push([
      { text: String(i + 1), alignment: 'center' },
      { stack: svcStack },
      { text: `${plain(it.qty)}${it.unit ? ` ${it.unit}` : ''}`, alignment: 'right' },
      { text: plain(it.rate), alignment: 'right' },
      discCell,
      { text: plain(lineNet(it)), alignment: 'right', bold: true },
    ]);
  });

  itemBody.push([
    { text: 'SUBTOTAL', colSpan: 2, alignment: 'center', bold: true, fillColor: '#e5e7eb', margin: [0, 3, 0, 3] },
    {},
    { text: plain(qtyTotal), alignment: 'right', bold: true, fillColor: '#e5e7eb', margin: [0, 3, 0, 3] },
    { text: '', fillColor: '#e5e7eb', margin: [0, 3, 0, 3] },
    { text: totalLineDisc > 0 ? money(totalLineDisc) : DASH, alignment: 'right', bold: true, fillColor: '#e5e7eb', margin: [0, 3, 0, 3] },
    { text: money(itemsNetTotal), alignment: 'right', bold: true, fillColor: '#e5e7eb', margin: [0, 3, 0, 3] },
  ]);

  const itemsLayout = {
    hLineWidth: (i, node) => (i === 0 || i === 1 || i === node.table.body.length - 1 || i === node.table.body.length ? 0 : 0.4),
    vLineWidth: () => 0,
    hLineColor: () => '#e2e8f0',
    paddingLeft: () => 5,
    paddingRight: () => 5,
    paddingTop: () => 4,
    paddingBottom: () => 4,
  };

  // Bottom left: Terms, Bank, QR, Notes
  const leftStack = [];
  if (inv.terms) {
    leftStack.push({ text: 'TERMS AND CONDITIONS', bold: true, fontSize: 7.5, margin: [0, 0, 0, 2] });
    leftStack.push({ text: inv.terms, fontSize: 7, color: '#222222', margin: [0, 0, 0, 10] });
  }
  if (hasBank) {
    leftStack.push({ text: 'BANK DETAILS', bold: true, fontSize: 7.5, margin: [0, 0, 0, 3] });
    leftStack.push({
      table: {
        widths: [58, '*'],
        body: [
          [{ text: 'Name:', color: '#333333' }, bank.holderName || co.name || DASH],
          [{ text: 'IFSC Code:', color: '#333333' }, bank.ifsc || DASH],
          [{ text: 'Account No:', color: '#333333' }, bank.accountNumber || DASH],
          [{ text: 'Bank:', color: '#333333' }, bank.branch || DASH],
        ],
      },
      layout: 'noBorders',
      margin: [0, 0, 0, 10],
    });
  }
  if (images.qr || bank.upiId) {
    leftStack.push({ text: 'PAYMENT QR CODE', bold: true, fontSize: 7.5, margin: [0, 0, 0, 3] });
    const qrCols = [{
      width: 'auto',
      stack: [
        { text: 'UPI ID:', fontSize: 7 },
        { text: bank.upiId || DASH, bold: true, fontSize: 7.5 },
      ],
    }];
    if (images.qr) qrCols.push({ image: images.qr, fit: [64, 64], width: 68 });
    leftStack.push({ columns: qrCols, columnGap: 12, margin: [0, 0, 0, 8] });
  }
  if (inv.notes) {
    leftStack.push({ text: 'NOTES', bold: true, fontSize: 7.5, margin: [0, 4, 0, 2] });
    leftStack.push({ text: inv.notes, fontSize: 7, color: '#222222' });
  }

  // Bottom right: Summary, Words, Signature
  const summaryBody = [];
  if (billDiscount > 0) summaryBody.push([{ text: 'Bill Discount', color: '#333333' }, { text: `− ${money(billDiscount)}`, alignment: 'right' }]);
  allCharges.forEach((ch) => summaryBody.push([{ text: ch.label || 'Charge', color: '#333333' }, { text: money(ch.amount), alignment: 'right' }]));
  if (inv.roundOff != null && Number(inv.roundOff) !== 0) {
    const sign = Number(inv.roundOff) > 0 ? '+ ' : '− ';
    summaryBody.push([{ text: 'Round Off', color: '#333333' }, { text: `${sign}${money(Math.abs(Number(inv.roundOff)))}`, alignment: 'right' }]);
  }
  summaryBody.push([{ text: 'Total Amount', bold: true }, { text: money(inv.total), bold: true, alignment: 'right' }]);
  summaryBody.push([{ text: 'Received Amount', color: '#333333' }, { text: money(received), alignment: 'right' }]);
  summaryBody.push([{ text: 'Balance', bold: true }, { text: money(balance), bold: true, alignment: 'right' }]);
  // The same two rows the screen prints, kept in step with it by hand —
  // this is a second rendering of one bill, and a row added to only one of
  // them is a bill that does not match its own PDF.
  if (inv.previousBalance != null && inv.currentBalance != null) {
    summaryBody.push([{ text: 'Previous Balance', color: '#333333' }, { text: money(inv.previousBalance), alignment: 'right' }]);
    summaryBody.push([{ text: 'Current Balance', bold: true }, { text: money(inv.currentBalance), bold: true, alignment: 'right' }]);
  }

  const rightStack = [
    {
      table: { widths: ['*', 'auto'], body: summaryBody },
      layout: {
        hLineWidth: (i, node) => (i === 0 || i === node.table.body.length ? 0.6 : 0.4),
        vLineWidth: () => 0,
        hLineColor: (i, node) => (i === 0 || i === node.table.body.length ? '#6b7280' : '#d1d5db'),
        paddingLeft: () => 0,
        paddingRight: () => 0,
        paddingTop: () => 4,
        paddingBottom: () => 4,
      },
    },
    { text: 'Total Amount (in words)', bold: true, alignment: 'right', margin: [0, 12, 0, 2], fontSize: 7.5 },
    { text: words, alignment: 'right', fontSize: 7.5, color: '#222222' },
  ];

  const signStack = [];
  if (images.signature) signStack.push({ image: images.signature, fit: [100, 38], alignment: 'right', margin: [0, 0, 0, 4] });
  signStack.push({ text: 'Authorised Signature for', bold: true, alignment: 'right', fontSize: 7.5 });
  signStack.push({ text: inv.authorizedSignatory || co.name || DASH, bold: true, alignment: 'right', fontSize: 7.5 });
  rightStack.push({ stack: signStack, margin: [0, 18, 0, 0] });

  const content = [
    {
      columns: [headerLeft, headerRight],
      columnGap: 14,
      ...(first ? {} : { pageBreak: 'before' }),
    },
    ...billToBlock,
    {
      table: { widths: [26, '*', 54, 48, 52, 62], body: itemBody },
      layout: itemsLayout,
      margin: [0, 12, 0, 0],
    },
    {
      columns: [
        { width: '54%', stack: leftStack },
        { width: '46%', stack: rightStack },
      ],
      columnGap: 18,
      margin: [0, 14, 0, 0],
    },
    ...enclosures(v, images),
  ];
  return content;
}

/** One sheet of the bill. */
function onePage(v, images, copy, first) {
  if (v.isCash) return oneCashPage(v, images, copy, first);
  const head = [{ text: v.title, bold: true, fontSize: 10 }];
  if (copy) head.push({ text: copy, fontSize: 6.5, color: '#444444', margin: [8, 2, 0, 0] });

  const content = [{
    columns: head,
    columnGap: 0,
    margin: [0, 0, 0, 4],
    ...(first ? {} : { pageBreak: 'before' }),
  }];
  // A composition dealer must state that it cannot collect tax; a
  // reverse-charge supply must say the recipient pays it. Required wording.
  if (v.inv.taxNote) {
    content.push({ text: String(v.inv.taxNote).toUpperCase(), bold: true, fontSize: 6.8, margin: [0, 0, 0, 4] });
  }
  content.push(headerTable(v, images));
  content.push(partyTable(v));
  content.push(itemsTable(v));
  const hsn = hsnTable(v);
  if (hsn) content.push(hsn);
  content.push(boxed('Total Amount (in words)', v.words));
  content.push(bankTable(v, images));
  content.push(termsTable(v, images));
  if (v.inv.notes) content.push(boxed('Notes', v.inv.notes));
  content.push(...enclosures(v, images));
  return content;
}

/**
 * The pdfmake document for this bill. Pure — give it a derived view and the
 * pictures, and it builds the same definition every time, which is what makes
 * it testable without a PDF engine.
 */
export function buildInvoiceDocDefinition(v, images = {}) {
  const content = [];
  v.copies.forEach((copy, i) => content.push(...onePage(v, images, copy, i === 0)));

  const doc = {
    pageSize: 'A4',
    pageMargins: [22, 22, 22, 22],
    defaultStyle: { fontSize: 7, color: INK, lineHeight: 1.12 },
    content,
  };
  // A cancelled invoice still prints — it is part of the series — but must not
  // be mistakable for a live bill.
  if (v.cancelled) {
    doc.watermark = { text: 'CANCELLED', color: '#dc2626', opacity: 0.18, bold: true };
  }
  return doc;
}

/**
 * Write the bill to a PDF and hand it to the browser's downloader.
 *
 * @param {object} invoice the stored invoice
 * @param {number} [copiesWanted] sheets to print; omitted means this kind's default
 * @param {string} filename what to save it as, without the extension
 */
export async function downloadInvoicePdf(invoice, copiesWanted, filename) {
  const v = deriveInvoiceView(invoice, copiesWanted != null ? copiesWanted : defaultCopyCount(invoice));
  const [pdfMake, images] = await Promise.all([
    loadPdfMake(),
    collectInvoiceImages(v),
  ]);
  const cleanName = String(filename || invoice?.invoiceNo || 'invoice').replace(/[\\/:*?"<>|]+/g, '-');
  const name = cleanName.toLowerCase().endsWith('.pdf') ? cleanName : `${cleanName}.pdf`;
  const pdf = pdfMake.createPdf(buildInvoiceDocDefinition(v, images));
  if (typeof pdf.getBlob === 'function') {
    await new Promise((resolve, reject) => {
      try {
        pdf.getBlob((blob) => {
          try {
            const url = URL.createObjectURL(blob);
            const a = document.createElement('a');
            a.href = url;
            a.download = name;
            document.body.appendChild(a);
            a.click();
            a.remove();
            setTimeout(() => URL.revokeObjectURL(url), 1000);
            resolve();
          } catch (err) {
            reject(err);
          }
        });
      } catch (err) {
        reject(err);
      }
    });
  } else {
    pdf.download(name);
  }
  return name;
}

export default downloadInvoicePdf;
