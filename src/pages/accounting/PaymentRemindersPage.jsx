import Icon from '../../components/common/Icon';
/**
 * The accountant's chase list (#17).
 *
 * Who owes money, oldest first, with what was said last time anyone rang.
 *
 * One thing this screen is careful about: most bills on this book carry no
 * agreed due date, so their date is worked out from the invoice date plus
 * the shop's default credit period. Every such row says so. An accountant
 * ringing a customer needs to know whether "this was due on the 12th" is
 * something the customer agreed to or something we assumed, because those
 * are different conversations.
 */
import { useEffect, useState, useCallback } from 'react';
import { Kpi, KpiGrid } from '../../components/common/DashboardCharts';
import { paymentRemindersApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/common/toast';
import ExportButtons from '../../components/common/reportExport';

const CHASE_ROLES = ['owner', 'admin', 'superadmin', 'manager', 'accountant', 'cashier'];
const MANAGER_ROLES = ['owner', 'admin', 'superadmin', 'manager'];

const STATUS = [
  { key: 'promised', label: 'Promised to pay' },
  { key: 'partial', label: 'Paid part of it' },
  { key: 'no_answer', label: 'No answer' },
  { key: 'disputed', label: 'Disputes the bill' },
  { key: 'refused', label: 'Refusing to pay' },
  { key: 'note', label: 'Just a note' },
];

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const card = { background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, padding: 16, marginBottom: 14 };

export function reminderPhone(value) {
  const digits = String(value || '').replace(/\D/g, '');
  const normalized = digits.length === 10 ? `91${digits}` : digits;
  return /^[1-9]\d{9,14}$/.test(normalized) ? normalized : '';
}

export default function PaymentRemindersPage() {
  const { profile } = useAuth();
  const allowed = CHASE_ROLES.includes(profile?.role);
  const isManager = MANAGER_ROLES.includes(profile?.role);

  const [data, setData] = useState(null);
  const [busy, setBusy] = useState(false);
  const [bucket, setBucket] = useState('');
  const [hideSnoozed, setHideSnoozed] = useState(true);
  const [open, setOpen] = useState(null);
  const [form, setForm] = useState({ status: 'promised', note: '', nextFollowUpDate: '' });
  const [cfg, setCfg] = useState(null);
  const [message, setMessage] = useState(null);
  const [draft, setDraft] = useState('');

  const load = useCallback(async () => {
    setBusy(true);
    try { setData(await paymentRemindersApi.list()); } catch (e) {
      showToast(e.response?.data?.error || 'Could not load the list', 'error');
    } finally { setBusy(false); }
  }, []);

  useEffect(() => { if (allowed) load(); }, [allowed, load]);
  useEffect(() => { if (isManager) paymentRemindersApi.settings().then(setCfg).catch(() => {}); }, [isManager]);

  const save = async () => {
    if (!open) return;
    setBusy(true);
    try {
      await paymentRemindersApi.followUp(open.invoiceId, form);
      showToast('Follow-up recorded', 'success');
      setOpen(null);
      setForm({ status: 'promised', note: '', nextFollowUpDate: '' });
      await load();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not record that', 'error');
    } finally { setBusy(false); }
  };

  const saveCfg = async (patch) => {
    try {
      const r = await paymentRemindersApi.saveSettings(patch);
      setCfg(r.settings);
      showToast('Saved', 'success');
      await load();
    } catch (e) { showToast(e.response?.data?.error || 'Could not save', 'error'); }
  };

  if (!allowed) return <div style={{ padding: 24 }} data-testid="not-allowed">You do not have access to collections.</div>;
  if (!data) return <div style={{ padding: 24, color: 'var(--text3)' }}>Loading…</div>;

  const rows = data.rows
    .filter((r) => (bucket ? r.bucket === bucket : true))
    .filter((r) => (hideSnoozed ? !r.snoozedUntil : true));

  // Exported from the same array the table renders, so the two cannot drift.
  const grid = [
    ['Customer', 'Bill', 'Bill date', 'Due date', 'Date agreed?', 'Days late', 'Total', 'Paid', 'Outstanding', 'Last outcome', 'Next follow-up'],
    ...rows.map((r) => [
      r.clientName, r.invoiceNo || '', r.invoiceDate || '', r.dueDate || '',
      r.dueDateSource === 'agreed' ? 'Agreed' : r.dueDateSource === 'assumed' ? 'Assumed' : 'No date',
      r.daysOverdue || 0, r.total, r.paid, r.due,
      r.followUp?.status || '', r.followUp?.nextFollowUpDate || '',
    ]),
  ];

  return (
    <div style={{ padding: 16, maxWidth: 1200, margin: '0 auto' }}>
      <div className="ui-head">
        <h1 className="crm-page-title"><Icon name="Phone" className="crm-icon-inline" /> Payment Follow-ups</h1>
        <p style={{ fontSize: 13, color: 'var(--text3)', marginTop: 0 }}>
          Oldest money first. Recording what was said keeps the next call from starting over.
        </p>
      </div>

      <KpiGrid>
        <Kpi label="Outstanding" value={inr(data.summary.totalDue)} testId="stat-total" />
        <Kpi label="Overdue" value={inr(data.summary.overdueDue)} sub={`${data.summary.overdueCount} bills`} testId="stat-overdue" color="var(--red)" />
        <Kpi label="To chase today" value={data.todayCount} testId="stat-today" />
      </KpiGrid>

      {/*
        * Said plainly rather than hidden in a tooltip: if most dates are
        * assumed, the accountant should know before they start ringing.
        */}
      {data.summary.assumedCount > 0 && (
        <div data-testid="assumed-warning" style={{ ...card, background: 'var(--amber-light)', borderColor: 'var(--border)', fontSize: 13, color: 'var(--amber)' }}>
          <strong>{data.summary.assumedCount} of {data.summary.count} bills have no agreed due date.</strong>{' '}
          For those, the due date is the bill date plus {data.settings.defaultCreditDays} days — our assumption, not something
          the customer signed up to. They are marked <em>Assumed</em> below. Setting real due dates on invoices would
          make this list exact.
        </div>
      )}

      <div style={card}>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <button className={`btn ${bucket === '' ? 'btn-primary' : ''}`} data-testid="bucket-all" onClick={() => setBucket('')}>
            All ({data.summary.count})
          </button>
          {data.buckets.map((b) => (
            <button key={b.key} className={`btn ${bucket === b.key ? 'btn-primary' : ''}`}
              data-testid={`bucket-${b.key}`} onClick={() => setBucket(b.key)}>
              {b.label} ({b.count}) · {inr(b.due)}
            </button>
          ))}
          <label style={{ fontSize: 12, marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 5 }}>
            <input type="checkbox" data-testid="hide-snoozed" checked={hideSnoozed} onChange={(e) => setHideSnoozed(e.target.checked)} />
            Hide ones set aside for later
          </label>
        </div>
      </div>

      {isManager && cfg && (
        <div style={card}>
          <strong style={{ fontSize: 14 }}>Settings</strong>
          <div className="flex" style={{ gap: 14, flexWrap: 'wrap', marginTop: 8, alignItems: 'flex-end' }}>
            <Field label="Default credit period (days)" testid="cfg-credit-days" value={cfg.defaultCreditDays}
              onSave={(v) => saveCfg({ defaultCreditDays: v })} />
            <Field label="Count as 'coming up' within (days)" testid="cfg-upcoming" value={cfg.upcomingDays}
              onSave={(v) => saveCfg({ upcomingDays: v })} />
            <Field label="Ignore amounts below (₹)" testid="cfg-min" value={cfg.minAmount}
              onSave={(v) => saveCfg({ minAmount: v })} />
            <label style={{ fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
              <input type="checkbox" data-testid="cfg-popup" checked={cfg.popupEnabled}
                onChange={(e) => saveCfg({ popupEnabled: e.target.checked })} />
              Show the popup on sign-in
            </label>
          </div>
        </div>
      )}

      <div style={card}>
        <div className="flex" style={{ justifyContent: 'space-between', alignItems: 'center', marginBottom: 8 }}>
          <strong style={{ fontSize: 14 }}>{rows.length} bills</strong>
          <ExportButtons title="Payment follow-ups" grid={grid}
            fileBase={`payment-follow-ups-${new Date().toISOString().slice(0, 10)}`} />
        </div>

        <div style={{ overflowX: 'auto' }}>
          <table className="crm-table" style={{ width: '100%', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={{ textAlign: 'left' }}>Customer</th>
                <th style={{ textAlign: 'left' }}>Bill</th>
                <th style={{ textAlign: 'left' }}>Due</th>
                <th style={{ textAlign: 'right' }}>Outstanding</th>
                <th style={{ textAlign: 'left' }}>Last outcome</th>
                <th />
              </tr>
            </thead>
            <tbody>
              {rows.length === 0 && (
                <tr><td colSpan={6} style={{ padding: 16, color: 'var(--text3)' }} data-testid="empty">Nothing to chase here.</td></tr>
              )}
              {rows.map((r) => (
                <tr key={r.invoiceId} data-testid="reminder-row">
                  <td>
                    {r.clientName}
                    {r.clientPhone && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{r.clientPhone}</div>}
                  </td>
                  <td>
                    {r.invoiceNo || '—'}
                    <div style={{ fontSize: 11, color: 'var(--text3)' }}>{r.invoiceDate}</div>
                  </td>
                  <td>
                    {r.dueDate || '—'}
                    <div style={{ fontSize: 11, color: r.dueDateSource === 'assumed' ? 'var(--amber)' : 'var(--text3)' }}>
                      {r.dueDateSource === 'assumed'
                        ? <span data-testid="assumed-tag">Assumed · {r.assumedFrom}</span>
                        : r.dueDateSource === 'agreed' ? 'Agreed' : 'No date'}
                    </div>
                  </td>
                  <td style={{ textAlign: 'right', fontWeight: 600 }}>
                    {inr(r.due)}
                    {r.daysOverdue > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--red)' }}>{r.daysOverdue} days late</div>
                    )}
                  </td>
                  <td>
                    {r.followUp ? (
                      <>
                        <div>{(STATUS.find((s) => s.key === r.followUp.status) || {}).label || r.followUp.status}</div>
                        {r.followUp.note && <div style={{ fontSize: 11, color: 'var(--text3)' }}>{r.followUp.note}</div>}
                        {r.followUp.nextFollowUpDate && (
                          <div style={{ fontSize: 11, color: 'var(--green)' }} data-testid="next-date">
                            Try again {r.followUp.nextFollowUpDate}
                          </div>
                        )}
                      </>
                    ) : <span style={{ color: 'var(--text3)' }}>Not chased yet</span>}
                  </td>
                  <td style={{ textAlign: 'right' }}>
                    <button className="btn" data-testid="message-reminder" disabled={!reminderPhone(r.clientPhone)}
                      title={reminderPhone(r.clientPhone) ? 'Review a payment reminder' : 'Add a valid customer phone number first'}
                      onClick={() => { setMessage(r); setDraft(`Hello ${r.clientName}, this is a reminder that ${inr(r.due)} remains outstanding on bill ${r.invoiceNo || r.invoiceId}. Please share your expected payment date. Thank you.`); }}>
                      Message
                    </button>
                    <button className="btn" data-testid="record-followup"
                      onClick={() => { setOpen(r); setForm({ status: 'promised', note: '', nextFollowUpDate: '' }); }}>
                      Record a call
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div style={card}>
        <strong>AI calling</strong>
        <p style={{ marginBottom: 0 }}>Not connected. A company calling provider and caller number must be configured before automatic customer calls can be enabled.</p>
      </div>
      {message && (
        <div className="modal-overlay" style={{ position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)', display: 'flex', zIndex: 60, padding: 16 }}>
          <div className="modal-card" role="dialog" aria-modal="true" aria-label="Payment reminder message" style={{ ...card, width: 'min(520px, 100%)' }}>
            <h3>Message {message.clientName}</h3>
            <p>{message.invoiceNo} · {inr(message.due)} outstanding · +{reminderPhone(message.clientPhone)}</p>
            <label htmlFor="reminder-message">Reminder message</label>
            <textarea id="reminder-message" className="input" rows={5} value={draft} onChange={e => setDraft(e.target.value)} />
            <p>You review and send this message in WhatsApp. Opening the draft does not mark it as sent. Use Auto Reminders for company reminder campaigns.</p>
            <div className="flex" style={{ gap: 8, marginTop: 12 }}>
              <button className="btn" onClick={() => setMessage(null)}>Close</button>
              {draft.trim() && <a className="btn btn-primary" href={`https://wa.me/${reminderPhone(message.clientPhone)}?text=${encodeURIComponent(draft)}`} target="_blank" rel="noopener noreferrer">Open WhatsApp draft</a>}
            </div>
          </div>
        </div>
      )}
      {open && (
        <div style={{
          position: 'fixed', inset: 0, background: 'rgba(0,0,0,.45)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', zIndex: 60, padding: 16,
        }} onClick={() => setOpen(null)}>
          <div style={{ ...card, width: 'min(460px, 100%)', marginBottom: 0 }} onClick={(e) => e.stopPropagation()}>
            <h3 style={{ marginTop: 0, fontSize: 16 }}>{open.clientName}</h3>
            <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 12 }}>
              {open.invoiceNo} · {inr(open.due)} outstanding
              {open.daysOverdue > 0 ? ` · ${open.daysOverdue} days late` : ''}
            </div>

            <label style={{ fontSize: 12, fontWeight: 600 }}>What happened?</label>
            <select className="input" data-testid="fu-status" value={form.status}
              onChange={(e) => setForm({ ...form, status: e.target.value })} style={{ width: '100%', marginBottom: 10 }}>
              {STATUS.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
            </select>

            <label style={{ fontSize: 12, fontWeight: 600 }}>Notes</label>
            <textarea className="input" data-testid="fu-note" rows={3} value={form.note}
              placeholder="What did they say?"
              onChange={(e) => setForm({ ...form, note: e.target.value })} style={{ width: '100%', marginBottom: 10 }} />

            <label style={{ fontSize: 12, fontWeight: 600 }}>Try again on</label>
            <input type="date" className="input" data-testid="fu-next" value={form.nextFollowUpDate}
              onChange={(e) => setForm({ ...form, nextFollowUpDate: e.target.value })} style={{ width: '100%' }} />
            <div style={{ fontSize: 11, color: 'var(--text3)', margin: '4px 0 14px' }}>
              Until then this drops off the daily list. The money still counts in the totals.
            </div>

            <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
              <button className="btn" onClick={() => setOpen(null)}>Cancel</button>
              <button className="btn btn-primary" data-testid="fu-save" onClick={save} disabled={busy}>
                {busy ? 'Saving…' : 'Save'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Field({ label, value, onSave, testid }) {
  const [v, setV] = useState(value);
  useEffect(() => { setV(value); }, [value]);
  return (
    <div>
      <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>{label}</label>
      <input className="input" type="number" data-testid={testid} value={v} style={{ width: 120 }}
        onChange={(e) => setV(e.target.value)}
        onBlur={() => { if (Number(v) !== Number(value)) onSave(Number(v)); }} />
    </div>
  );
}
