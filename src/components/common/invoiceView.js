/**
 * invoiceView — everything the invoice document is DERIVED from.
 *
 * The bill is rendered twice: as the on-screen A4 page (InvoiceDocument) and as
 * a real PDF file (invoicePdf). Those are two different renderings of one
 * document, and the one thing they must never disagree about is the numbers —
 * a PDF whose tax rows differ from the sheet the customer was handed is worse
 * than no PDF at all. So every figure, flag and label either of them prints is
 * computed here, once, and both consume the result.
 *
 * Nothing in here renders. It is a pure function of the stored invoice, and the
 * invoice's own snapshot (inv.company, inv.bank, inv.terms, …) is what it reads,
 * so reprinting an old bill shows the business as it was when it was issued.
 */
import { amountInWords } from './amountInWords';
import { stateFromGstin, stateCodeFromGstin, codeForState } from '../../utils/gstState';

export const COPIES = ['ORIGINAL FOR RECIPIENT', 'DUPLICATE FOR TRANSPORTER', 'TRIPLICATE FOR SUPPLIER'];

/**
 * A cash / non-GST bill has no statutory copy set — rule 46 is about the tax
 * invoice. So extra copies of one are just extra copies: numbered, not
 * designated, because "ORIGINAL FOR RECIPIENT" on a bill of supply claims a
 * standing the document does not have.
 */
export const PLAIN_COPIES = ['ORIGINAL', 'DUPLICATE', 'TRIPLICATE'];

/**
 * A DELIVERY CHALLAN has its own copy set, and it is not the invoice's.
 *
 * Rule 55(2) names three: original for the CONSIGNEE, duplicate for the
 * TRANSPORTER, triplicate for the CONSIGNOR. Rule 46's wording — "original for
 * recipient … triplicate for supplier" — belongs to the tax invoice, and a
 * challan carrying it is describing itself as a document it is not. The
 * transporter copy is the one that gets checked at a checkpost, so this is
 * worth getting right.
 */
export const CHALLAN_COPIES = ['ORIGINAL FOR CONSIGNEE', 'DUPLICATE FOR TRANSPORTER', 'TRIPLICATE FOR CONSIGNOR'];

/** How many sheets this kind prints when nobody has chosen. */
export const defaultCopyCount = (inv) => ((inv && (inv.type === 'sales_return' || inv.type === 'credit_note' || inv.type === 'purchase_return' || inv.type === 'debit_note')) || isNonGstDoc(inv) ? 1 : 3);

export const MAX_COPIES = 3;

export const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;
export const money = (n) => '₹ ' + round2(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });
export const plain = (n) => round2(n).toLocaleString('en-IN', { minimumFractionDigits: 0, maximumFractionDigits: 2 });

function itemColumns({ isCash, hasWeight, hasJob, showGstCol, showQuantity }) {
  const columns = [
    { key: 'sno', head: 'S.NO.', width: 17 },
    { key: 'category', head: 'JOB CATEGORY', width: 40, align: 'left' },
    { key: 'name', head: 'PARTICULAR', width: '*', align: 'left' },
    { key: 'length', head: 'LENGTH', width: 24 },
    { key: 'width', head: 'WIDTH', width: 22 },
  ];
  if (hasWeight) columns.push({ key: 'weight', head: 'WT.', width: 20 });
  if (showQuantity) columns.push({ key: 'qty', head: 'QTY', width: 23 });
  columns.push(
    { key: 'area', head: 'AREA', width: 25 },
    { key: 'unit', head: 'UNIT', width: 23 },
    { key: 'hsn', head: 'HSN CODE', width: 34 },
    { key: 'rate', head: 'RATE', width: 31, align: 'right' },
    { key: 'amount', head: 'AMOUNT', width: 44, align: 'right' },
    { key: 'disc', head: 'DISCOUNT ₹/%', width: 34, align: 'right' },
  );
  if (!isCash && showGstCol) columns.push({ key: 'gst', head: 'GST', width: 19 });
  if (!isCash && hasJob) {
    columns.push({ key: 'taxAmt', head: 'TAX AMT', width: 33, align: 'right' });
    columns.push({ key: 'gtotal', head: 'G TOTAL', width: 44, align: 'right' });
  }
  return columns;
}

