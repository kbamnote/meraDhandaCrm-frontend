/**
 * Cash & Bank — the account list on the left, the selected account's passbook
 * on the right.
 *
 * Each named bank account is a real ledger account (`bank:<id>`), so every
 * balance here is derived from the same journal the Balance Sheet reads — there
 * is no second set of numbers to drift.
 *
 * Three kinds of row appear, and the difference is the point:
 *   Cash in hand          — the drawer. Always present.
 *   a named bank account  — user-created, editable, has a statement.
 *   Unlinked Transactions — read-only. Bank money recorded before accounts
 *                           existed, whose account was never captured. Shown
 *                           rather than hidden, because that money did move;
 *                           attributing it now would be inventing bank records.
 */
import Icon from '../../components/common/Icon';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { accountingApi, describeError } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../../components/common/toast';
import { inr } from '../../components/common/DashboardCharts';
import { invalidateFundingAccounts } from '../../components/common/BankAccountSelect';
import { isCashMode, modeOptions } from '../../config/payModes';
import { useLocation, useNavigate } from 'react-router-dom';
import { documentReturnState } from '../../utils/documentNavigation';

const round2 = (n) => Math.round(((Number(n) || 0) * 100) + 1e-8) / 100;
const todayStr = () => new Date().toISOString().slice(0, 10);

const S = {
  title: { en: 'Cash and Bank', hi: 'नकदी और बैंक', hinglish: 'Cash and Bank' },
};

const RANGES = [
  { key: '30', label: 'Last 30 Days' },
  { key: '90', label: 'Last 90 Days' },
  { key: 'fy', label: 'This Financial Year' },
  { key: 'all', label: 'All Time' },
  { key: 'custom', label: 'Custom Range' },
];

/**
 * @param custom  { from, to } — only read when key is 'custom'.
 *
 * A half-filled custom range returns the half that is filled: the statement
 * endpoint treats a missing bound as open-ended, so typing the From date gives
 * you everything since then while you are still reaching for the To date,
 * rather than an empty screen.
 */
function rangeDates(key, custom) {
  if (key === 'all') return {};
  if (key === 'custom') {
    const { from, to } = custom || {};
    return { ...(from ? { from } : {}), ...(to ? { to } : {}) };
  }
  const to = todayStr();
  if (key === 'fy') {
    const d = new Date();
    // Indian FY runs 1 April – 31 March.
    const y = d.getMonth() + 1 >= 4 ? d.getFullYear() : d.getFullYear() - 1;
    return { from: `${y}-04-01`, to };
  }
  const d = new Date();
  d.setDate(d.getDate() - Number(key));
  return { from: d.toISOString().slice(0, 10), to };
}

// Journal `type` → what a shopkeeper calls it.
const TYPE_LABEL = {
  payment: 'Payment In',
  'payment-out': 'Payment Out',
  invoice: 'Sales Invoice',
  purchase: 'Purchase',
  expense: 'Expense',
  transfer: 'Transfer',
  'adjust-in': 'Money Added',
  'adjust-out': 'Money Reduced',
  opening: 'Opening Balance',
  tds: 'TDS',
  voucher: 'Voucher',
};
const typeLabel = (t) => TYPE_LABEL[t] || String(t || '').replace(/-/g, ' ');

const ICONS = { cash: '💵', bank: '🏦', unlinked: '🏛' };

// A passbook shows the balance with its side, the way every Indian bank
// statement does: Cr means the money is yours, Dr means the account is
// overdrawn. Without the suffix a negative balance reads as a typo.
//
// Note this is the PASSBOOK convention, which is the bank's view of what it
// owes you — the opposite of how the same account sits in our own ledger,
// where a bank balance is an asset and therefore a debit. The statement is
// presented the way the bank presents it because that is what it is being
// reconciled against.
function balanceLabel(n) {
  const v = round2(n);
  if (v === 0) return { text: inr(0), side: '' };
  return { text: inr(Math.abs(v)), side: v > 0 ? 'Cr' : 'Dr' };
}

function Balance({ value, bold }) {
  const b = balanceLabel(value);
  return (
    <span style={{ fontWeight: bold ? 800 : 700, whiteSpace: 'nowrap' }}>
      {b.text}
      {b.side && (
        <span style={{ fontSize: 10, fontWeight: 700, marginLeft: 3, color: b.side === 'Cr' ? 'var(--green, #059669)' : 'var(--red, #DC2626)' }}>
          {b.side}
        </span>
      )}
    </span>
  );
}

