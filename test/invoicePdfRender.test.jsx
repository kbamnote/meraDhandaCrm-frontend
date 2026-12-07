/**
 * The definition, through the real engine.
 *
 * Everything else about the PDF is checked on the document definition, which is
 * fast and says what the bill says. This one actually renders it, because the
 * way this feature failed before was at the very last step: pdfmake accepts a
 * definition all the way through layout and only then throws — on a missing
 * font, a row whose cells do not match its columns, an image it cannot decode.
 * So a bill carrying most of the optional furniture at once is rendered here,
 * where that failure cannot reach a customer.
 *
 * It needs pdfmake's node printer and the fonts on disk, which is why this is
 * the only test here that touches either.
 */
import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildInvoiceDocDefinition } from '../src/components/common/invoicePdf';
import { deriveInvoiceView } from '../src/components/common/invoiceView';

const INV = {
  type: 'invoice', invoiceNo: 'MW-26-27-169', clientName: 'CALIBER MINING AND LOGISTICS LIMITED',
  clientGstNo: '27AABCU9603R1ZX', clientAddress: 'Plot 14, MIDC, Nagpur', clientPhone: '9822000000',
  date: '2026-12-01', dueDate: '2026-12-31', gstRate: 18, interState: false,
  approvedBy: 'Abid', eventType: 'Shop', salesPerson: 'Raju', deliveryType: 'Pickup',
  company: {
    name: 'MR PRINT WORLD', address: 'Sitabuldi, Nagpur', gstNo: '27AAAAA0000A1Z5',
    phone: '9876543210', email: 'orders@mrprintworld.in', pan: 'AAAAA0000A',
  },
  bank: {
    holderName: 'MR PRINT WORLD', ifsc: 'HDFC0000123', accountNumber: '50200012345678',
    branch: 'HDFC Sitabuldi', upiId: 'mrprint@okhdfcbank',
  },
  terms: 'Payment within 30 days.\nGoods once sold are not returnable.',
  items: [
    {
      name: 'Flex Banner', description: '8x4 outdoor', hsn: '4911', qty: 2, rate: 500,
      amount: 1000, taxable: 900, tax: 162, itemDiscount: 100,
      jobCategory: 'Flex', length: 8, width: 4, area: 32, unit: 'sqft', rateOn: 'area',
      extras: [{ label: 'Transport', value: 'Site', amount: 50 }],
    },
    { name: 'Visiting Cards', hsn: '4909', qty: 1000, rate: 0.9, amount: 900, taxable: 900, tax: 45, taxRate: 5 },
  ],
  additionalCharges: [{ label: 'Freight', amount: 50, taxRate: 5 }, { label: 'Packing', amount: 30 }],
  billDiscount: 20, discountMode: 'after', roundOff: 0.4, cgst: 105.75, sgst: 105.75,
  subtotal: 1900, taxableValue: 1850, total: 2177,
  notes: 'Artwork approved on WhatsApp.',
};

describe('the engine accepts the definition', () => {
  it('renders a full bill to three sheets, one per copy', async () => {
    const fonts = (await import('pdfmake/build/vfs_fonts')).default;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdpdf-'));
    Object.entries(fonts).forEach(([name, b64]) => {
      fs.writeFileSync(path.join(dir, name), Buffer.from(b64, 'base64'));
    });
    const { default: PdfPrinter } = await import('pdfmake/src/printer.js');
    const printer = new PdfPrinter({
      Roboto: {
        normal: path.join(dir, 'Roboto-Regular.ttf'),
        bold: path.join(dir, 'Roboto-Medium.ttf'),
        italics: path.join(dir, 'Roboto-Italic.ttf'),
        bolditalics: path.join(dir, 'Roboto-MediumItalic.ttf'),
      },
    });

    const pdf = printer.createPdfKitDocument(buildInvoiceDocDefinition(deriveInvoiceView(INV, 3), {}));
    const chunks = [];
    await new Promise((resolve, reject) => {
      pdf.on('data', (d) => chunks.push(d));
      pdf.on('end', resolve);
      pdf.on('error', reject);
      pdf.end();
    });
    const buf = Buffer.concat(chunks);
    fs.rmSync(dir, { recursive: true, force: true });

    expect(buf.subarray(0, 5).toString()).toBe('%PDF-');
    expect(buf.length).toBeGreaterThan(20000);
    // Three designated copies, one sheet each — a bill this full must not
    // spill onto a fourth page.
    const count = buf.toString('latin1').match(/\/Count (\d+)/);
    expect(count && count[1]).toBe('3');
  }, 60000);
});
