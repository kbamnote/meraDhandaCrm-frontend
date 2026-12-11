/**
 * Two ways the Parties screen lost track of a customer.
 *
 * 1. The list down the left read ₹0 for a customer who owed ₹6,069, while
 *    that same customer's detail pane, two inches to the right, read
 *    ₹6,069. The list is fed by /accounting/ledger, which counted
 *    `type: 'invoice'` and nothing else — so a non-GST cash bill was money
 *    owed that never appeared on the list you scan to see who to chase.
 *
 * 2. Opening a bill from inside a party and pressing Back dropped you on an
 *    empty Parties list. The selection was component state, so the history
 *    entry had nothing in it to come back to, and you had to search for the
 *    customer again every time.
 */
import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen, waitFor, fireEvent, within } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { renderScreen, OWNER } from './renderScreen.jsx';
import { LanguageProvider } from '../src/i18n/LanguageContext';
import { AuthContext } from '../src/context/AuthContext';

const CLIENTS = {
  om: { name: 'OM Enterprice', phone: '9000000001' },
  rokde: { name: 'ROKDE JEWELLERS LIMITED', phone: '9000000002' },
};

// What /accounting/ledger returns once it counts every real bill. OM's
// ₹6,069 comes from a cash bill; Rokde's ₹17,700 from a tax invoice.
const LEDGER = [
  { clientId: 'om', clientName: 'OM Enterprice', outstanding: 6069 },
  { clientId: 'rokde', clientName: 'ROKDE JEWELLERS LIMITED', outstanding: 17700 },
];

vi.mock('../src/services/realtime.js', () => ({
  db: {}, socket: { on() {}, off() {}, emit() {} },
  ref: (_db, path) => ({ path }),
  onValue: (refObj, cb) => {
    cb({ val: () => (refObj.path === 'mpw/clients' ? CLIENTS : {}) });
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

// MemoryRouter keeps its own history, so the only way to see what the URL
// became is to read it from a component inside the router.
function UrlProbe() {
  const loc = useLocation();
  return <i data-testid="url">{loc.search}</i>;
}

function renderWithUrl(route) {
  return render(
    <MemoryRouter initialEntries={[route]}>
      <AuthContext.Provider value={OWNER}>
        <LanguageProvider>
          <PartiesPage />
          <UrlProbe />
        </LanguageProvider>
      </AuthContext.Provider>
    </MemoryRouter>
  );
}

beforeEach(() => {});

describe('what the party list says is owed', () => {
  it('counts a non-GST bill, not just the GST ones', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    // The whole complaint: "proper for gst bills but showing 0 for non gst".
    expect(within(rowFor('OM Enterprice')).getByText(/6,069/)).toBeTruthy();
  });

  it('still gets the GST ones right', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('ROKDE JEWELLERS LIMITED')).toBeTruthy());
    expect(within(rowFor('ROKDE JEWELLERS LIMITED')).getByText(/17,700/)).toBeTruthy();
  });
});

describe('coming back to a party', () => {
  it('opens the one the URL names', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties?party=om' });
    // The detail pane, not the "pick a party" placeholder — this is what
    // Back from an invoice now lands on.
    await waitFor(() => expect(screen.getAllByText('OM Enterprice').length).toBeGreaterThan(1));
  });

  it('shows the placeholder when the URL names nobody', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    expect(screen.getAllByText('OM Enterprice').length).toBe(1); // list only
  });

  it('writes the party into the URL when you pick one', async () => {
    renderWithUrl('/accounting/parties');
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    expect(screen.getByTestId('url').textContent).toBe('');
    fireEvent.click(rowFor('OM Enterprice'));
    // Without this the history entry is a bare list and Back has nothing to
    // restore.
    await waitFor(() => expect(screen.getByTestId('url').textContent).toContain('party=om'));
  });

  it('ignores a party id that is not there', async () => {
    renderScreen(PartiesPage, { route: '/accounting/parties?party=ghost' });
    await waitFor(() => expect(screen.getByText('OM Enterprice')).toBeTruthy());
    // No crash, no selection — just the list.
    expect(screen.getAllByText('OM Enterprice').length).toBe(1);
  });
});