export default function CashBankPage() {
  const t = useT(S);
  const location = useLocation();
  const restored = location.state?.accountingFilters || {};
  const [accounts, setAccounts] = useState([]);
  const [totalBalance, setTotalBalance] = useState(0);
  const [selectedId, setSelectedId] = useState(restored.selectedId ?? 'cash');
  const [range, setRange] = useState(restored.range ?? '30');
  // Seeded with this month so picking "Custom Range" shows a sensible window
  // immediately instead of two empty boxes and the whole ledger.
  const [custom, setCustom] = useState(() => restored.custom ?? ({ from: todayStr().slice(0, 8) + '01', to: todayStr() }));
  const [statement, setStatement] = useState(null);
  const [loading, setLoading] = useState(true);
  const [err, setErr] = useState('');

  const [dialog, setDialog] = useState(null); // 'account' | 'transfer' | 'adjust' | 'moveAll'
  const [editing, setEditing] = useState(null);
  const [openEntryId, setOpenEntryId] = useState(null);   // clicked statement row
  const navigate = useNavigate();

  /**
   * Where a statement row goes when clicked.
   *
   * A receipt has a voucher of its own — the bills it settled, the TDS,
   * the write-offs — so it opens that rather than the generic ledger
   * dialog, which could only ever show the two journal lines. Everything
   * else still opens the dialog, which is the only view it has.
   */
  const openRow = (r) => {
    if (r.source === 'payments' && r.sourceId) {
      navigate(`/payment-view?id=${encodeURIComponent(r.sourceId)}`, {
        state: documentReturnState(location, { selectedId, range, custom, newestFirst }),
      });
      return;
    }
    setOpenEntryId(r.id);
  };
  // Banks offer both; the running balance on each row is unaffected either
  // way, because it is the balance AFTER that transaction, not a re-total of
  // whatever happens to be above it on screen.
  const [newestFirst, setNewestFirst] = useState(restored.newestFirst ?? false);

  const loadAccounts = useCallback(async () => {
    try {
      const r = await accountingApi.bankAccounts();
      setAccounts(r.accounts || []);
      setTotalBalance(r.totalBalance || 0);
      invalidateFundingAccounts();
      setErr('');
    } catch (e) {
      setErr(describeError(e, 'Could not load accounts'));
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { loadAccounts(); }, [loadAccounts]);

  const selected = useMemo(
    () => accounts.find((a) => String(a.id) === String(selectedId)) || null,
    [accounts, selectedId],
  );

  const loadStatement = useCallback(async () => {
    if (!selectedId) return;
    setStatement(null);
    try {
      setStatement(await accountingApi.bankTransactions(selectedId, rangeDates(range, custom)));
    } catch (e) {
      setStatement({ rows: [], error: describeError(e, 'Could not load transactions') });
    }
    // The two custom dates are read individually: keying on the object itself
    // would refetch on every render, since a new one is made each time.
  }, [selectedId, range, custom.from, custom.to]);

  useEffect(() => { loadStatement(); }, [loadStatement]);

  const refreshAll = () => { loadAccounts(); loadStatement(); };

  const banks = accounts.filter((a) => a.type !== 'cash');
  const cashRows = accounts.filter((a) => a.type === 'cash');

  const orderedRows = useMemo(() => {
    const rows = (statement && statement.rows) || [];
    return newestFirst ? [...rows].reverse() : rows;
  }, [statement, newestFirst]);

  // Totals for the rows on screen. Deliberately derived from the SAME rows the
  // table renders rather than fetched separately — a footer that disagrees with
  // the column above it is worse than no footer, and a second source of truth
  // is exactly how that happens.
  const totals = useMemo(() => {
    const rows = (statement && statement.rows) || [];
    const paid = round2(rows.reduce((sum, r) => sum + (r.paid || 0), 0));
    const received = round2(rows.reduce((sum, r) => sum + (r.received || 0), 0));
    return {
      paid,
      received,
      net: round2(received - paid),
      opening: round2((statement && statement.opening) || 0),
      closing: round2((statement && statement.closing) || 0),
      count: rows.length,
    };
  }, [statement]);

  const copyDetails = () => {
    if (!selected) return;
    const lines = [
      selected.accountHolderName && `Account Holder: ${selected.accountHolderName}`,
      selected.accountNumber && `Account Number: ${selected.accountNumber}`,
      selected.ifsc && `IFSC: ${selected.ifsc}`,
      selected.upi && `UPI: ${selected.upi}`,
      selected.bankName && `Bank: ${selected.bankName}${selected.branch ? `, ${selected.branch}` : ''}`,
    ].filter(Boolean).join('\n');
    if (!lines) { showToast('No bank details saved yet', 'error'); return; }
    navigator.clipboard?.writeText(lines)
      .then(() => showToast('Bank details copied', 'success'))
      .catch(() => showToast('Could not copy', 'error'));
  };

  const downloadStatement = () => {
    if (!statement || !statement.rows.length) { showToast('Nothing to download', 'error'); return; }
    const head = ['Date', 'Type', 'Txn No', 'Party', 'Mode', 'Paid', 'Received', 'Balance'];
    const esc = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const csv = [head.join(','), ...statement.rows.map((r) => [
      r.date, typeLabel(r.type), r.txnNo || '', r.party || '', r.mode || '',
      r.paid || 0, r.received || 0, r.balance,
    ].map(esc).join(','))].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = `${(selected?.name || 'statement').replace(/[^\w-]+/g, '-')}.csv`;
    a.click();
    URL.revokeObjectURL(a.href);
  };

  const removeAccount = async (acc) => {
    if (!window.confirm(`Remove "${acc.name}"?\n\nIf it has transactions it is archived, not deleted — its statement is kept.`)) return;
    try {
      const r = await accountingApi.deleteBankAccount(acc.id);
      showToast(r.archived ? 'Account archived — its statement is preserved' : 'Account removed', 'success');
      if (String(selectedId) === String(acc.id)) setSelectedId('cash');
      refreshAll();
    } catch (e) { showToast(describeError(e, 'Could not remove'), 'error'); }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 8 }}>
        <h2 className="crm-page-title">{t('title')}</h2>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm btn-ghost" onClick={() => setDialog('adjust')}>＋ Add/Reduce Money</button>
          <button className="btn btn-sm btn-ghost" onClick={() => setDialog('transfer')}>⇄ Transfer Money</button>
          <button className="btn btn-sm btn-primary" onClick={() => { setEditing(null); setDialog('account'); }}>+ Add New Account</button>
        </div>
      </div>

      {err && <div className="card" style={{ padding: 12, color: 'var(--red)', marginBottom: 12 }}>{err}</div>}

      <div style={{ display: 'flex', gap: 14, alignItems: 'flex-start', flexWrap: 'wrap' }}>
        {/* ── LEFT: account list ── */}
        <div className="card" style={{ flex: '0 1 340px', minWidth: 280, padding: 0, overflow: 'hidden' }}>
          <div className="flex items-center justify-between" style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)' }}>
            <span style={{ fontSize: 13, color: 'var(--text2)' }}>Total Balance:</span>
            <span style={{ fontSize: 17, fontWeight: 800 }}>{inr(totalBalance)}</span>
          </div>

          <SectionHead>Cash</SectionHead>
          {cashRows.map((a) => (
            <AccountRow key={a.id} acc={a} active={String(selectedId) === String(a.id)} onClick={() => setSelectedId(a.id)} />
          ))}

          <div className="flex items-center justify-between" style={{ padding: '10px 16px 6px', borderTop: '1px solid var(--border)' }}>
            <span style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase' }}>Bank Accounts</span>
            <button className="btn btn-xs btn-ghost" onClick={() => { setEditing(null); setDialog('account'); }}>+ Add New Bank</button>
          </div>
          {banks.map((a) => (
            <AccountRow key={a.id} acc={a} active={String(selectedId) === String(a.id)} onClick={() => setSelectedId(a.id)} />
          ))}
          {loading && <div style={{ padding: 20, color: 'var(--text3)', fontSize: 13 }}>Loading…</div>}
        </div>

        {/* ── RIGHT: details + statement ── */}
        <div className="card" style={{ flex: '1 1 560px', minWidth: 320, padding: 0, overflow: 'hidden' }}>
          <div style={{ padding: '10px 16px', borderBottom: '1px solid var(--border)', fontWeight: 700, fontSize: 14 }}>
            Transactions
          </div>

          {selected && (
            <div style={{ padding: '14px 16px', borderBottom: '1px solid var(--border)', display: 'flex', gap: 16, flexWrap: 'wrap' }}>
              <div style={{ flex: '1 1 340px', minWidth: 260 }}>
                {selected.type === 'bank' ? (
                  <>
                    <Detail label="Account Holder's Name" value={selected.accountHolderName} />
                    <Detail label="Account Name" value={selected.accountName || selected.name} />
                    <Detail label="Account Number" value={selected.accountNumber} />
                    <Detail label="IFSC Code" value={selected.ifsc} />
                    <Detail label="UPI" value={selected.upi} />
                    <Detail label="Bank & Branch" value={[selected.bankName, selected.branch].filter(Boolean).join(', ')} />
                  </>
                ) : (
                  <div style={{ fontSize: 13, color: 'var(--text2)' }}>
                    <b style={{ display: 'block', fontSize: 15, color: 'var(--text)' }}>{selected.name}</b>
                    {selected.hint || (selected.type === 'cash' ? 'Notes and coins on the premises.' : '')}
                  </div>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6, minWidth: 180 }}>
                {selected.type === 'bank' && (
                  <>
                    <button className="btn btn-sm btn-ghost" onClick={() => { setEditing(selected); setDialog('account'); }}>Update Bank Details ✏️</button>
                    <button className="btn btn-sm btn-ghost" onClick={copyDetails}>Share Bank Details 🔗</button>
                  </>
                )}
                <button className="btn btn-sm btn-ghost" onClick={downloadStatement}>Download Statement ⬇️</button>
                {selected.type === 'unlinked' && statement && statement.rows.length > 0 && (
                  <button className="btn btn-sm btn-primary" onClick={() => setDialog('moveAll')}>
                    Move all to an account
                  </button>
                )}
                {selected.deletable && (
                  <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)' }} onClick={() => removeAccount(selected)}>Remove Account</button>
                )}
              </div>
            </div>
          )}

          <div className="flex items-center justify-between" style={{ padding: '10px 16px', gap: 8, flexWrap: 'wrap' }}>
            <div className="flex items-center" style={{ gap: 8, flexWrap: 'wrap' }}>
              <select
                className="input"
                style={{ width: 'auto', minWidth: 190 }}
                value={range}
                data-testid="statement-range"
                onChange={(e) => setRange(e.target.value)}
              >
                {RANGES.map((r) => <option key={r.key} value={r.key}>📅 {r.label}</option>)}
              </select>
              {range === 'custom' && (
                <>
                  <input className="input" type="date" style={{ width: 150 }} value={custom.from}
                    data-testid="statement-from" max={custom.to || undefined}
                    onChange={(e) => setCustom((c) => ({ ...c, from: e.target.value }))} />
                  <span style={{ color: 'var(--text3)' }}>→</span>
                  <input className="input" type="date" style={{ width: 150 }} value={custom.to}
                    data-testid="statement-to" min={custom.from || undefined}
                    onChange={(e) => setCustom((c) => ({ ...c, to: e.target.value }))} />
                </>
              )}
            </div>
            <div className="flex items-center" style={{ gap: 10, flexWrap: 'wrap' }}>
              <button
                type="button"
                className="btn btn-xs btn-ghost"
                onClick={() => setNewestFirst((v) => !v)}
                title="Change the order rows are listed in"
              >
                {newestFirst ? '↓ Newest first' : '↑ Oldest first'}
              </button>
              {statement && (
                <span style={{ fontSize: 12, color: 'var(--text3)' }}>
                  Closing <b style={{ color: 'var(--text)' }}>{inr(statement.closing || 0)}</b>
                </span>
              )}
            </div>
          </div>

          <div style={{ overflowX: 'auto' }}>
            <div style={{ minWidth: 720 }}>
              <StatementHeader />
              {!statement && <Empty>Loading…</Empty>}
              {statement && statement.error && <Empty color="var(--red)">{statement.error}</Empty>}
              {statement && !statement.error && !statement.rows.length && (
                <Empty>No transactions in this period.</Empty>
              )}
              {/* Balance brought forward. A bank statement always opens with
                  it, so the first transaction's balance has something to be
                  read against — and so an account whose opening balance was
                  entered later doesn't appear to start mid-air. */}
              {statement && !statement.error && !newestFirst && (
                <BroughtForward label="Opening Balance (B/F)" date={statement.from} value={statement.opening || 0} />
              )}
              {statement && !statement.error && newestFirst && statement.rows.length > 0 && (
                <BroughtForward label="Closing Balance (C/F)" date={statement.to} value={statement.closing || 0} />
              )}

              {statement && orderedRows.map((r) => (
                <div
                  key={r.id}
                  role="button"
                  tabIndex={0}
                  title="Open this transaction"
                  data-testid="statement-row"
                  onClick={() => openRow(r)}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); openRow(r); } }}
                  onMouseEnter={(e) => { e.currentTarget.style.background = 'var(--surface2)'; }}
                  onMouseLeave={(e) => { e.currentTarget.style.background = 'transparent'; }}
                  style={{ ...ROW, cursor: 'pointer' }}
                >
                  <div style={{ color: 'var(--text2)' }}>{r.date}</div>
                  <div style={{ fontWeight: 600 }}>{typeLabel(r.type)}</div>
                  <div style={{ fontFamily: 'monospace', fontSize: 11.5, color: 'var(--text2)', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                    {r.txnNo || '—'}
                  </div>
                  <div style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.party || r.memo || '—'}
                  </div>
                  <div style={{ color: 'var(--text2)' }}>{r.mode || '—'}</div>
                  <div style={{ textAlign: 'right', color: r.paid ? 'var(--red, #DC2626)' : 'var(--text3)' }}>
                    {r.paid ? inr(r.paid) : '-'}
                  </div>
                  <div style={{ textAlign: 'right', color: r.received ? 'var(--green, #059669)' : 'var(--text3)' }}>
                    {r.received ? inr(r.received) : '-'}
                  </div>
                  <div style={{ textAlign: 'right' }}><Balance value={r.balance} /></div>
                </div>
              ))}

              {statement && !statement.error && !newestFirst && statement.rows.length > 0 && (
                <BroughtForward label="Closing Balance (C/F)" date={statement.to} value={statement.closing || 0} />
              )}
              {statement && !statement.error && newestFirst && (
                <BroughtForward label="Opening Balance (B/F)" date={statement.from} value={statement.opening || 0} />
              )}

              {statement && !statement.error && statement.rows.length > 0 && (
                <div style={{ ...ROW, background: 'var(--surface2)', borderTop: '2px solid var(--border)', fontWeight: 700 }}>
                  <div style={{ gridColumn: '1 / 6', color: 'var(--text2)' }}>
                    Total · {totals.count} transaction{totals.count === 1 ? '' : 's'}
                  </div>
                  <div style={{ textAlign: 'right', color: 'var(--red, #DC2626)' }}>
                    {totals.paid ? inr(totals.paid) : '-'}
                  </div>
                  <div style={{ textAlign: 'right', color: 'var(--green, #059669)' }}>
                    {totals.received ? inr(totals.received) : '-'}
                  </div>
                  <div style={{ textAlign: 'right' }}><Balance value={totals.closing} bold /></div>
                </div>
              )}
            </div>
          </div>

          {statement && !statement.error && statement.rows.length > 0 && (
            <div data-testid="statement-totals" style={{ padding: '12px 16px', borderTop: '1px solid var(--border)', display: 'flex', gap: 22, flexWrap: 'wrap', justifyContent: 'flex-end' }}>
              <Total label="Opening Balance" value={inr(totals.opening)} />
              <Total label="Total Received" value={inr(totals.received)} color="var(--green, #059669)" />
              <Total label="Total Paid" value={inr(totals.paid)} color="var(--red, #DC2626)" />
              {/* Opening + net movement must equal the closing balance. Showing
                  the net beside both is what lets someone check that by eye. */}
              <Total
                label="Net Change"
                value={`${totals.net >= 0 ? '+' : '-'} ${inr(Math.abs(totals.net))}`}
                color={totals.net >= 0 ? 'var(--green, #059669)' : 'var(--red, #DC2626)'}
              />
              <Total label="Closing Balance" value={inr(totals.closing)} strong />
              <Total label="Total Balance (all accounts)" value={inr(totalBalance)} strong />
            </div>
          )}

          {statement && !statement.error && statement.rows.length > 0 && (
            <div style={{ padding: '0 16px 12px', fontSize: 11, color: 'var(--text3)' }}>
              Balance runs down the page, updating after every transaction — the same way a passbook does.
              <b> Cr</b> means money in the account, <b>Dr</b> means overdrawn.
            </div>
          )}
        </div>
      </div>

      {dialog === 'account' && (
        <AccountDialog
          account={editing}
          onClose={() => { setDialog(null); setEditing(null); }}
          onSaved={() => { setDialog(null); setEditing(null); refreshAll(); }}
        />
      )}
      {dialog === 'transfer' && (
        <TransferDialog accounts={accounts} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refreshAll(); }} />
      )}
      {dialog === 'adjust' && (
        <AdjustDialog accounts={accounts} initialId={selectedId} onClose={() => setDialog(null)} onSaved={() => { setDialog(null); refreshAll(); }} />
      )}
      {dialog === 'moveAll' && (
        <MoveAllDialog
          accounts={accounts}
          fromName={selected && selected.name}
          entryIds={(statement && statement.rows ? statement.rows : []).map((r) => r.id)}
          onClose={() => setDialog(null)}
          onSaved={() => { setDialog(null); refreshAll(); }}
        />
      )}
      {openEntryId && (
        <EntryDialog
          entryId={openEntryId}
          accounts={accounts}
          onClose={() => setOpenEntryId(null)}
          onMoved={() => { setOpenEntryId(null); refreshAll(); }}
        />
      )}
    </div>
  );
}

