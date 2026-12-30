/**
 * Printing a bill: how many sheets, what the file is called, and where Back
 * goes.
 *
 * Three things were reported about the open-invoice screen:
 *   * no way to save it as a PDF named after the customer — every saved file
 *     landed in Downloads under the page title, so they were all alike
 *   * no choice of how many copies to print; the document decided
 *   * Back always went to the Invoice View list, which is almost never the
 *     screen you came from — you arrive here from Sales Invoices, from a
 *     party, or straight from creating the bill
 */
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { screen, waitFor, fireEvent } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const navigated = [];
vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return { ...actual, useNavigate: () => (...a) => navigated.push(...a) };
});

// What the download handed to pdfmake. The engine itself is not under test —
// what the document SAYS is.
const built = [];
vi.mock('../src/components/common/pdfMakeLoader.js', () => ({
  loadPdfMake: async () => ({
    createPdf: (doc) => ({ download: (name) => built.push({ doc, name }) }),
  }),
}));

const LINES = [{ name: 'Job Work', qty: 50, rate: 5, amount: 250 }];

const INVOICES = {
  // A tax invoice: three statutory copies by default.
  i1: {
    type: 'invoice', invoiceNo: 'MW-26-27-169', clientName: 'CALIBER MINING AND LOGISTICS LIMITED',
    date: '2026-12-01', total: 17700, subtotal: 15000, taxTotal: 2700, status: 'unpaid', items: LINES,
  },
  // A cash bill: one sheet, and no statutory designation on it.
  c1: {
    type: 'cash', invoiceNo: 'MW-NG-26-27-007', clientName: 'vipin Kotari',
    date: '2026-12-04', total: 900, subtotal: 900, taxTotal: 0, status: 'unpaid', items: LINES,
  },
};

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    const [, , id] = refObj.path.split('/');
    cb({ val: () => (id ? INVOICES[id] || null : INVOICES) });
    return () => {};
  },
  authSocket: () => {},
}));

const { default: InvoiceViewPage, pdfName } = await import('../src/pages/InvoiceViewPage.jsx');

// The document renders one <section class="inv-page"> per copy.
const sheets = () => document.querySelectorAll('.inv-page').length;

let printed;
beforeEach(() => {
  navigated.length = 0;
  printed = 0;
  built.length = 0;
  window.print = () => { printed += 1; };
});
afterEach(() => { document.title = ''; });

describe('the name the PDF is saved under', () => {
  it('is the party and the bill number', () => {
    expect(pdfName(INVOICES.c1)).toBe('vipin Kotari - MW-NG-26-27-007');
  });

  it('strips what a filesystem will not take', () => {
    // A party called "A/B Printers <Nagpur>" must not produce a path.
    expect(pdfName({ clientName: 'A/B Printers <Nagpur>', invoiceNo: 'MW:1' }))
      .toBe('A-B Printers -Nagpur- - MW-1');
  });

  it('still returns something when the bill has neither', () => {
    expect(pdfName({})).toBe('Invoice');
    expect(pdfName(null)).toBe('Invoice');
  });
});

