import { describe, it, expect } from 'vitest';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { buildInvoiceDocDefinition } from '../src/components/common/invoicePdf';
import { deriveInvoiceView } from '../src/components/common/invoiceView';

const OUT = 'C:/Users/Lenovo/AppData/Local/Temp/claude/8dd444f681913a9f/71950293-9ee8-4555-9bf7-41866ff74326/scratchpad/bill-preview.pdf';

const INV = {
  type: 'invoice', invoiceNo: 'MW-26-27-169', clientName: 'CALIBER MINING AND LOGISTICS LIMITED',
  clientGstNo: '27AABCU9603R1ZX', clientAddress: 'Plot 14, MIDC, Nagpur', clientPhone: '9822000000',
  date: '2026-12-01', dueDate: '2026-12-31', gstRate: 18, interState: false,
  approvedBy: 'Abid', eventType: 'Shop', salesPerson: 'Raju', deliveryType: 'Pickup from shop',
  poNumber: 'PO-5521', ewayBillNo: '881234567890',
  company: {
    name: 'MR PRINT WORLD', address: 'Shop 4, Sitabuldi Main Road, Nagpur 440012',
    gstNo: '27AAAAA0000A1Z5', phone: '9876543210', email: 'orders@mrprintworld.in', pan: 'AAAAA0000A',
  },
  bank: {
    holderName: 'MR PRINT WORLD', ifsc: 'HDFC0000123', accountNumber: '50200012345678',
    branch: 'HDFC Sitabuldi', upiId: 'mrprint@okhdfcbank',
  },
  terms: 'Payment within 30 days.\nGoods once sold are not returnable.\nSubject to Nagpur jurisdiction.',
  items: [
    {
      name: 'Flex Banner', description: '8x4 outdoor, eyelets', hsn: '4911', qty: 2, rate: 500,
      amount: 1000, taxable: 900, tax: 162, itemDiscount: 100,
      jobCategory: 'Flex', length: 8, width: 4, area: 32, unit: 'sqft', rateOn: 'area',
      extras: [{ label: 'Transport', value: 'Site', amount: 50 }],
    },
    { name: 'Visiting Cards', hsn: '4909', qty: 1000, rate: 0.9, amount: 900, taxable: 900, tax: 45, taxRate: 5 },
  ],
  additionalCharges: [{ label: 'Freight', amount: 50, taxRate: 5 }, { label: 'Packing', amount: 30 }],
  billDiscount: 20, discountMode: 'after', roundOff: 0.4, cgst: 105.75, sgst: 105.75,
  subtotal: 1900, taxableValue: 1850, total: 2177,
  notes: 'Artwork approved on WhatsApp 28/11.',
};

describe('preview', () => {
  it('writes one', async () => {
    const fonts = (await import('pdfmake/build/vfs_fonts')).default;
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'mdpdf-'));
    Object.entries(fonts).forEach(([n, b]) => fs.writeFileSync(path.join(dir, n), Buffer.from(b, 'base64')));
    const { default: PdfPrinter } = await import('pdfmake/src/printer.js');
    const printer = new PdfPrinter({
      Roboto: {
        normal: path.join(dir, 'Roboto-Regular.ttf'), bold: path.join(dir, 'Roboto-Medium.ttf'),
        italics: path.join(dir, 'Roboto-Italic.ttf'), bolditalics: path.join(dir, 'Roboto-MediumItalic.ttf'),
      },
    });
    const pdf = printer.createPdfKitDocument(buildInvoiceDocDefinition(deriveInvoiceView(INV, 1), {}));
    const chunks = [];
    await new Promise((res, rej) => { pdf.on('data', (d) => chunks.push(d)); pdf.on('end', res); pdf.on('error', rej); pdf.end(); });
    fs.writeFileSync(OUT, Buffer.concat(chunks));
    expect(true).toBe(true);
  }, 60000);
});