const COLS = '92px 110px 110px 1fr 92px 96px 96px 104px';
const ROW = {
  display: 'grid', gridTemplateColumns: COLS, gap: 8, padding: '10px 16px',
  borderTop: '1px solid var(--border)', fontSize: 12.5, alignItems: 'center',
};

function StatementHeader() {
  return (
    <div style={{ ...ROW, borderTop: '1px solid var(--border)', background: 'var(--surface2)', fontSize: 10.5, fontWeight: 700, textTransform: 'uppercase', color: 'var(--text3)' }}>
      <div>Date</div><div>Type</div><div>Txn No</div><div>Party</div><div>Mode</div>
      <div style={{ textAlign: 'right' }}>Paid</div>
      <div style={{ textAlign: 'right' }}>Received</div>
      <div style={{ textAlign: 'right' }}>Balance</div>
    </div>
  );
}

// The brought-forward / carried-forward line. Not a transaction, so it has no
// paid or received figure and is deliberately not clickable — there is no
// underlying entry to open.
function BroughtForward({ label, date, value }) {
  return (
    <div data-testid="carried-row" style={{ ...ROW, background: 'var(--surface2)', color: 'var(--text2)' }}>
      <div>{date || ''}</div>
      <div style={{ gridColumn: '2 / 6', fontWeight: 700 }}>{label}</div>
      <div style={{ textAlign: 'right', color: 'var(--text3)' }}>-</div>
      <div style={{ textAlign: 'right', color: 'var(--text3)' }}>-</div>
      <div style={{ textAlign: 'right' }}><Balance value={value} /></div>
    </div>
  );
}