/**
 * A quotation is read by a customer, so it leaves out the columns that no line
 * on it fills in, and writes the unit beside the quantity: "2,000 PCS".
 */
function quoteColumns(columns, items, lineDisc) {
  const filled = {
    category: (it) => String(it.jobCategory || '').trim(),
    length: (it) => Number(it.length) > 0,
    width: (it) => Number(it.width) > 0,
    area: (it) => Number(it.area) > 0,
    disc: (it) => lineDisc(it) > 0,
  };
  // The room those columns gave up: an 8-digit HSN code then fits on one line.
  const wide = { sno: 26, qty: 52, hsn: 48, rate: 38, amount: 50 };
  const hasQty = columns.some(({ key }) => key === 'qty');
  return columns
    .filter(({ key }) => !(key === 'unit' && hasQty) && (!filled[key] || items.some((it) => it && filled[key](it))))
    .map((column) => (wide[column.key] ? { ...column, width: wide[column.key] } : column));
}

/** The box at the top right of a quotation: rows of [label, value, columns it spans]. */
function quoteMetaRows(inv) {
  const rows = [
    [['Quotation No.', inv.invoiceNo, 2], ['Quotation Date', fmtDate(inv.date), 1]],
    [['Approved By', inv.approvedBy, 1], ['Sales Person', inv.salesPerson, 1], ['Delivery Type', inv.deliveryType, 1]],
  ];
  if (inv.eventType || inv.dueDate) rows.push([['Event Type', inv.eventType, 2], ['Due Date', fmtDate(inv.dueDate), 1]]);
  if (inv.ewayBillNo || inv.poNumber) rows.push([['E-Way Bill No.', inv.ewayBillNo, 2], ['P.O. No.', inv.poNumber, 1]]);
  return rows.map((row) => row.map(([label, value, span]) => [label, value || '—', span]));
}

export function itemValue(v, key, it, index) {
  switch (key) {
    case 'sno': return String(index + 1);
    case 'name': return it.name || '—';
    case 'category': return it.jobCategory || '—';
    case 'length':
    case 'width':
    case 'weight':
    case 'area': return Number(it[key]) > 0 ? plain(it[key]) : '—';
    case 'qty': return v.isQuote && it.unit ? `${plain(it.qty)} ${it.unit}` : plain(it.qty);
    case 'unit': return it.unit || '—';
    case 'rate': return plain(it.rate);
    case 'amount': return plain(v.lineNet(it));
    case 'hsn': return it.hsn || '—';
    case 'disc': return v.lineDisc(it) > 0 ? v.discLabel(it) : '—';
    case 'gst': return `${v.lineRate(it)}%`;
    case 'taxAmt': return plain(v.lineTax(it));
    case 'gtotal': return plain(round2(v.lineNet(it) + v.lineTax(it)));
    default: return '';
  }
}

export function fmtDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(dt.getDate())}/${p(dt.getMonth() + 1)}/${dt.getFullYear()}`;
}

// Public UPI intent string — most Indian payment apps can scan this directly.
// Rendered through a QR image service only when a UPI ID is configured.
export function upiQrUrl(inv) {
  const upi = inv?.bank?.upiId;
  if (!upi) return null;
  const payee = inv?.company?.name || inv?.bank?.holderName || '';
  const intent = `upi://pay?pa=${encodeURIComponent(upi)}&pn=${encodeURIComponent(payee)}&am=${round2(inv.total)}&cu=INR`;
  return `https://api.qrserver.com/v1/create-qr-code/?size=180x180&data=${encodeURIComponent(intent)}`;
}

/**
 * Whether this document charges GST — the half of the rule that decides how
 * it is DRAWN.
 *
 * It must agree with `isNonGstDoc` in the backend's config/invoiceKinds.js.
 * A cash bill never charges GST. An offer — a quotation or a proforma —
 * charges it or not according to what was chosen when it was raised, and
 * that choice is stored on the document, so a reprint shows what was sent.
 *
 * Without this a flat-priced quotation still printed CGST and SGST rows and
 * an HSN summary, every figure in them zero.
 */
