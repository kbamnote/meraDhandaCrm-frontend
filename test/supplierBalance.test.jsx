/**
 * What the Parties list says you owe a supplier.
 *
 * It said ₹35,276 for Ms Graphics & Signage while that supplier's own detail
 * pane, in the same screen, said ₹10,000. The list was computed here in the
 * browser from the purchase orders: add up every RECEIVED one and stop. It
 * never took off the ₹25,276 already paid.
 *
 * It was not one supplier. Across the live book the list overstated payables
 * by roughly ₹1.15 crore, because every rupee ever paid to a supplier was
 * still being counted as owing.
 *
 * The figure now comes from the server, computed the same way the detail
 * pane computes it, so the two cannot disagree again.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { screen, waitFor, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const VENDORS = {
  msg: { name: 'Ms Graphics & Signage' },
  metro: { name: 'METRO SIGN' },
  bren: { name: 'BREN SERVICES' },
};

// Exactly what GET /accounting/vendor-ledger returns:
// purchased − paid ± opening.
const VENDOR_LEDGER = [
  { vendorId: 'msg', vendorName: 'Ms Graphics & Signage', purchased: 35276, paid: 25276, opening: 0, outstanding: 10000 },
  { vendorId: 'metro', vendorName: 'METRO SIGN', purchased: 8950, paid: 2407, opening: 0, outstanding: 6543 },
  // Paid more than billed — an advance held with the supplier. A real state,
  // and it must not be flipped to a positive debt.
  { vendorId: 'bren', vendorName: 'BREN SERVICES', purchased: 60181, paid: 131418, opening: 0, outstanding: -71237 },
];

let askedFor;

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    askedFor.push(refObj.path);
    cb({ val: () => (refObj.path === 'mpw/vendors' ? VENDORS : {}) });
    return () => {};
  },
  authSocket: () => {},
}));

vi.mock('../src/services/api.js', async () => {
  const actual = await vi.importActual('../src/services/api.js');
  return {
    ...actual,
    accountingApi: {
      ...actual.accountingApi,
      ledger: async () => [],
      vendorLedger: async () => VENDOR_LEDGER,
      party: async () => ({ transactions: [], summary: null }),
      partyItems: async () => ({ rows: [] }),
      openBills: async () => ({ rows: [], totalDue: 0, offers: 0 }),
    },
    ordersApi: { ...actual.ordersApi, stageCounts: async () => ({ byStage: {}, active: 0, total: 0 }) },
  };
});

const { default: PartiesPage } = await import('../src/pages/accounting/PartiesPage.jsx');

// The list is a table while nothing is open and a rail of buttons once a
// party is selected, so the row is whichever of the two encloses the name.
const rowFor = (name) => screen.getByText(name).closest('tr, button');

beforeEach(() => { askedFor = []; });

describe('a supplier’s balance in the list', () => {
  beforeEach(async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('Ms Graphics & Signage')).toBeTruthy());
  });

  it('is what is still owed, not everything ever bought', async () => {
    // Billed 35,276, paid 25,276. The list used to print the first number.
    const row = rowFor('Ms Graphics & Signage');
    expect(within(row).getByText(/10,000/)).toBeTruthy();
    expect(within(row).queryByText(/35,276/)).toBeNull();
  });

  it('gets a partly paid supplier right too', async () => {
    expect(within(rowFor('METRO SIGN')).getByText(/6,543/)).toBeTruthy();
  });

  it('does not hide an advance by flipping its sign', async () => {
    // Paying a supplier more than they billed leaves THEM owing YOU. Showing
    // it as ₹71,237 payable would invent a debt that does not exist.
    //
    // The row used to carry this as a bare "-₹71,237". It now states the
    // direction instead: a down arrow, the colour for money coming in, and
    // the word for why — which says the same thing without asking anyone to
    // notice a minus sign in a column of figures.
    const row = within(rowFor('BREN SERVICES'));
    expect(row.getByText(/71,237/)).toBeTruthy();
    expect(row.getByText(/↓/)).toBeTruthy();
    expect(row.getByText('Overpaid')).toBeTruthy();
    // And never as a payable.
    expect(row.queryByText(/↑/)).toBeNull();
  });

  it('stops downloading every purchase order to work it out', async () => {
    // The whole purchaseOrders collection was fetched on every visit purely
    // to total it up in the browser. The server returns the total now.
    expect(askedFor).toContain('mpw/vendors');
    expect(askedFor).not.toContain('mpw/purchaseOrders');
  });
});