function Total({ label, value, color, strong }) {
  return (
    <div style={{ textAlign: 'right' }}>
      <div style={{ fontSize: 10.5, color: 'var(--text3)', textTransform: 'uppercase', fontWeight: 700, letterSpacing: '.03em' }}>
        {label}
      </div>
      <div style={{ fontSize: strong ? 17 : 14, fontWeight: strong ? 800 : 700, color: color || 'var(--text)' }}>
        {value}
      </div>
    </div>
  );
}

const Empty = ({ children, color }) => (
  <div style={{ padding: 34, textAlign: 'center', color: color || 'var(--text3)', fontSize: 13, borderTop: '1px solid var(--border)' }}>{children}</div>
);

const SectionHead = ({ children }) => (
  <div style={{ padding: '10px 16px 4px', fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', borderTop: '1px solid var(--border)' }}>
    {children}
  </div>
);

function Detail({ label, value }) {
  return (
    <div style={{ display: 'flex', gap: 8, fontSize: 12.5, padding: '2px 0' }}>
      <span style={{ color: 'var(--text3)', width: 150, flexShrink: 0 }}>{label}</span>
      <span style={{ color: 'var(--text3)' }}>:</span>
      <span style={{ fontWeight: 500, wordBreak: 'break-word' }}>{value || '—'}</span>
    </div>
  );
}

function AccountRow({ acc, active, onClick }) {
  return (
    <button
      type="button"
      onClick={onClick}
      style={{
        display: 'flex', alignItems: 'center', gap: 10, width: '100%', textAlign: 'left',
        padding: '12px 16px', border: 'none', cursor: 'pointer', fontSize: 13,
        background: active ? 'var(--surface2)' : 'transparent',
        borderLeft: `3px solid ${active ? 'var(--primary, #2563EB)' : 'transparent'}`,
        color: 'var(--text)',
      }}
    >
      <span style={{ fontSize: 18 }}>{ICONS[acc.type] || '🏦'}</span>
      <span style={{ flex: 1, minWidth: 0 }}>
        <span style={{ display: 'block', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
          {acc.name}
        </span>
        {acc.accountNumber && (
          <span style={{ display: 'block', fontSize: 11, color: 'var(--text3)' }}>{acc.accountNumber}</span>
        )}
      </span>
      <span style={{ fontWeight: 700 }}>{inr(acc.balance)}</span>
    </button>
  );
}

/* ─────────────────────────────── Dialogs ─────────────────────────────── */

function Modal({ title, children, onClose, footer, width = 460 }) {
  return (
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <div className="card" onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: width, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', padding: 18, boxShadow: '0 20px 25px -5px rgba(0,0,0,0.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16, fontWeight: 700 }}>{title}</h3>
          <button aria-label="Close" type="button" className="btn btn-xs btn-ghost" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>
        {children}
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 14 }}>{footer}</div>
      </div>
    </div>
  );
}

function AccountDialog({ account, onClose, onSaved }) {
  const isEdit = !!account;
  const [f, setF] = useState({
    name: account?.name || '',
    accountHolderName: account?.accountHolderName || '',
    accountName: account?.accountName || '',
    accountNumber: account?.accountNumber || '',
    ifsc: account?.ifsc || '',
    upi: account?.upi || '',
    bankName: account?.bankName || '',
    branch: account?.branch || '',
    openingBalance: '',
    openingDate: todayStr(),
  });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!String(f.name).trim()) { showToast('Account name is required', 'error'); return; }
    setBusy(true);
    try {
      if (isEdit) {
        const { openingBalance, ...rest } = f;
        await accountingApi.updateBankAccount(account.id, rest);
        showToast('Bank details updated', 'success');
      } else {
        await accountingApi.createBankAccount({ ...f, openingBalance: Number(f.openingBalance) || 0, openingDate: f.openingDate });
        showToast('Account added', 'success');
      }
      onSaved();
    } catch (e) {
      showToast(describeError(e, 'Could not save'), 'error');
    } finally { setBusy(false); }
  };

  return (
    <Modal
      title={isEdit ? 'Update Bank Details' : 'Add New Account'}
      onClose={onClose}
      width={520}
      footer={<>
        <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-sm btn-primary" onClick={save} disabled={busy}>{busy ? '…' : 'Save'}</button>
      </>}
    >
      <div className="form-group">
        <label>Account Name *</label>
        <input className="input" value={f.name} onChange={(e) => set('name', e.target.value)} placeholder="e.g. IDFC Current" autoFocus />
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>Account Holder's Name</label>
          <input className="input" value={f.accountHolderName} onChange={(e) => set('accountHolderName', e.target.value)} />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Account Number</label>
          <input className="input" value={f.accountNumber} onChange={(e) => set('accountNumber', e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>IFSC Code</label>
          <input className="input" value={f.ifsc} onChange={(e) => set('ifsc', e.target.value.toUpperCase())} />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>UPI</label>
          <input className="input" value={f.upi} onChange={(e) => set('upi', e.target.value)} />
        </div>
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>Bank Name</label>
          <input className="input" value={f.bankName} onChange={(e) => set('bankName', e.target.value)} />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Branch</label>
          <input className="input" value={f.branch} onChange={(e) => set('branch', e.target.value)} />
        </div>
      </div>
      {!isEdit ? (
        <>
        <div className="flex gap-2">
          <div className="form-group" style={{ flex: 1 }}>
            <label>Opening Balance</label>
            <input className="input input-num" type="number" value={f.openingBalance} onChange={(e) => set('openingBalance', e.target.value)} placeholder="0" />
          </div>
          <div className="form-group" style={{ flex: 1 }}>
            <label>As on</label>
            <input className="input" type="date" value={f.openingDate} onChange={(e) => set('openingDate', e.target.value)} />
          </div>
        </div>
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: -6, marginBottom: 10 }}>
          What was in the account on that date. Date it BEFORE the account&apos;s oldest
          transaction — an opening balance dated later lands in the middle of the
          statement instead of at the top. Posted against Opening Balance so the books
          stay balanced.
        </div>
        </>
      ) : (
        <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>
          The opening balance isn't editable — it has a ledger entry behind it. To correct a
          balance use <b>Add/Reduce Money</b>, which leaves a dated trail.
        </div>
      )}
    </Modal>
  );
}