const OFFER_KINDS = ['proforma', 'quotation', 'challan', 'sales_return', 'credit_note', 'purchase_return', 'debit_note'];
export const isNonGstDoc = (inv) => {
  const d = inv || {};
  return d.type === 'cash' || (OFFER_KINDS.includes(d.type) && d.nonGst === true);
};

/** The sheets to print, and what each one calls itself. */
export function copyLabels(inv, copiesWanted) {
  if (inv && (inv.type === 'sales_return' || inv.type === 'credit_note' || inv.type === 'purchase_return' || inv.type === 'debit_note')) return [null];
  const isCash = isNonGstDoc(inv);
  const isChallan = inv && inv.type === 'challan';
  const n = Math.round(Number(copiesWanted));
  const labels = isCash ? PLAIN_COPIES : (isChallan ? CHALLAN_COPIES : COPIES);
  if (!Number.isFinite(n) || n < 1) return isCash ? [null] : labels;
  const count = Math.min(MAX_COPIES, n);
  // One copy of a cash bill needs no label at all: there is nothing for it
  // to be the original OF.
  if (isCash && count === 1) return [null];
  return labels.slice(0, count);
}

/**
 * Everything printed on the bill that is not stored on it verbatim.
 *
 * @param {object} invoice the stored invoice
 * @param {number} [copiesWanted] sheets to print; omitted means this kind's default
 */
