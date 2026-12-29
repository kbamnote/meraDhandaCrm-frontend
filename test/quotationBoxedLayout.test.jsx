/**
 * The quotation prints as the shop's sample does: ruled boxes, its own number
 * and date, Bill To with address and mobile beside Ship To. With GST or
 * without, on the page and in the PDF.
 */
import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import InvoiceDocument from '../src/components/common/InvoiceDocument.jsx';
import { deriveInvoiceView } from '../src/components/common/invoiceView.js';
import { buildInvoiceDocDefinition } from '../src/components/common/invoicePdf.js';

const QUOTE = {
  type: 'quotation', nonGst: true, invoiceNo: 'QT-1', date: '2026-12-28', total: 7750, subtotal: 7700,
  clientName: 'Ezzy', clientAddress: '12 MG Road', clientPhone: '9812345678',
  approvedBy: 'Aniket', salesPerson: 'Abid', deliveryType: 'Porter',
  company: { name: 'Shop', gstNo: '27AARCM9639F1ZS' },
  additionalCharges: [{ label: 'Packing', amount: 50 }],
  items: [{ name: 'Special VC', qty: 1000, unit: 'PCS', rate: 2.2, amount: 2200 }, { name: 'Brochure', qty: 1000, unit: 'PCS', rate: 5.5, amount: 5500, hsn: '4901' }],
};
const pdf = (q) => JSON.stringify(buildInvoiceDocDefinition(deriveInvoiceView(q, 1), {}));

describe('a quotation without GST', () => {
  it('has the boxes, the customer’s details and no tax rows', () => {
    const { container } = render(<InvoiceDocument invoice={QUOTE} copies={1} />);
    const text = container.textContent;
    ['Quotation No.', 'Quotation Date', 'Approved By', 'Sales Person', 'Delivery Type', 'BILL TO', 'SHIP TO',
      '12 MG Road', '9812345678', '1,000 PCS', 'Packing'].forEach((s) => expect(text).toContain(s));
    expect(text).not.toMatch(/CGST|SGST|Invoice No\.|HSN\/SAC/);
    expect(container.querySelector('.inv-items-total').textContent).toContain('₹ 7,750');
  });

  it('says the same in the PDF', () => {
    const text = pdf(QUOTE);
    ['Quotation No.', 'Sales Person', 'SHIP TO', '12 MG Road', '9812345678', '1,000 PCS', 'Packing', '₹ 7,750'].forEach((s) => expect(text).toContain(s));
    expect(text).not.toMatch(/CGST|SGST|Invoice No\./);
  });

  it('leaves out columns nothing fills in, and keeps the ones that are used', () => {
    const keys = (q) => deriveInvoiceView(q).columns.map((c) => c.key);
    expect(keys(QUOTE)).toEqual(['sno', 'name', 'qty', 'hsn', 'rate', 'amount']);
    expect(keys({ ...QUOTE, items: [{ ...QUOTE.items[0], length: 4, itemDiscount: 10 }] })).toEqual(expect.arrayContaining(['length', 'disc']));
    expect(keys({ ...QUOTE, showQuantity: false })).toContain('unit');
  });
});

it('a quotation with GST keeps its tax rows', () => {
  const q = { ...QUOTE, nonGst: false, gstRate: 18, cgst: 693, sgst: 693 };
  render(<InvoiceDocument invoice={q} copies={1} />);
  expect(screen.getByText('CGST@9%')).toBeTruthy();
  expect(pdf(q)).toContain('SGST@9%');
});

it('leaves a cash bill and a tax invoice as they were', () => {
  expect(deriveInvoiceView({ ...QUOTE, type: 'cash' })).toMatchObject({ boxed: false, quoteMeta: null });
  const v = deriveInvoiceView({ ...QUOTE, type: 'invoice' });
  expect(v.columns.map((c) => c.key)).toContain('category');
  expect(pdf({ ...QUOTE, type: 'invoice' })).toContain('Invoice No.');
});

it('puts the mobile under the name on both sides, and no Place of Supply', () => {
  const q = { ...QUOTE, nonGst: false, placeOfSupply: 'Maharashtra', clientPan: 'AAAPA1234A' };
  const { container } = render(<InvoiceDocument invoice={q} copies={1} />);
  const text = container.textContent;
  expect(text.match(/EzzyMobile: 9812345678Address: 12 MG Road/g)).toHaveLength(2);
  expect(text).not.toContain('Place of Supply');
  expect(text).toContain('State: Maharashtra');
  expect(text).toContain('PAN Number: AAAPA1234A');
  const file = pdf(q);
  expect(file).not.toContain('Place of Supply');
  expect(file.match(/"Ezzy","bold":true},{"text":\[{"text":"Mobile: ","bold":true},{"text":"9812345678"}\]},{"text":\[{"text":"Address: "/g)).toHaveLength(2);
  expect(file.match(/Mobile: /g).length).toBe(2);
});

it('leaves Place of Supply and one mobile on a tax invoice', () => {
  const q = { ...QUOTE, type: 'invoice', nonGst: false, placeOfSupply: 'Maharashtra' };
  const { container } = render(<InvoiceDocument invoice={q} copies={1} />);
  expect(container.textContent).toContain('Place of Supply: Maharashtra');
  expect(container.textContent.match(/9812345678/g)).toHaveLength(1);
  expect(pdf(q)).toContain('Place of Supply: ');
  expect(pdf(q).match(/9812345678/g)).toHaveLength(1);
});