function TransferDialog({ accounts, onClose, onSaved }) {
  const usable = accounts.filter((a) => a.type !== 'unlinked');
  const [f, setF] = useState({ fromId: usable[0]?.id || '', toId: usable[1]?.id || '', amount: '', date: todayStr(), memo: '' });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!(Number(f.amount) > 0)) { showToast('Enter an amount', 'error'); return; }
    if (f.fromId === f.toId) { showToast('Choose two different accounts', 'error'); return; }
    setBusy(true);
    try {
      await accountingApi.bankTransfer({ ...f, amount: Number(f.amount) });
      showToast('Transfer recorded', 'success');
      onSaved();
    } catch (e) { showToast(describeError(e, 'Could not transfer'), 'error'); }
    finally { setBusy(false); }
  };

  const opts = (sel) => usable.map((a) => <option key={a.id} value={a.id}>{a.name} ({inr(a.balance)})</option>);

  return (
    <Modal
      title="Transfer Money"
      onClose={onClose}
      footer={<>
        <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-sm btn-primary" onClick={save} disabled={busy}>{busy ? '…' : 'Transfer'}</button>
      </>}
    >
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>From</label>
          <select className="input" value={f.fromId} onChange={(e) => set('fromId', e.target.value)}>{opts()}</select>
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>To</label>
          <select className="input" value={f.toId} onChange={(e) => set('toId', e.target.value)}>{opts()}</select>
        </div>
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>Amount</label>
          <input className="input input-num" type="number" value={f.amount} onChange={(e) => set('amount', e.target.value)} autoFocus />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Date</label>
          <input className="input" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} />
        </div>
      </div>
      <div className="form-group">
        <label>Note (optional)</label>
        <input className="input" value={f.memo} onChange={(e) => set('memo', e.target.value)} placeholder="e.g. Cash deposited" />
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>
        Moving your own money between your own accounts. It is not income or expense, so it
        changes neither the P&amp;L nor your total balance.
      </div>
    </Modal>
  );
}