export function deriveInvoiceView(invoice, copiesWanted) {
  const inv = invoice || {};
  const isCash = isNonGstDoc(inv);
  const isQuote = inv.type === 'quotation';
  // Ruled boxes with Bill To beside Ship To. A quotation is always drawn this
  // way, with or without GST; any other non-GST document is the open sheet.
  const boxed = isQuote || !isCash;
  // A cancelled invoice still prints (it is part of the series) but must not
  // be mistakable for a live bill.
  const cancelled = inv.status === 'void' || inv.voided === true;
  const items = Array.isArray(inv.items) ? inv.items : [];
  // Charges are printed in two places: the ones GST was charged on belong above
  // the tax rows (they are part of what was taxed), the rest below them. One
  // list printed in one place would make the bill fail to add up for a reader
  // checking the tax against the rate.
  const allCharges = Array.isArray(inv.additionalCharges) ? inv.additionalCharges : [];
  // With no GST on the document there are no tax rows for a charge to sit above.
  const chargeTaxed = (ch) => !isCash && (Number(ch.taxRate) || 0) > 0;
  const taxedCharges = allCharges.filter(chargeTaxed);
  const plainCharges = allCharges.filter((ch) => !chargeTaxed(ch));

  // What a line is taxed at. An invoice billed at one rate carries it at the
  // top (`gstRate`) and its lines have none; a bill that mixes rates carries
  // the rate on each line. Reading the line first keeps both kinds correct.
  const lineRate = (it) => (
    it && it.taxRate != null && it.taxRate !== '' ? Number(it.taxRate) || 0 : Number(inv.gstRate) || 0
  );
  // True when the lines do not all share one rate — the tax rows can then no
  // longer be labelled with a single percentage.
  // A charge taxed at a rate of its own counts here too: freight at 5% beside
  // goods at 18% leaves the tax rows with no single percentage to carry.
  const mixedRates = new Set([
    ...items.filter((it) => (Number(it.amount) || 0) > 0).map(lineRate),
    ...taxedCharges.map((ch) => Number(ch.taxRate) || 0),
  ]).size > 1;

  // HSN-wise tax summary — derived here rather than stored, so it always agrees
  // with the line items even for invoices saved before this view existed.
  // Grouped by HSN *and rate*: the same HSN billed at two rates is two rows on
  // GSTR-1, and merging them would misstate the tax.
  const hsnRows = (() => {
    const map = new Map();
    items.forEach((it) => {
      const rate = lineRate(it);
      const hsn = it.hsn || '—';
      const key = `${hsn}|${rate}`;
      const cur = map.get(key) || { hsn, rate, taxable: 0 };
      // A discounted line is reported at its discounted value: GST is charged
      // on that, so the summary has to agree with the tax rows above it.
      // Older invoices carry no per-line `taxable` and were taxed on `amount`.
      cur.taxable = round2(cur.taxable + (Number(it.taxable != null ? it.taxable : it.amount) || 0));
      map.set(key, cur);
    });
    // A charge GST was charged on is part of the taxable value, so it belongs in
    // this summary too — left out, the table's tax would not add up to the tax
    // rows above it. It has no HSN of its own, so it groups with the other
    // unclassified value at its rate.
    taxedCharges.forEach((ch) => {
      const rate = Number(ch.taxRate) || 0;
      const key = `—|${rate}`;
      const cur = map.get(key) || { hsn: '—', rate, taxable: 0 };
      cur.taxable = round2(cur.taxable + (Number(ch.amount) || 0));
      map.set(key, cur);
    });
    return [...map.values()].map((r) => {
      if (inv.interState) {
        const igst = round2((r.taxable * r.rate) / 100);
        return { ...r, igstRate: r.rate, igst, totalTax: igst };
      }
      const half = round2(r.rate / 2);
      const cgst = round2((r.taxable * half) / 100);
      return { ...r, cgstRate: half, cgst, sgstRate: half, sgst: cgst, totalTax: round2(cgst * 2) };
    });
  })();

  const hsnTotals = hsnRows.reduce((a, r) => ({
    taxable: round2(a.taxable + r.taxable),
    cgst: round2(a.cgst + (r.cgst || 0)),
    sgst: round2(a.sgst + (r.sgst || 0)),
    igst: round2(a.igst + (r.igst || 0)),
    totalTax: round2(a.totalTax + r.totalTax),
  }), { taxable: 0, cgst: 0, sgst: 0, igst: 0, totalTax: 0 });

  // A bill discount prints where it was applied: above the tax rows when it
  // reduced the taxable value, below them when the tax was charged first.
  // Invoices issued before the choice existed carry no mode; their numbers say
  // which it was.
  // A taxed charge is inside taxableValue, so it has to come back off before
  // that comparison means anything.
  const taxedChargeValue = round2(taxedCharges.reduce((s, ch) => s + (Number(ch.amount) || 0), 0));
  const discountBeforeTax = inv.discountMode
    ? inv.discountMode === 'before'
    : (inv.taxableValue != null
      && round2((Number(inv.taxableValue) || 0) - taxedChargeValue)
        < round2((Number(inv.subtotal) || 0) - (Number(inv.itemDiscount) || 0)));

  // AMOUNT shows each line after its discount. The Discount row below
  // is the bill-level part only; older invoices, from before per-line
  // discounts, have no billDiscount and their `discount` is all bill-level.
  const lineDisc = (it) => Number(it.itemDiscount) || 0;
  const billDiscount = inv.billDiscount != null ? Number(inv.billDiscount) || 0 : Number(inv.discount) || 0;
  const discLabel = (it) => {
    const discount = lineDisc(it);
    const gross = Number(it.amount) || 0;
    const pct = it.discountType === 'percent' && Number(it.discountValue) > 0
      ? `${plain(it.discountValue)}%`
      : null;
    if (!isCash) return pct || money(discount);
    const effectivePct = pct || (gross > 0 ? `${plain((discount / gross) * 100)}%` : null);
    return effectivePct ? `${money(discount)} (${effectivePct})` : money(discount);
  };
  const jobNum = (it, k) => Number(it && it[k]) || 0;
  const hasJob = items.some((it) => String((it && it.jobCategory) || '').trim()
    || jobNum(it, 'length') > 0 || jobNum(it, 'width') > 0
    || jobNum(it, 'weight') > 0 || jobNum(it, 'area') > 0);
  // Weight is no longer something a bill can be written with — nothing
  // priced from it, so it was a column of dashes. Documents that DO carry
  // one still print it, because a reprint has to show the bill as it was
  // issued.
  const hasWeight = items.some((it) => jobNum(it, 'weight') > 0);
  const lineTax = (it) => round2(Number(it && it.tax) || 0);
  const lineNet = (it) => round2((Number(it && it.amount) || 0) - lineDisc(it) + (Number(it && it.extrasTotal) || 0));
  // On a job card every line states its own rate, because the categories are
  // taxed differently as often as not.
  const showGstCol = mixedRates || hasJob;

  const showQuantity = inv.showQuantity !== false;
  const allColumns = itemColumns({ isCash, hasWeight, hasJob, showGstCol, showQuantity });
  const columns = isQuote ? quoteColumns(allColumns, items, lineDisc) : allColumns;
  const amountKey = !isCash && hasJob ? 'gtotal' : 'amount';
  const amountIndex = columns.findIndex((column) => column.key === amountKey);
  const totalLineDiscount = round2(items.reduce((sum, item) => sum + lineDisc(item), 0));
  const totals = {
    ...(showQuantity && { qty: plain(items.reduce((sum, item) => sum + (Number(item.qty) || 0), 0)) }),
    [amountKey]: money(!boxed ? round2(items.reduce((sum, item) => sum + lineNet(item), 0)) : inv.total),
    ...(isCash && { disc: totalLineDiscount > 0 ? money(totalLineDiscount) : '—' }),
  };
  const totalStart = columns.findIndex(({ key }) => Object.hasOwn(totals, key));
  const halfRate = round2((Number(inv.gstRate) || 0) / 2);
  const qr = upiQrUrl(inv);
  const co = inv.company || {};

  // The party's state and GST code. Read off their GSTIN where there is one
  // (it carries both, so they can never disagree), else fall back to the
  // Place of Supply chosen on the bill — an unregistered customer still has
  // a state.
  const partyState = stateFromGstin(inv.clientGstNo) || inv.placeOfSupply || '';
  const partyStateCode = stateCodeFromGstin(inv.clientGstNo) || codeForState(inv.placeOfSupply);
  const bank = inv.bank || {};

  // The server decides the legal title at issue time and snapshots it, so a
  // reprint keeps the title the document was issued under even if the company
  // later leaves (or joins) the composition scheme. Older invoices predate the
  // field, hence the fallback.
  const title = inv.docTitle
    || (inv.type === 'sales_return' ? 'SALES RETURN'
      : inv.type === 'credit_note' ? 'CREDIT NOTE'
        : inv.type === 'purchase_return' ? 'PURCHASE RETURN'
          : inv.type === 'debit_note' ? 'DEBIT NOTE'
            : inv.type === 'proforma' ? 'PROFORMA INVOICE'
            : inv.type === 'quotation' ? 'QUOTATION / ESTIMATE'
              : isCash ? 'BILL OF SUPPLY' : 'TAX INVOICE');

  // How many sheets, and what each one calls itself. Left alone this is what
  // it always was — three designated copies of a tax invoice, one of a cash
  // bill. `copiesWanted` lets the person printing override it, because who
  // needs the transporter's copy is a fact about the delivery, not the bill.
  const copies = copyLabels(inv, copiesWanted);

  return {
    inv,
    isCash,
    isQuote,
    boxed,
    quoteMeta: isQuote ? quoteMetaRows(inv) : null,
    cancelled,
    items,
    allCharges,
    taxedCharges,
    plainCharges,
    lineRate,
    mixedRates,
    hsnRows,
    hsnTotals,
    discountBeforeTax,
    lineDisc,
    billDiscount,
    discLabel,
    lineTax,
    lineNet,
    columns,
    totalStart,
    amountIndex,
    totals,
    halfRate,
    qr,
    co,
    bank,
    partyState,
    partyStateCode,
    title,
    copies,
    words: amountInWords(inv.total),
    currentBalanceWords: inv.previousBalance != null && inv.currentBalance != null
      ? amountInWords(inv.currentBalance) : null,
  };
}

export default deriveInvoiceView;
