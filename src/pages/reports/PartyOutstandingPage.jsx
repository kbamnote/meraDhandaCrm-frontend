/**
 * Party Wise Outstanding — who owes you, and who you owe, on one page.
 *
 * Customers and suppliers together, because "how much is out there" is one
 * question and answering it meant opening two screens and adding up by hand.
 *
 * There is deliberately NO period picker. An outstanding balance is not a
 * figure "between two dates" — it is what is owed right now, the sum of
 * everything billed less everything paid since the books opened. A date
 * filter here would either do nothing or quietly produce a number that is
 * not the outstanding.
 *
 * Both sides come from the server (/accounting/ledger and
 * /accounting/vendor-ledger), which is the same arithmetic each party's own
 * detail pane uses — so this report cannot disagree with the party screen.
 */
import { useEffect, useMemo, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { ref, onValue, db } from '../../services/realtime';
import { accountingApi } from '../../services/api';
import { showToast } from '../../components/common/toast';
import ReportShell from '../../components/common/ReportShell';

const R2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const money = (n) => '₹' + R2(n).toLocaleString('en-IN', { maximumFractionDigits: 2 });

const partyName = (p) => p.name || p.company || p.title || '—';
const partyPhone = (p) => p.phone || p.mobile || p.contact || '';

const TABS = [
  ['all', 'All'],
  ['collect', 'To Collect'],
  ['pay', 'To Pay'],
];

/*
 * Which bills the balance is read off.
 *
 * Only sales bills carry this distinction, and only an invoice and a payment
 * against it can be attributed to one: a credit note, a debit note, an opening
 * balance and everything on the purchase side belong to the PARTY, not to any
 * one bill. So choosing GST or non-GST narrows the report to customers and to
 * what their bills of that kind still owe — which is a different question from
 * "what is this party's balance", and the page says so rather than quietly
 * showing a smaller number under the same heading.
 */
const KINDS = [
  ['all', 'All Bills'],
  ['invoice', 'GST Bills'],
  ['cash', 'Non-GST Bills'],
];

export default function PartyOutstandingPage() {
  const navigate = useNavigate();
  const [clients, setClients] = useState({});
  const [vendors, setVendors] = useState({});
  const [clientLedger, setClientLedger] = useState([]);
  const [vendorLedger, setVendorLedger] = useState([]);
  const [groups, setGroups] = useState([]);
  const [tab, setTab] = useState('all');
  const [kind, setKind] = useState('all');
  const [q, setQ] = useState('');
  const [hideZero, setHideZero] = useState(true);
  const [busy, setBusy] = useState(true);

  useEffect(() => {
    const a = onValue(ref(db, 'mpw/clients'), (s) => setClients(s.val() || {}));
    const b = onValue(ref(db, 'mpw/vendors'), (s) => setVendors(s.val() || {}));
    Promise.all([
      accountingApi.ledger().catch(() => []),
      accountingApi.vendorLedger().catch(() => []),
      accountingApi.partyGroups().catch(() => []),
    ])
      .then(([cl, vl, g]) => { setClientLedger(cl); setVendorLedger(vl); setGroups(g); })
      .catch(() => showToast('Could not load the report', 'error'))
      .finally(() => setBusy(false));
    return () => { a(); b(); };
  }, []);

  const groupLabel = useMemo(() => {
    const m = new Map(groups.map((g) => [g.key, g.label]));
    return (key) => (key && m.get(key)) || '—';
  }, [groups]);

  /**
   * One row per party, with `net` signed from YOUR side of the books:
   * positive means they owe you, negative means you owe them.
   *
   * Both ledgers report "outstanding" from their own point of view — a
   * customer's is money in, a supplier's is money out — so the supplier side
   * is flipped to put every row on one scale. That is what lets a customer
   * sitting on an advance appear correctly under To Pay.
   */
  const rows = useMemo(() => {
    const out = [];

    const byId = new Map(clientLedger.map((r) => [r.clientId, r]));
    const byName = new Map(clientLedger.filter((r) => r.clientName).map((r) => [r.clientName, r]));
    for (const [id, c] of Object.entries(clients)) {
      if (c.archived) continue;
      const name = partyName(c);
      const hit = byId.get(id) || byName.get(name);
      const onKind = hit && hit.byKind && hit.byKind[kind];
      out.push({
        id, type: 'client', name, phone: partyPhone(c),
        category: groupLabel(c.accountGroup),
        net: R2(kind === 'all'
          ? (hit ? hit.outstanding : 0)
          : (onKind ? onKind.outstanding : 0)),
      });
    }

    // A purchase is not a GST or a non-GST SALES bill, so narrowing to one
    // leaves the supplier side with nothing to say.
    if (kind !== 'all') return out.sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name));

    const vById = new Map(vendorLedger.map((r) => [r.vendorId, r]));
    const vByName = new Map(vendorLedger.filter((r) => r.vendorName).map((r) => [r.vendorName, r]));
    for (const [id, v] of Object.entries(vendors)) {
      if (v.archived) continue;
      const name = partyName(v);
      const hit = vById.get(id) || vByName.get(name);
      out.push({
        id, type: 'vendor', name, phone: partyPhone(v),
        category: groupLabel(v.accountGroup),
        // A supplier's outstanding is money you OWE, so it is negative here.
        net: R2(-(hit ? hit.outstanding : 0)),
      });
    }

    return out.sort((a, b) => Math.abs(b.net) - Math.abs(a.net) || a.name.localeCompare(b.name));
  }, [clients, vendors, clientLedger, vendorLedger, groupLabel, kind]);

  const filtered = useMemo(() => {
    const needle = q.trim().toLowerCase();
    return rows.filter((r) => {
      // Split on the SIGN, not on the party type: a customer holding an
      // advance is money you owe, and belongs under To Pay however they are
      // filed.
      if (tab === 'collect' && !(r.net > 0)) return false;
      if (tab === 'pay' && !(r.net < 0)) return false;
      if (hideZero && (tab === 'all' || kind !== 'all') && r.net === 0) return false;
      if (needle && !r.name.toLowerCase().includes(needle)
        && !String(r.phone).toLowerCase().includes(needle)) return false;
      return true;
    });
  }, [rows, tab, q, hideZero, kind]);

  const totals = useMemo(() => filtered.reduce((a, r) => ({
    collect: R2(a.collect + (r.net > 0 ? r.net : 0)),
    pay: R2(a.pay + (r.net < 0 ? -r.net : 0)),
  }), { collect: 0, pay: 0 }), [filtered]);

  const grid = useMemo(() => ({
    headers: ['Name', 'Type', 'Category', 'Contact Number', 'To Collect', 'To Pay', 'Closing Balance'],
    rows: filtered.map((r) => [
      r.name,
      r.type === 'client' ? 'Customer' : 'Supplier',
      r.category,
      r.phone || '-',
      r.net > 0 ? R2(r.net) : 0,
      r.net < 0 ? R2(-r.net) : 0,
      R2(r.net),
    ]),
  }), [filtered]);

  return (
    <ReportShell reportKey="party-outstanding" title="Party Wise Outstanding" grid={grid} busy={busy}
      extraControls={(
        <>
          <input className="input" style={{ width: 220 }} placeholder="Party name or phone…"
            data-testid="po-search" value={q} onChange={(e) => setQ(e.target.value)} />
          {(tab === 'all' || kind !== 'all') && (
            <label className="flex items-center" style={{ gap: 5, fontSize: 12.5, color: 'var(--text2)' }}>
              <input type="checkbox" data-testid="po-hide-zero" checked={hideZero}
                onChange={(e) => setHideZero(e.target.checked)} />
              Hide settled
            </label>
          )}
        </>
      )}
    >
      <div className="flex" style={{ gap: 6, marginBottom: 8, flexWrap: 'wrap' }}>
        {KINDS.map(([k, label]) => (
          <button key={k} className="btn btn-xs" data-testid={`po-kind-${k}`} onClick={() => setKind(k)}
            style={{
              background: kind === k ? 'var(--text2, #475569)' : 'transparent',
              color: kind === k ? '#fff' : 'var(--text3)',
              border: '1px solid var(--border, #e2e8f0)', borderRadius: 14,
            }}>
            {label}
          </button>
        ))}
        {kind !== 'all' && (
          <span data-testid="po-kind-note" style={{ fontSize: 12, color: 'var(--text3)', alignSelf: 'center' }}>
            Sales bills only — credit notes, opening balances and supplier
            balances are not split by bill type.
          </span>
        )}
      </div>

      <div className="flex" style={{ gap: 6, marginBottom: 12, flexWrap: 'wrap' }}>
        {TABS.map(([k, label]) => (
          <button key={k} className="btn btn-xs" data-testid={`po-tab-${k}`} onClick={() => setTab(k)}
            style={{
              background: tab === k ? 'var(--blue, #C05621)' : 'var(--surface2)',
              color: tab === k ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 14,
            }}>
            {label}
          </button>
        ))}
        <span style={{ marginLeft: 'auto', fontSize: 12.5, color: 'var(--text3)', alignSelf: 'center' }}>
          {filtered.length} {filtered.length === 1 ? 'party' : 'parties'}
          {' · '}
          <b style={{ color: 'var(--green, #059669)' }}>{money(totals.collect)}</b> to collect
          {' · '}
          <b style={{ color: 'var(--red, #DC2626)' }}>{money(totals.pay)}</b> to pay
        </span>
      </div>

      {!filtered.length ? (
        <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>
          {rows.length ? 'Nothing matches this filter.' : 'No parties yet.'}
        </div>
      ) : (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <table className="crm-table" style={{ fontSize: 12.5 }}>
            <thead>
              <tr>
                <th>Name</th>
                <th>Type</th>
                <th>Category</th>
                <th>Contact Number</th>
                <th style={{ textAlign: 'right' }}>Closing Balance</th>
              </tr>
            </thead>
            <tbody>
              {filtered.map((r) => (
                <tr key={r.type + r.id} style={{ cursor: 'pointer' }}
                  data-testid="po-row"
                  title={`Open ${r.name}`}
                  onClick={() => navigate(`/accounting/parties?party=${encodeURIComponent(r.id)}`)}>
                  <td style={{ fontWeight: 600 }}>{r.name}</td>
                  <td style={{ color: 'var(--text3)' }}>{r.type === 'client' ? 'Customer' : 'Supplier'}</td>
                  <td style={{ color: 'var(--text3)' }}>{r.category}</td>
                  <td>{r.phone || '-'}</td>
                  <td style={{ textAlign: 'right', fontWeight: 700, whiteSpace: 'nowrap' }}>
                    {r.net === 0 ? (
                      <span style={{ color: 'var(--text3)' }}>—</span>
                    ) : (
                      <span style={{ color: r.net > 0 ? 'var(--green, #059669)' : 'var(--red, #DC2626)' }}>
                        {money(Math.abs(r.net))}
                        <span style={{ fontSize: 11, fontWeight: 500, marginLeft: 5 }}>
                          {r.net > 0 ? 'to collect' : 'to pay'}
                        </span>
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
            <tfoot>
              <tr style={{ fontWeight: 700, borderTop: '2px solid var(--border)' }}>
                <td colSpan={4}>Total ({filtered.length})</td>
                <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                  <span style={{ color: 'var(--green, #059669)' }}>{money(totals.collect)}</span>
                  {' / '}
                  <span style={{ color: 'var(--red, #DC2626)' }}>{money(totals.pay)}</span>
                </td>
              </tr>
            </tfoot>
          </table>
        </div>
      )}
    </ReportShell>
  );
}