function AdjustDialog({ accounts, initialId, onClose, onSaved }) {
  const usable = accounts.filter((a) => a.type !== 'unlinked');
  const [f, setF] = useState({
    accountId: usable.some((a) => String(a.id) === String(initialId)) ? initialId : (usable[0]?.id || ''),
    direction: 'add', amount: '', date: todayStr(), reason: '',
  });
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));
  const [busy, setBusy] = useState(false);

  const save = async () => {
    if (!(Number(f.amount) > 0)) { showToast('Enter an amount', 'error'); return; }
    setBusy(true);
    try {
      await accountingApi.bankAdjust({ ...f, amount: Number(f.amount) });
      showToast(f.direction === 'add' ? 'Money added' : 'Money reduced', 'success');
      onSaved();
    } catch (e) { showToast(describeError(e, 'Could not adjust'), 'error'); }
    finally { setBusy(false); }
  };

  return (
    <Modal
      title="Add / Reduce Money"
      onClose={onClose}
      footer={<>
        <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
        <button className="btn btn-sm btn-primary" onClick={save} disabled={busy}>{busy ? '…' : 'Save'}</button>
      </>}
    >
      <div className="form-group">
        <label>Account</label>
        <select className="input" value={f.accountId} onChange={(e) => set('accountId', e.target.value)}>
          {usable.map((a) => <option key={a.id} value={a.id}>{a.name} ({inr(a.balance)})</option>)}
        </select>
      </div>
      <div className="flex gap-2">
        <div className="form-group" style={{ flex: 1 }}>
          <label>Action</label>
          <select className="input" value={f.direction} onChange={(e) => set('direction', e.target.value)}>
            <option value="add">Add money</option>
            <option value="reduce">Reduce money</option>
          </select>
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Amount</label>
          <input className="input input-num" type="number" value={f.amount} onChange={(e) => set('amount', e.target.value)} autoFocus />
        </div>
        <div className="form-group" style={{ flex: 1 }}>
          <label>Date</label>
          <input className="input" type="date" value={f.date} onChange={(e) => set('date', e.target.value)} />
        </div>
      </div>
      <div className="form-group">
        <label>Reason</label>
        <input className="input" value={f.reason} onChange={(e) => set('reason', e.target.value)} placeholder="e.g. Owner cash introduced" />
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>
        An adjustment still has to land somewhere — an asset cannot change on its own.
        Adding is booked to <b>Owner&apos;s Capital</b>, reducing to <b>Expenses</b>.
      </div>
    </Modal>
  );
}

/**
 * One statement row, opened.
 *
 * The action it offers is a RECLASSIFICATION, not a transfer — it corrects
 * which account a transaction already went through. No money moves and no new
 * entry appears, so the totals are unchanged; only the attribution is fixed.
 * That is exactly what Unlinked Transactions need: the money genuinely arrived,
 * the record just never said where.
 */
