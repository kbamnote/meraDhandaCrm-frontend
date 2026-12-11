/**
 * What the customer owed before this bill, printed on a non-GST bill.
 *
 *   Total Amount      ₹ 11,200
 *   Received Amount   ₹ 0
 *   Previous Balance  ₹ 54,600
 *   Current Balance   ₹ 65,800
 *
 * Asked for on NON-GST BILLS ONLY. A cash bill is usually a counter sale
 * to somebody who runs a tab, and the shop wants the running total in
 * their hand; a GST invoice goes to a registered buyer who reconciles
 * from their own books and does not want our figure of their account on
 * it. So this is deliberately not applied to every document.
 *
 * Deliberately LIVE, not frozen onto the bill when it is made. The shop
 * prints these to chase money, so the number has to be true on the day it
 * is handed over, not on the day the bill was raised. The cost of that
 * choice is real and worth knowing: reprint a bill after the customer
 * pays and it shows a different Current Balance than the copy they are
 * holding. That is the trade the shop chose.
 *
 * The figure comes from the SAME endpoint the Parties page reads rather
 * than from a second calculation here. Outstanding is not a simple sum —
 * it drops voided bills and offers, and folds in credit notes, debit
 * notes and the opening balance — and a private copy of that rule would
 * drift until the printed bill and the Parties screen disagreed about
 * what one customer owes. There is no worse number to get wrong twice.
 */
import { accountingApi } from '../../services/api';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Does this document print the two balance rows at all? */
export function wantsPreviousBalance(inv) {
  return !!inv && (inv.type === 'cash') && !!inv.clientId;
}

/**
 * `current` is the party's outstanding as it stands now, which already
 * includes this bill. `previous` is therefore that minus what is still
 * unpaid ON this bill — which is how the two rows add up on the page.
 *
 * A cash bill settled at the counter owes nothing, so previous and
 * current come out equal. That is correct: a paid bill adds nothing to
 * what the customer owes.
 */
export function splitBalance(outstanding, inv) {
  const current = round2(outstanding);
  const unpaidHere = round2(Math.max(0, (Number(inv.total) || 0) - (Number(inv.paidAmount) || 0)));
  return { previousBalance: round2(current - unpaidHere), currentBalance: current };
}

/**
 * Returns the bill with the two figures attached, or unchanged if they do
 * not apply or could not be fetched.
 *
 * A failure here must never stop a print. Somebody standing at the
 * counter with a customer waiting needs the bill far more than they need
 * the running total on it, so the balance rows are simply left off.
 */
export async function withPreviousBalance(inv) {
  if (!wantsPreviousBalance(inv)) return inv;
  try {
    const data = await accountingApi.party(inv.clientId, 'client');
    const outstanding = data && data.summary && data.summary.outstanding;
    if (outstanding == null) return inv;
    return { ...inv, ...splitBalance(outstanding, inv) };
  } catch {
    return inv;
  }
}
