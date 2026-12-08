/**
 * The expense voucher, as data.
 *
 * A voucher is the slip that says money left the business: who it went to,
 * what for, how it was paid, and a number somebody can quote back at you. It
 * is rendered twice — on screen for printing, and as a PDF file — so what the
 * two of them say is worked out once, here, and neither can drift from the
 * other.
 *
 * Nothing in here renders.
 */
import { amountInWords } from './amountInWords';
import { stateFromGstin } from '../../utils/gstState';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;

/** Indian grouping, two decimals — the way a voucher states money. */
export const vMoney = (n) => round2(n).toLocaleString('en-IN', {
  minimumFractionDigits: 2, maximumFractionDigits: 2,
});

/** 07-12-2026 — the form a voucher book is written in. */
export function vDate(d) {
  if (!d) return '—';
  const dt = new Date(d);
  if (Number.isNaN(dt.getTime())) return String(d);
  const p = (x) => String(x).padStart(2, '0');
  return `${p(dt.getDate())}-${p(dt.getMonth() + 1)}-${dt.getFullYear()}`;
}

/**
 * What the voucher says.
 *
 * @param {object} expense the stored expense
 * @param {object} company company settings — name, GSTIN, address
 * @param {object} [opts]  bankNames: { [accountId]: name }
 */
export function deriveExpenseVoucher(expense, company, opts = {}) {
  const e = expense || {};
  const co = company || {};
  const bankNames = opts.bankNames || {};

  const amount = round2(e.amount);
  const discount = round2(e.discount);

  // How it was paid. A bank payment names the account it left, because that is
  // the line somebody will match against the statement.
  const payment = e.paymentMode === 'bank'
    ? (bankNames[e.bankAccountId] || 'Bank')
    : 'Cash';

  /*
   * The item line.
   *
   * An expense carries no line items of its own — it is one amount against one
   * category. The category is what the money was spent ON, so that is what the
   * line says; the description is kept for Notes, where a bank narration like
   * "NEFT/IDFB6292M044…" belongs and reads as a reference rather than as the
   * name of a thing bought.
   */
  const items = [{
    name: e.category || 'Expense',
    qty: 1,
    price: amount,
    disc: discount,
    amount: round2(amount - discount),
  }];

  const total = round2(items.reduce((s, it) => s + it.amount, 0));

  return {
    expense: e,
    companyName: co.name || '—',
    companyGstNo: co.gstNo || '',
    title: 'EXPENSE VOUCHER',
    voucherNo: e.voucherNo || '—',
    date: vDate(e.date),
    partyName: e.vendor || '-',
    // The state the business supplies from, off its own GSTIN.
    supply: stateFromGstin(co.gstNo) || co.state || '—',
    category: String(e.category || 'General').toUpperCase(),
    payment,
    notes: e.description || '',
    ref: e.invoiceRef || '',
    items,
    total,
    discount,
    words: amountInWords(total),
  };
}

/** What the saved file is called. */
export function voucherFileName(e) {
  const safe = (v) => String(v == null ? '' : v).replace(/[\\/:*?"<>|]+/g, '-').replace(/\s+/g, ' ').trim();
  return `Expense Voucher ${safe((e && e.voucherNo) || (e && e.date) || '')}`.trim() || 'Expense Voucher';
}

export default deriveExpenseVoucher;
