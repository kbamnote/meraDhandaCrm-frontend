/**
 * The expense voucher — the slip that says money left the business.
 *
 * Three things it has to get right: it is headed with OUR company, read from
 * company settings rather than hard-coded; it carries a voucher number
 * somebody can quote back; and "Download PDF" writes a file rather than
 * opening the print dialog.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';
import { deriveExpenseVoucher, voucherFileName } from '../src/components/common/expenseVoucherView';
import { buildExpenseVoucherDoc } from '../src/components/common/expenseVoucherPdf';

const COMPANY = {
  name: 'MrPrint World pvt ltd',
  gstNo: '27AAJPA9828K1ZB',
  address: 'Sitabuldi, Nagpur',
};

const EXPENSES = [
  {
    id: 'e1', voucherNo: 'MW/EX/26-27/122', date: '2026-10-19', category: 'Rent',
    description: 'NEFT/IDFB6292M044/OFFICE RENT OCTOBER', amount: 49610,
    paymentMode: 'bank', bankAccountId: 'acc1', vendor: 'Suresh Landlord',
  },
  {
    id: 'e2', date: '2026-10-19', category: 'Salaries',
    description: '', amount: 10000, paymentMode: 'cash', vendor: null,
  },
];

const built = [];
vi.mock('../src/components/common/pdfMakeLoader.js', () => ({
  loadPdfMake: async () => ({
    createPdf: (doc) => ({ download: (name) => built.push({ doc, name }) }),
  }),
}));

vi.mock('../src/components/common/BankAccountSelect.jsx', () => ({
  default: () => null,
  loadFundingAccounts: async () => ([{ id: 'acc1', name: 'MRPRINT WORLD PRIVATE LIMITED' }]),
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      expenses: async () => EXPENSES,
      expenseCategories: async () => ['Rent', 'Salaries'],
      invoiceDefaults: async () => ({ company: COMPANY }),
      suggestCategory: async () => ({ category: null }),
    },
  };
});

const { default: ExpensesPage } = await import('../src/pages/accounting/ExpensesPage.jsx');

beforeEach(() => { built.length = 0; });

const openPage = async () => {
  renderScreen(ExpensesPage, { route: '/expenses' });
  await waitFor(() => expect(screen.getAllByTestId('exp-voucher').length).toBe(2));
};
const openVoucher = async (n = 0) => {
  await openPage();
  fireEvent.click(screen.getAllByTestId('exp-voucher')[n]);
  await waitFor(() => expect(screen.getByTestId('ev-page')).toBeTruthy());
};

describe('what the slip says', () => {
  it('is headed with our company, not whoever the template came from', async () => {
    await openVoucher();
    expect(screen.getByTestId('ev-company').textContent).toBe('MrPrint World pvt ltd');
    expect(document.body.textContent).not.toMatch(/print planet/i);
  });

  it('carries the voucher number, party, category and how it was paid', async () => {
    await openVoucher();
    const slip = screen.getByTestId('ev-page');
    expect(within(slip).getByText('MW/EX/26-27/122')).toBeTruthy();
    expect(within(slip).getByText('19-10-2026')).toBeTruthy();
    expect(within(slip).getByText('Suresh Landlord')).toBeTruthy();
    expect(within(slip).getByText('RENT')).toBeTruthy();
    // A bank payment names the account it left, to match the statement.
    expect(within(slip).getByText('MRPRINT WORLD PRIVATE LIMITED')).toBeTruthy();
  });

  it('states the total in figures and in words', async () => {
    await openVoucher();
    expect(screen.getByTestId('ev-total').textContent).toBe('Total: ₹ 49,610.00');
    expect(screen.getByTestId('ev-page').textContent).toMatch(/Forty Nine Thousand Six Hundred Ten/i);
  });

  it('reads the state off the company GSTIN', () => {
    const v = deriveExpenseVoucher(EXPENSES[0], COMPANY, {});
    expect(v.supply).toBe('Maharashtra');
  });

  it('puts the bank narration in Notes and the category on the item line', () => {
    // The description on these rows is a bank reference. It reads as a note,
    // not as the name of a thing bought.
    const v = deriveExpenseVoucher(EXPENSES[0], COMPANY, {});
    expect(v.notes).toBe('NEFT/IDFB6292M044/OFFICE RENT OCTOBER');
    expect(v.items[0].name).toBe('Rent');
    expect(v.items[0].amount).toBe(49610);
  });

  it('leaves the number blank rather than inventing one', async () => {
    await openVoucher(1);
    const slip = screen.getByTestId('ev-page');
    // An expense booked before vouchers were numbered has none, and a slip
    // that made one up would be quoting a reference nothing can be found by.
    expect(within(slip).getAllByText('—').length).toBeGreaterThan(0);
    expect(slip.textContent).not.toMatch(/MW\/EX/);
    expect(deriveExpenseVoucher(EXPENSES[1], COMPANY, {}).voucherNo).toBe('—');
  });
});

describe('getting it out of the screen', () => {
  it('downloads a PDF named after the voucher', async () => {
    await openVoucher();
    fireEvent.click(screen.getByTestId('ev-download'));
    await waitFor(() => expect(built.length).toBe(1));
    expect(built[0].name).toBe('Expense Voucher MW-EX-26-27-122.pdf');
  });

  it('puts the slip in the file, not a picture of the page', async () => {
    await openVoucher();
    fireEvent.click(screen.getByTestId('ev-download'));
    await waitFor(() => expect(built.length).toBe(1));
    const flat = JSON.stringify(built[0].doc);
    expect(built[0].doc.pageSize).toBe('A5');
    expect(built[0].doc.pageOrientation).toBe('landscape');
    expect(flat).toContain('MrPrint World pvt ltd');
    expect(flat).toContain('EXPENSE VOUCHER');
    expect(flat).toContain('MW/EX/26-27/122');
    // The signing lines are a page footer, so that they sit against the foot
    // of the paper rather than wherever the content runs out.
    const foot = JSON.stringify(built[0].doc.footer(1, 1));
    expect(foot).toContain('Received By');
    expect(foot).toContain('Authorised Sign');
  });

  it('offers Print beside it, for paper', async () => {
    await openVoucher();
    let printed = 0;
    window.print = () => { printed += 1; };
    fireEvent.click(screen.getByTestId('ev-print'));
    expect(printed).toBe(1);
  });

  it('names the file safely when the voucher number has slashes in it', () => {
    expect(voucherFileName({ voucherNo: 'MW/EX/26-27/122' })).toBe('Expense Voucher MW-EX-26-27-122');
  });
});

describe('the page behind it', () => {
  it('lists the voucher number, and marks the ones that have none', async () => {
    await openPage();
    expect(screen.getByText('MW/EX/26-27/122')).toBeTruthy();
    // The app's default language is Hinglish, which is what the shop reads.
    expect(screen.getByText('number nahi')).toBeTruthy();
  });

  it('keeps the payment column to the mode, with the account underneath', async () => {
    await openPage();
    // The account name used to BE the badge, which made a column of banners.
    const badge = screen.getByText('Bank');
    expect(badge.textContent).toBe('Bank');
    expect(screen.getByText('MRPRINT WORLD PRIVATE LIMITED')).toBeTruthy();
  });
});

describe('the document definition', () => {
  it('is one slip with a line for the expense and nothing invented', () => {
    const v = deriveExpenseVoucher(EXPENSES[1], COMPANY, {});
    const doc = buildExpenseVoucherDoc(v);
    const flat = JSON.stringify(doc);
    expect(flat).toContain('Salaries');
    expect(flat).toContain('10,000.00');
    expect(flat).toContain('Cash');
    // No party on this one, and the slip says so rather than guessing.
    expect(v.partyName).toBe('-');
  });
});
