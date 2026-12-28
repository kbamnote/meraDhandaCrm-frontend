/**
 * The customer's running balance printed on GST and non-GST sales bills.
 *
 *   Total Amount      ₹ 11,200
 *   Received Amount   ₹ 0
 *   Previous Balance  ₹ 54,600
 *   Current Balance   ₹ 65,800
 *
 * Both sales invoices and cash bills show these figures when linked to a
 * customer. Quotations, proformas and delivery challans are not sales bills.
 *
 * Deliberately LIVE, not frozen onto the bill when it is made. The shop
 * prints these to chase money, so the number has to be true on the day it
 * is handed over, not on the day the bill was raised. The cost of that
 * choice is real and worth knowing: reprint a bill after the customer
 * pays and it shows a different Current Balance than the copy they are
 * holding. That is the trade the shop chose.
 *
 * The figure comes from the SAME endpoint the Parties page reads rather
 * than from a second calculation here. Use the customer statement closing
 * balance exposed by that endpoint so the printed bill and the Parties
 * screen show the same running balance.
 */
import { accountingApi } from '../../services/api';

const round2 = (n) => Math.round((Number(n) || 0) * 100) / 100;

/** Does this document print the two balance rows at all? */
export function wantsPreviousBalance(inv) {
  return !!inv && ['invoice', 'cash'].includes(inv.type || 'invoice') && !!inv.clientId;
}

/** A quotation saved without the customer's address or phone number. */
export function lacksPartyContact(inv) {
  return !!inv && inv.type === 'quotation' && !!inv.clientId && !(inv.clientAddress && inv.clientPhone);
}

/** The address and phone to show: what was typed first, then what the party has saved. */
export function partyContact(doc, party) {
  return {
    clientAddress: doc?.clientAddress || party?.address || party?.billingAddress || '',
    clientPhone: doc?.clientPhone || party?.phone || party?.altPhone || '',
  };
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
  if (!wantsPreviousBalance(inv) && !lacksPartyContact(inv)) return inv;
  try {
    const data = await accountingApi.party(inv.clientId, 'client');
    if (lacksPartyContact(inv)) return { ...inv, ...partyContact(inv, data?.party) };
    const outstanding = data?.summary?.statementClosing ?? data?.summary?.outstanding;
    if (outstanding == null) return inv;
    return { ...inv, ...splitBalance(outstanding, inv) };
  } catch {
    return inv;
  }
}
