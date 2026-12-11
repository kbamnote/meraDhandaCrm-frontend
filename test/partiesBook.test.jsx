/**
 * The Parties page as the book of parties.
 *
 * It was a 300px rail of names beside an empty "pick a party" panel: the
 * page a shopkeeper opens most showed, at a glance, nothing — not what the
 * book came to, not a phone number, not what anyone was.
 *
 * What has to hold:
 *   * three figures across the top: how many parties, what is to collect,
 *     what is to pay
 *   * a full-width table: name, category, mobile, type, balance
 *   * the figures follow the filters, so cards and rows cannot disagree
 *   * only positive balances count — an advance is money held, not owed
 *   * opening a party still gives the detail, with the rail beside it
 */
import { describe, it, expect, vi } from 'vitest';
import { screen, waitFor, fireEvent, within } from '@testing-library/react';
import { renderScreen } from './renderScreen.jsx';

const CLIENTS = {
  c1: { name: 'OM Enterprice',  phone: '9876500001', category: 'Wholesale', gstNo: '27AAA0000A1Z5' },
  c2: { name: 'AAYAS DENTAL',   phone: '9665194569', category: 'Retail' },
  // Sitting on an advance: money we HOLD, not money to collect.
  c3: { name: 'Advance Holder', phone: '9000000003', category: 'Retail' },
};
const VENDORS = {
  v1: { name: 'PRINT WORLD',    phone: '9800000001', category: 'Capital A/c' },
};

const LEDGER = [
  { clientId: 'c1', outstanding: 6069 },
  { clientId: 'c2', outstanding: 500 },
  { clientId: 'c3', outstanding: -2000 },
];
const VENDOR_LEDGER = [{ vendorId: 'v1', vendorName: 'PRINT WORLD', outstanding: 23140 }];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    const byPath = { 'mpw/clients': CLIENTS, 'mpw/vendors': VENDORS };
    cb({ val: () => byPath[refObj.path] || {} });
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
      ledger: async () => LEDGER,
      vendorLedger: async () => VENDOR_LEDGER,
      party: async () => ({ profile: {}, transactions: [], totals: {} }),
    },
  };
});

const { default: PartiesPage } = await import('../src/pages/accounting/PartiesPage.jsx');

const kpi = (id) => screen.getByTestId(`${id}-value`).textContent;
const rowFor = (name) => screen.getByText(name).closest('tr');

describe('the parties book', () => {
  it('counts every party across the top', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByTestId('party-kpi-count')).toBeTruthy());
    expect(kpi('party-kpi-count')).toBe('4');
  });

  it('totals what customers owe us, ignoring an advance we hold', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByTestId('party-kpi-collect')).toBeTruthy());
    // 6069 + 500. The -2000 advance is money held, not money to collect:
    // netting it off would understate the debt that is actually chaseable.
    expect(kpi('party-kpi-collect')).toMatch(/6,569/);
  });

  it('totals what we owe suppliers separately', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByTestId('party-kpi-pay')).toBeTruthy());
    expect(kpi('party-kpi-pay')).toMatch(/23,140/);
  });

  it('lays each party out in full — category, mobile, type, balance', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    const row = within(rowFor('OM Enterprice'));
    expect(row.getByText('Wholesale')).toBeTruthy();
    expect(row.getByText('9876500001')).toBeTruthy();
    expect(row.getByText(/6,069/)).toBeTruthy();
    // The supplier's account group stands in where no category is set.
    expect(within(rowFor('PRINT WORLD')).getByText('Capital A/c')).toBeTruthy();
  });

  it('keeps the cards and the rows telling the same story', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByTestId('party-category')).toBeTruthy());
    fireEvent.change(screen.getByTestId('party-category'), { target: { value: 'Retail' } });
    await waitFor(() => expect(screen.getAllByTestId('party-row')).toHaveLength(2));
    // Both Retail customers, so the count follows and so does the money.
    expect(kpi('party-kpi-count')).toBe('2');
    expect(kpi('party-kpi-collect')).toMatch(/500/);
    expect(kpi('party-kpi-pay')).toMatch(/0/);
  });

  it('offers a reminder only where there is a debt and a number', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    expect(within(rowFor('OM Enterprice')).queryByTestId('party-wa')).toBeTruthy();
    // Nothing owed — nobody to chase.
    expect(within(rowFor('Advance Holder')).queryByTestId('party-wa')).toBeNull();
  });

  it('opens the detail when a row is clicked', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    fireEvent.click(rowFor('OM Enterprice'));
    // The name now appears twice: once in the rail, once in the detail.
    await waitFor(() => expect(screen.getAllByText('OM Enterprice').length).toBeGreaterThan(1));
  });
});