describe('opening a bill from a link', () => {
  const open = async (id) => {
    renderScreen(InvoiceViewPage, { route: `/invoice-view?id=${id}` });
    await waitFor(() => expect(screen.getByTestId('inv-download')).toBeTruthy());
  };

  it('writes a real PDF file, named after the customer', async () => {
    await open('c1');
    fireEvent.click(screen.getByTestId('inv-download'));
    // Not the print dialog: a file, handed to the browser's downloader.
    await waitFor(() => expect(built.length).toBe(1));
    expect(built[0].name).toBe('vipin Kotari - MW-NG-26-27-007.pdf');
    expect(printed).toBe(0);
  });

  it('puts the bill itself in the file, not a screenshot of the page', async () => {
    await open('c1');
    fireEvent.click(screen.getByTestId('inv-download'));
    await waitFor(() => expect(built.length).toBe(1));
    const flat = JSON.stringify(built[0].doc);
    expect(built[0].doc.pageSize).toBe('A4');
    expect(flat).toContain('BILL OF SUPPLY');
    expect(flat).toContain('MW-NG-26-27-007');
    expect(flat).toContain('vipin Kotari');
    expect(flat).toContain('Job Work');
  });

  it('hides quantity in the print preview and downloaded PDF when switched off in the toolbar', async () => {
    await open('c1');
    const showQuantity = screen.getByRole('checkbox', { name: 'Show quantity' });
    expect(showQuantity.checked).toBe(true);
    expect(screen.getByRole('columnheader', { name: 'QTY' })).toBeTruthy();

    fireEvent.click(showQuantity);
    expect(screen.queryByRole('columnheader', { name: 'QTY' })).toBeNull();
    fireEvent.click(screen.getByRole('button', { name: /Print/ }));
    expect(printed).toBe(1);
    fireEvent.click(screen.getByTestId('inv-download'));
    await waitFor(() => expect(built).toHaveLength(1));
    expect(JSON.stringify(built[0].doc)).not.toContain('"text":"QTY"');

    fireEvent.click(showQuantity);
    expect(screen.getByRole('columnheader', { name: 'QTY' })).toBeTruthy();
  });

  it('builds as many sheets as the dropdown asks for', async () => {
    await open('i1');
    fireEvent.change(screen.getByTestId('inv-copies'), { target: { value: '2' } });
    await waitFor(() => expect(sheets()).toBe(2));
    fireEvent.click(screen.getByTestId('inv-download'));
    await waitFor(() => expect(built.length).toBe(1));
    // One page break, because the second sheet starts a page and the first
    // does not.
    const breaks = JSON.stringify(built[0].doc).split('"pageBreak":"before"').length - 1;
    expect(breaks).toBe(1);
  });

  it('falls back to the sales invoice list when opened without in-app history', async () => {
    await open('c1');
    fireEvent.click(screen.getByTestId('inv-back'));
    expect(navigated).toEqual(['/accounting/sales', { replace: true }]);
    // And it does not quietly swap the document out from under you.
    expect(screen.getByTestId('inv-download')).toBeTruthy();
  });
});

describe('how many sheets print', () => {
  const open = async (id) => {
    renderScreen(InvoiceViewPage, { route: `/invoice-view?id=${id}` });
    await waitFor(() => expect(screen.getByTestId('inv-copies')).toBeTruthy());
  };

  it('a tax invoice still prints its three designated copies', async () => {
    await open('i1');
    expect(screen.getByTestId('inv-copies').value).toBe('3');
    expect(sheets()).toBe(3);
    expect(screen.getByText('ORIGINAL FOR RECIPIENT')).toBeTruthy();
    expect(screen.getByText('TRIPLICATE FOR SUPPLIER')).toBeTruthy();
  });

  it('a cash bill prints once, with no copy designation', async () => {
    await open('c1');
    expect(screen.getByTestId('inv-copies').value).toBe('1');
    expect(sheets()).toBe(1);
    // "ORIGINAL FOR RECIPIENT" on a bill of supply claims a standing under
    // rule 46 that the document does not have.
    expect(screen.queryByText('ORIGINAL FOR RECIPIENT')).toBeNull();
  });

  it('two copies of a cash bill are numbered, not designated', async () => {
    await open('c1');
    fireEvent.change(screen.getByTestId('inv-copies'), { target: { value: '2' } });
    await waitFor(() => expect(sheets()).toBe(2));
    expect(screen.getByText('ORIGINAL')).toBeTruthy();
    expect(screen.getByText('DUPLICATE')).toBeTruthy();
    expect(screen.queryByText('ORIGINAL FOR RECIPIENT')).toBeNull();
  });

  it('cuts a tax invoice down to one when that is all you need', async () => {
    await open('i1');
    fireEvent.change(screen.getByTestId('inv-copies'), { target: { value: '1' } });
    await waitFor(() => expect(sheets()).toBe(1));
    expect(screen.getByText('ORIGINAL FOR RECIPIENT')).toBeTruthy();
    expect(screen.queryByText('DUPLICATE FOR TRANSPORTER')).toBeNull();
  });
});