function EntryDialog({ entryId, accounts, onClose, onMoved }) {
  const [entry, setEntry] = useState(null);
  const [err, setErr] = useState('');
  const [toId, setToId] = useState('');
  const [busy, setBusy] = useState(false);
  const [mode, setMode] = useState('view');   // view | edit
  const [form, setForm] = useState(null);

  useEffect(() => {
    let dead = false;
    accountingApi.bankEntry(entryId)
      .then((e) => { if (!dead) setEntry(e); })
      .catch((e) => { if (!dead) setErr(describeError(e, 'Could not open this transaction')); });
    return () => { dead = true; };
  }, [entryId]);

  // What kind of row this is, as far as editing goes. The server decides
  // `editable`; this is only which form to show.
  const kind = entry && entry.ref ? entry.ref.collection : null;
  const isTransfer = kind === 'bankTransfers';
  const isPayment = kind === 'payments';
  // Is the edit form currently pointing at the cash drawer? Decides whether
  // Mode is a free choice or forced to Cash.
  const cashSelected = !!(form && accounts.find(
    (a) => String(a.id) === String(form.accountId) && a.type === 'cash',
  ));

  const startEdit = () => {
    const src = entry.source || {};
    const base = { amount: src.amount ?? '', date: src.date || entry.date };
    if (isTransfer) {
      setForm({ ...base, fromId: src.fromId || '', toId: src.toId || '', memo: src.memo || '' });
    } else if (isPayment) {
      // A receipt already sits in an account; the picker starts there so
      // saving without touching it cannot move the money somewhere else.
      setForm({
        ...base,
        accountId: (entry.fundingAccount && entry.fundingAccount.id) || '',
        mode: src.mode || '',
        reference: src.reference || '',
      });
    } else {
      setForm({ ...base, accountId: src.accountId || '', direction: src.direction || 'add', reason: src.reason || '' });
    }
    setMode('edit');
  };

  const save = async () => {
    if (!(Number(form.amount) > 0)) { showToast('Amount must be greater than 0', 'error'); return; }
    setBusy(true);
    try {
      await accountingApi.bankEntryUpdate(entryId, form);
      showToast('Saved', 'success');
      onMoved();                       // closes and refreshes, same as a move
    } catch (e) {
      showToast(describeError(e, 'Could not save'), 'error');
      setBusy(false);
    }
  };

  const remove = async () => {
    const what = isTransfer ? 'transfer' : (isPayment ? 'payment' : 'entry');
    // A payment is the one whose deletion reaches beyond this screen, so say so.
    const extra = isPayment
      ? '\n\nThe bill it settled gets its balance back and may stop showing as paid.'
      : '';
    if (!window.confirm(`Delete this ${what}?${extra}\n\nIt is removed from the books and the balances recalculate. This cannot be undone.`)) return;
    setBusy(true);
    try {
      await accountingApi.bankEntryDelete(entryId);
      showToast('Deleted', 'success');
      onMoved();
    } catch (e) {
      showToast(describeError(e, 'Could not delete'), 'error');
      setBusy(false);
    }
  };

  // Where a row that belongs to another screen is actually edited. The server
  // resolves the link, because only it knows that a payment's screen is keyed
  // by the invoice it settled rather than by the payment itself.
  const sourceHref = entry && entry.sourceScreen && entry.sourceScreen.href;

  const destinations = accounts.filter(
    (a) => a.type !== 'unlinked' && a.key !== (entry && entry.fundingAccount && entry.fundingAccount.key),
  );

  const move = async () => {
    if (!toId) { showToast('Choose an account', 'error'); return; }
    setBusy(true);
    try {
      const r = await accountingApi.bankReassign({ entryIds: [entryId], toAccountId: toId });
      if (r.movedCount) {
        showToast(`Moved to ${r.to.name}`, 'success');
        onMoved();
      } else {
        showToast((r.skipped && r.skipped[0] && r.skipped[0].reason) || 'Nothing moved', 'error');
        setBusy(false);
      }
    } catch (e) {
      showToast(describeError(e, 'Could not move'), 'error');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={mode === 'edit' ? (isTransfer ? 'Edit Transfer' : 'Edit Entry') : 'Transaction'}
      onClose={onClose}
      width={520}
      footer={mode === 'edit' ? (
        <>
          <button className="btn btn-sm btn-ghost" onClick={() => setMode('view')} disabled={busy}>Cancel</button>
          <button className="btn btn-sm btn-primary" onClick={save} disabled={busy} data-testid="entry-save">
            {busy ? '…' : 'Save'}
          </button>
        </>
      ) : (
        <>
          {/* Delete sits apart from the others: it is the one button here that
              cannot be taken back. */}
          {entry && entry.editable && (
            <button className="btn btn-sm btn-ghost" style={{ color: 'var(--red)', marginRight: 'auto' }}
              onClick={remove} disabled={busy} data-testid="entry-delete">Delete</button>
          )}
          <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>Close</button>
          {entry && entry.editable && (
            <button className="btn btn-sm btn-primary" onClick={startEdit} disabled={busy} data-testid="entry-edit">
              Edit
            </button>
          )}
          {entry && entry.reassignable && (
            <button className="btn btn-sm btn-primary" onClick={move} disabled={busy || !toId}>
              {busy ? '…' : 'Move'}
            </button>
          )}
        </>
      )}
    >
      {err && <div style={{ color: 'var(--red)', fontSize: 13 }}>{err}</div>}
      {!entry && !err && <div style={{ color: 'var(--text3)', fontSize: 13 }}>Loading…</div>}

      {entry && mode === 'edit' && (
        <>
          <div className="form-group">
            <label>Date</label>
            <input className="input" type="date" value={form.date || ''}
              onChange={(e) => setForm((f) => ({ ...f, date: e.target.value }))} />
          </div>
          <div className="form-group">
            <label>Amount</label>
            <input className="input" type="number" min="0" step="0.01" value={form.amount}
              data-testid="entry-amount"
              onChange={(e) => setForm((f) => ({ ...f, amount: e.target.value }))} />
          </div>

          {isPayment ? (
            <>
              <div className="form-group">
                <label>Paid through</label>
                <select className="input" value={form.accountId} data-testid="entry-account"
                  onChange={(e) => {
                    const acc = accounts.find((a) => String(a.id) === String(e.target.value));
                    // Moving a receipt into the drawer makes its mode Cash, and
                    // out of the drawer stops it claiming to be. The server
                    // resolves a cash account by MODE when there is no bank
                    // account behind it, so a mismatch here would file the money
                    // under Unlinked Transactions instead of the drawer.
                    setForm((f) => ({
                      ...f,
                      accountId: e.target.value,
                      mode: acc && acc.type === 'cash'
                        ? 'Cash'
                        : (isCashMode(f.mode) ? 'Bank Transfer' : f.mode),
                    }));
                  }}>
                  {accounts.filter((a) => a.type !== 'unlinked')
                    .map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Mode</label>
                {/* Locked on the drawer, because there the mode is not a label:
                    with no bank account behind it, the mode is what tells the
                    server this is cash rather than an unattributed bank
                    receipt. On a bank account it is descriptive — the account
                    decides — so it stays free to pick. */}
                <select className="input" value={form.mode || ''} data-testid="entry-mode"
                  disabled={cashSelected}
                  onChange={(e) => setForm((f) => ({ ...f, mode: e.target.value }))}>
                  {!form.mode && <option value="">— choose —</option>}
                  {modeOptions(form.mode).map((m) => <option key={m} value={m}>{m}</option>)}
                </select>
                {cashSelected && (
                  <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 3 }}>
                    Money in the drawer is always Cash. Pick a bank account above to change this.
                  </div>
                )}
              </div>
              <div className="form-group">
                <label>Reference</label>
                <input className="input" value={form.reference || ''} placeholder="UTR, cheque no…"
                  onChange={(e) => setForm((f) => ({ ...f, reference: e.target.value }))} />
              </div>
              {/* The party and the bill are what this receipt settles. Changing
                  either is a different payment, so they are shown, not edited. */}
              <Detail label="Party" value={entry.party} />
              <Detail label="Against" value={entry.source && entry.source.invoiceNo} />
            </>
          ) : isTransfer ? (
            <>
              <div className="form-group">
                <label>From</label>
                <select className="input" value={form.fromId}
                  onChange={(e) => setForm((f) => ({ ...f, fromId: e.target.value }))}>
                  {accounts.filter((a) => a.type !== 'unlinked')
                    .map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>To</label>
                <select className="input" value={form.toId}
                  onChange={(e) => setForm((f) => ({ ...f, toId: e.target.value }))}>
                  {accounts.filter((a) => a.type !== 'unlinked')
                    .map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Note</label>
                <input className="input" value={form.memo || ''}
                  onChange={(e) => setForm((f) => ({ ...f, memo: e.target.value }))} />
              </div>
            </>
          ) : (
            <>
              <div className="form-group">
                <label>Account</label>
                <select className="input" value={form.accountId}
                  onChange={(e) => setForm((f) => ({ ...f, accountId: e.target.value }))}>
                  {accounts.filter((a) => a.type !== 'unlinked')
                    .map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div className="form-group">
                <label>Direction</label>
                <select className="input" value={form.direction} data-testid="entry-direction"
                  onChange={(e) => setForm((f) => ({ ...f, direction: e.target.value }))}>
                  <option value="add">Money Added</option>
                  <option value="reduce">Money Reduced</option>
                </select>
              </div>
              <div className="form-group">
                <label>Reason</label>
                <input className="input" value={form.reason || ''}
                  onChange={(e) => setForm((f) => ({ ...f, reason: e.target.value }))} />
              </div>
            </>
          )}

          <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>
            Saving rewrites this entry in the books and recalculates the balances
            from it. The Balance Sheet and the Day Book follow automatically.
            {isPayment && ' The bill this settles is re-totalled too, so its paid amount stays correct.'}
          </div>
        </>
      )}

      {entry && mode === 'view' && (
        <>
          <Detail label="Date" value={entry.date} />
          <Detail label="Type" value={typeLabel(entry.type)} />
          <Detail label="Txn No" value={entry.txnNo} />
          <Detail label="Party" value={entry.party} />
          <Detail label="Mode" value={entry.mode} />
          <Detail label="Note" value={entry.memo} />
          <Detail label="Currently in" value={entry.fundingAccount && entry.fundingAccount.name} />

          <div style={{ fontSize: 11, fontWeight: 700, color: 'var(--text3)', textTransform: 'uppercase', margin: '12px 0 4px' }}>
            Ledger entry
          </div>
          <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
            {entry.lines.map((l, i) => (
              <div key={i} style={{ display: 'grid', gridTemplateColumns: '1fr 96px 96px', gap: 8, padding: '7px 10px', fontSize: 12.5, borderTop: i ? '1px solid var(--border)' : 'none' }}>
                <span>{l.name}</span>
                <span style={{ textAlign: 'right' }}>{l.dr ? inr(l.dr) : ''}</span>
                <span style={{ textAlign: 'right' }}>{l.cr ? inr(l.cr) : ''}</span>
              </div>
            ))}
          </div>

          {entry.reassignable ? (
            <div style={{ marginTop: 14 }}>
              <div className="form-group" style={{ marginBottom: 6 }}>
                <label>Move this transaction to</label>
                <select className="input" value={toId} onChange={(e) => setToId(e.target.value)}>
                  <option value="">— choose an account —</option>
                  {destinations.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
                </select>
              </div>
              <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>
                This corrects <b>which account</b> the money went through. It is not a
                transfer — nothing moves and no new entry is created, so your total
                balance stays the same. Use it for cash recorded as bank, or the other
                way round.
              </div>
            </div>
          ) : (
            <div style={{ marginTop: 14, padding: '9px 12px', borderRadius: 8, background: 'rgba(245,158,11,.12)', color: 'var(--amber, #B45309)', fontSize: 12.5 }}>
              {entry.reassignBlockedReason || 'This transaction cannot be moved.'}
            </div>
          )}

          {/* A row the books derived from somewhere else. Editing it here would
              look right until that document re-posted, and deleting it would
              leave an invoice still claiming it was paid — so this points at
              the screen that owns it instead of offering buttons that lie. */}
          {!entry.editable && entry.sourceScreen && (
            <div style={{ marginTop: 10, fontSize: 12.5, color: 'var(--text3)' }}>
              This row comes from a <b>{entry.sourceScreen.label}</b>. Edit or delete
              it there and this statement follows.
              {sourceHref && (
                <> <a href={sourceHref} style={{ fontWeight: 600 }}>Open the {entry.sourceScreen.label} →</a></>
              )}
            </div>
          )}
        </>
      )}
    </Modal>
  );
}

// Bulk version of the same correction, offered on Unlinked Transactions because
// that is where a whole batch of uncaptured payments piles up.
function MoveAllDialog({ accounts, fromName, entryIds, onClose, onSaved }) {
  const [toId, setToId] = useState('');
  const [busy, setBusy] = useState(false);
  const destinations = accounts.filter((a) => a.type !== 'unlinked');

  const move = async () => {
    if (!toId) { showToast('Choose an account', 'error'); return; }
    setBusy(true);
    try {
      const r = await accountingApi.bankReassign({ entryIds, toAccountId: toId });
      showToast(
        `Moved ${r.movedCount} to ${r.to.name}` + (r.skippedCount ? ` · ${r.skippedCount} skipped` : ''),
        r.movedCount ? 'success' : 'error',
      );
      onSaved();
    } catch (e) {
      showToast(describeError(e, 'Could not move'), 'error');
      setBusy(false);
    }
  };

  return (
    <Modal
      title={`Move all from ${fromName || 'this account'}`}
      onClose={onClose}
      footer={(
        <>
          <button className="btn btn-sm btn-ghost" onClick={onClose} disabled={busy}>Cancel</button>
          <button className="btn btn-sm btn-primary" onClick={move} disabled={busy || !toId}>
            {busy ? '…' : `Move ${entryIds.length}`}
          </button>
        </>
      )}
    >
      <div className="form-group">
        <label>Move these {entryIds.length} transaction(s) to</label>
        <select className="input" value={toId} onChange={(e) => setToId(e.target.value)}>
          <option value="">— choose an account —</option>
          {destinations.map((a) => <option key={a.id} value={a.id}>{a.name}</option>)}
        </select>
      </div>
      <div style={{ fontSize: 11.5, color: 'var(--text3)' }}>
        Only do this if all of them really went through that one account. Anything that
        cannot be moved (a transfer, for instance) is skipped and reported, never forced.
      </div>
    </Modal>
  );
}
