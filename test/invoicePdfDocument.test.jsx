/**
 * The downloaded PDF, as a document.
 *
 * "Download PDF" used to open the browser's print dialog, because a browser
 * will not write a PDF of a page on its own. The bill is now built as a real
 * PDF with pdfmake — which means the bill is rendered twice, and the thing that
 * matters is that the two renderings never disagree about the numbers. Both now
 * derive from invoiceView, and these tests check that what reaches pdfmake says
 * what the sheet says.
 *
 * Also guarded here: the font table. pdfmake fails at the very END of a build
 * when its virtual filesystem is empty ("Roboto-Medium.ttf not found"), and the
 * three PDF downloads in this app were all silently doing nothing because the
 * old `pdfFonts.pdfMake.vfs` key no longer exists in pdfmake 0.2.x.
 */
import { describe, it, expect } from 'vitest';
import { buildInvoiceDocDefinition } from '../src/components/common/invoicePdf';
import { deriveInvoiceView } from '../src/components/common/invoiceView';
import { loadPdfMake } from '../src/components/common/pdfMakeLoader';

const LINES = [
  { name: 'Flex Banner', hsn: '4911', qty: 2, rate: 500, amount: 1000, taxable: 1000, tax: 180 },
];

const GST_BILL = {
  type: 'invoice', invoiceNo: 'MW-26-27-169', clientName: 'CALIBER MINING',
  date: '2026-12-01', items: LINES, gstRate: 18, subtotal: 1000, taxableValue: 1000,
  cgst: 90, sgst: 90, total: 1180,
};

const CASH_BILL = {
  type: 'cash', invoiceNo: 'MW-NG-26-27-007', clientName: 'vipin Kotari',
  date: '2026-12-04', items: [{ name: 'Visiting Cards', qty: 1000, rate: 0.9, amount: 900 }],
  subtotal: 900, total: 900,
};

const build = (inv, copies) => buildInvoiceDocDefinition(deriveInvoiceView(inv, copies), {});
const flat = (inv, copies) => JSON.stringify(build(inv, copies));

/** Every table in the definition, however deeply nested. */
function tables(node, out = []) {
  if (Array.isArray(node)) { node.forEach((n) => tables(n, out)); return out; }
  if (!node || typeof node !== 'object') return out;
  if (node.table) out.push(node.table);
  Object.values(node).forEach((val) => tables(val, out));
  return out;
}

describe('pdfmake has its fonts', () => {
  it('finds the font table whatever shape the build ships', async () => {
    const pdfMake = await loadPdfMake();
    // Empty, and every download in the app fails at the last step with
    // "Roboto-Medium.ttf not found in virtual file system".
    expect(pdfMake.vfs).toBeTruthy();
    expect(Object.keys(pdfMake.vfs)).toContain('Roboto-Regular.ttf');
    expect(Object.keys(pdfMake.vfs)).toContain('Roboto-Medium.ttf');
  });
});

describe('what the file says', () => {
  it('prints the current balance in words after the bill amount in words', () => {
    for (const bill of [CASH_BILL, GST_BILL]) {
      const text = flat({ ...bill, total: 1680, previousBalance: 3361, currentBalance: 5041 }, 1);
      const total = text.indexOf('One Thousand Six Hundred Eighty Rupees Only');
      const balance = text.indexOf('Five Thousand Forty One Rupees Only');
      expect(total).toBeGreaterThan(-1);
      expect(balance).toBeGreaterThan(total);
      expect(text).toContain('Current Balance (in words)');
      expect(text).toContain('Previous Balance');
      expect(text).toContain('₹ 5,041');
    }
    expect(flat(CASH_BILL, 1)).not.toContain('Current Balance (in words)');
    expect(flat(GST_BILL, 1)).not.toContain('Current Balance (in words)');
  });

  it('is an A4 bill carrying its own number, party and lines', () => {
    const doc = build(GST_BILL, 1);
    expect(doc.pageSize).toBe('A4');
    const s = JSON.stringify(doc);
    expect(s).toContain('TAX INVOICE');
    expect(s).toContain('MW-26-27-169');
    expect(s).toContain('CALIBER MINING');
    expect(s).toContain('Flex Banner');
    expect(s).toContain('4911');
  });

  it('charges the tax the invoice charged, split the way the sheet splits it', () => {
    const s = flat(GST_BILL, 1);
    expect(s).toContain('CGST@9%');
    expect(s).toContain('SGST@9%');
    expect(s).not.toContain('IGST');
    // The figures themselves, not just the labels.
    expect(s).toContain('₹ 90');
    expect(s).toContain('₹ 1,180');
  });

  it('charges IGST on an out-of-state supply', () => {
    const s = flat({ ...GST_BILL, interState: true, igst: 180, cgst: 0, sgst: 0 }, 1);
    expect(s).toContain('IGST@18%');
    expect(s).not.toContain('CGST');
  });

  it('carries the HSN-wise summary a tax invoice has to show', () => {
    const s = flat(GST_BILL, 1);
    expect(s).toContain('HSN/SAC');
    expect(s).toContain('Taxable Value');
    expect(s).toContain('Total Tax Amount');
  });

  it('leaves tax and the HSN summary off a non-GST bill', () => {
    const s = flat(CASH_BILL, 1);
    expect(s).toContain('BILL OF SUPPLY');
    expect(s).toContain('Visiting Cards');
    expect(s).not.toContain('CGST');
    expect(s).not.toContain('HSN/SAC');
  });

  it('says the amount in words, because the bill does', () => {
    expect(flat(CASH_BILL, 1)).toContain('Nine Hundred');
  });

  it('stamps a cancelled bill so it cannot pass for a live one', () => {
    const doc = build({ ...GST_BILL, status: 'void' }, 1);
    expect(doc.watermark.text).toBe('CANCELLED');
    expect(build(GST_BILL, 1).watermark).toBeUndefined();
  });
});

describe('how many sheets', () => {
  const breaks = (inv, copies) => flat(inv, copies).split('"pageBreak":"before"').length - 1;

  it('a tax invoice writes its three designated copies by default', () => {
    const s = flat(GST_BILL);
    expect(s).toContain('ORIGINAL FOR RECIPIENT');
    expect(s).toContain('DUPLICATE FOR TRANSPORTER');
    expect(s).toContain('TRIPLICATE FOR SUPPLIER');
    // Two breaks for three sheets: the first one starts the file.
    expect(breaks(GST_BILL)).toBe(2);
  });

  it('a cash bill writes one sheet with nothing claimed on it', () => {
    expect(breaks(CASH_BILL)).toBe(0);
    expect(flat(CASH_BILL)).not.toContain('ORIGINAL FOR RECIPIENT');
  });

  it('numbers extra copies of a cash bill instead of designating them', () => {
    const s = flat(CASH_BILL, 2);
    expect(s).toContain('ORIGINAL');
    expect(s).toContain('DUPLICATE');
    expect(s).not.toContain('ORIGINAL FOR RECIPIENT');
  });
});

describe('the tables hold together', () => {
  /*
   * pdfmake does not forgive a row with the wrong number of cells — the table
   * silently renders wrong, or the build throws. The tax, discount and total
   * rows span the item columns, including optional weight and GST columns.
   */
  const everyRowFull = (inv) => {
    tables(build(inv, 1).content).forEach((t) => {
      const cols = t.widths.length;
      t.body.forEach((row, i) => {
        expect(row.length, `row ${i} of a ${cols}-column table`).toBe(cols);
      });
    });
  };

  it('on a plain bill', () => everyRowFull(GST_BILL));
  it('on a non-GST bill', () => everyRowFull(CASH_BILL));

  it.each([GST_BILL, CASH_BILL])('omits the quantity column and its total in the $type PDF', (bill) => {
    const invoice = { ...bill, showQuantity: false, items: [{ ...bill.items[0], qty: 73 }] };
    const table = tables(build(invoice, 1).content).find((t) => t.body[0][0]?.text === 'S.NO.');
    expect(JSON.stringify(table.body)).not.toContain('"text":"73"');
    expect(table.body[0].map((cell) => cell.text)).not.toContain('QTY');
    expect(table.body.at(-1).some((cell) => cell.text?.startsWith('₹'))).toBe(true);
    everyRowFull(invoice);
  });

  it('places size, area, and unit in separate columns for both GST and cash bills', () => {
    const job = {
      ...GST_BILL,
      items: [{
        name: 'Vinyl Print', jobCategory: 'Vinyl', length: 8, width: 4, area: 32,
        unit: 'sqft', rateOn: 'area', qty: 1, rate: 7, amount: 224, taxable: 224, tax: 40.32,
      }],
      total: 264.32,
    };
    for (const invoice of [job, { ...job, type: 'cash' }]) {
      const table = tables(build(invoice, 1).content).find((t) => t.body[0][0]?.text === 'S.NO.');
      const head = table.body[0].map((cell) => cell.text);
      const row = table.body[1];
      const text = (label) => row[head.indexOf(label)].text;
      expect(head.slice(0, 8)).toEqual(['S.NO.', 'JOB CATEGORY', 'PARTICULAR', 'LENGTH', 'WIDTH', 'QTY', 'AREA', 'UNIT']);
      expect(head.slice(8, 11)).toEqual(['HSN CODE', 'RATE', 'AMOUNT']);
      expect(text('JOB CATEGORY')).toBe('Vinyl');
      expect(text('LENGTH')).toBe('8');
      expect(text('WIDTH')).toBe('4');
      expect(text('AREA')).toBe('32');
      expect(text('UNIT')).toBe('sqft');
      everyRowFull(invoice);
    }
  });

  it('with per-line discounts, a weight, and charges above and below the tax', () => {
    const messy = {
      ...GST_BILL,
      items: [
        { name: 'A', qty: 1, rate: 100, amount: 100, taxable: 90, tax: 16.2, itemDiscount: 10, weight: 2, jobCategory: 'Board' },
        { name: 'B', qty: 1, rate: 200, amount: 200, taxable: 200, tax: 10, taxRate: 5 },
      ],
      additionalCharges: [
        { label: 'Freight', amount: 50, taxRate: 5 },
        { label: 'Packing', amount: 30 },
      ],
      billDiscount: 20, discountMode: 'after', roundOff: 0.4, total: 386.6,
    };
    const s = flat(messy, 1);
    expect(s).toContain('Freight');
    expect(s).toContain('Packing');
    expect(s).toContain('Round Off');
    expect(s).toContain('Discount');
    everyRowFull(messy);
  });
});
