import Icon from '../../components/common/Icon';
/**
 * Automatic payment reminders (#14, #15, #16).
 *
 * The page is built around one idea: you see the exact messages BEFORE
 * anything goes out. The preview is the page; sending is a button on it.
 * Nothing here sends on load, on refresh, or as a side effect of changing
 * a setting.
 */
import { useEffect, useState, useCallback } from 'react';
import { reminderCampaignApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { showToast } from '../../components/common/toast';
import ExportButtons from '../../components/common/reportExport';

const APPROVE_ROLES = ['owner', 'admin', 'superadmin', 'manager'];
const ADMIN_ROLES = ['owner', 'admin', 'superadmin'];

const inr = (n) => '₹' + Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 });
const TONE_COLOR = {
  friendly: 'var(--green)', neutral: 'var(--blue)', firm: 'var(--amber)', serious: 'var(--red)',
};

export default function ReminderCampaignPage() {
  const { profile } = useAuth();
  const mayApprove = APPROVE_ROLES.includes(profile?.role);
  const mayConfigure = ADMIN_ROLES.includes(profile?.role);

  const [state, setState] = useState('loading');
  const [plan, setPlan] = useState(null);
  const [sending, setSending] = useState(false);
  const [showSkipped, setShowSkipped] = useState(false);

  const load = useCallback(async () => {
    setState('loading');
    try {
      setPlan(await reminderCampaignApi.preview());
      setState('ready');
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not load the preview', 'error');
      setState('failed');
    }
  }, []);

  useEffect(() => { load(); }, [load]);

  const save = async (patch) => {
    try {
      await reminderCampaignApi.saveSettings(patch);
      showToast('Saved', 'success');
      await load();
    } catch (e) { showToast(e.response?.data?.error || 'Could not save', 'error'); }
  };

  const send = async () => {
    const n = plan.planned.length;
    if (!window.confirm(
      `Send ${n} reminder${n === 1 ? '' : 's'} to ${plan.totals.parties} customer${plan.totals.parties === 1 ? '' : 's'}?\n\n`
      + 'These go to real customers. Bills settled since this preview was built will be dropped automatically.',
    )) return;
    setSending(true);
    try {
      const r = await reminderCampaignApi.send({});
      if (r.ok === false) showToast(r.error || 'Nothing was sent', 'error');
      else showToast(`${r.queued} reminder${r.queued === 1 ? '' : 's'} queued`, 'success');
      await load();
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not send', 'error');
    } finally { setSending(false); }
  };

  if (state === 'loading') return <div style={{ padding: 24, color: 'var(--text3)' }}>Loading…</div>;
  if (state === 'failed') {
    return (
      <div style={{ padding: 24 }}>
        <p style={{ color: 'var(--red)' }}>Could not load the reminder preview.</p>
        <button className="btn" data-testid="retry" onClick={load}>Try again</button>
      </div>
    );
  }

  const s = plan.settings;
  const grid = {
    headers: ['Customer', 'Invoice', 'Amount', 'Due date', 'Days late', 'Stage', 'Message'],
    rows: plan.planned.map((p) => [
      p.clientName, p.invoiceNo, p.due, p.dueDate, p.daysOverdue || 0, p.stageLabel, p.body,
    ]),
  };

  return (
    <div style={{ padding: 16 }}>
      <div className="flex items-center justify-between mb-3" style={{ flexWrap: 'wrap', gap: 8 }}>
        <div>
          <h1 className="crm-page-title" style={{ margin: 0 }}><Icon name="Bell" className="crm-icon-inline" /> Automatic Payment Reminders</h1>
          <p style={{ fontSize: 13, color: 'var(--text3)', margin: '2px 0 0' }}>
            What would go out today. Nothing is sent until you press send.
          </p>
        </div>
        <ExportButtons title="Payment reminders" grid={grid} fileBase="payment-reminders" size="sm" />
      </div>

      {!s.enabled && (
        <div data-testid="off-banner" style={{
          background: 'var(--amber-light)', border: '1px solid var(--border)', borderRadius: 10,
          padding: 12, marginBottom: 12, fontSize: 13,
        }}>
          <strong>Automatic reminders are switched off.</strong> This preview shows what WOULD go out.
          {mayConfigure
            ? ' Switch them on below once the messages read the way you want.'
            : ' An owner or admin can switch them on.'}
        </div>
      )}

      {!plan.providerReady && (
        <div data-testid="provider-banner" style={{
          background: 'var(--blue-light)', border: '1px solid var(--border)', borderRadius: 10,
          padding: 12, marginBottom: 12, fontSize: 13,
        }}>
          <strong>WhatsApp is not connected yet.</strong> Messages will be queued and will go out once
          <code style={{ margin: '0 4px' }}>WHATSAPP_API_TOKEN</code> and an approved Meta template are set.
          Nothing is lost in the meantime.
        </div>
      )}

      {plan.quietNow && (
        <div data-testid="quiet-banner" style={{
          background: '#f3f4f6', border: '1px solid var(--border)', borderRadius: 10,
          padding: 12, marginBottom: 12, fontSize: 13,
        }}>
          It is quiet hours ({s.quietStart}–{s.quietEnd}). Nothing will send until {s.quietEnd}.
        </div>
      )}

      <div className="flex" style={{ gap: 10, flexWrap: 'wrap', marginBottom: 14 }}>
        {[
          ['Messages', plan.totals.messages],
          ['Customers', plan.totals.parties],
          ['Outstanding chased', inr(plan.totals.amount)],
        ].map(([k, v]) => (
          <div key={k} style={{
            background: 'var(--card)', border: '1px solid var(--border)',
            borderRadius: 10, padding: '10px 14px', minWidth: 140,
          }}>
            <div style={{ fontSize: 11, color: 'var(--text3)', textTransform: 'uppercase' }}>{k}</div>
            <div style={{ fontSize: 19, fontWeight: 700 }}>{v}</div>
          </div>
        ))}
      </div>

      {plan.planned.length === 0 ? (
        <p data-testid="nothing-today" style={{ fontSize: 14, color: 'var(--text3)' }}>
          No reminders are due to go out today.
        </p>
      ) : (
        <div style={{ background: 'var(--card)', border: '1px solid var(--border)', borderRadius: 12, overflow: 'hidden' }}>
          {plan.planned.map((p) => (
            <div key={p.invoiceId} data-testid="planned-row" style={{
              padding: '11px 14px', borderBottom: '1px solid var(--border)',
            }}>
              <div className="flex" style={{ justifyContent: 'space-between', gap: 10, flexWrap: 'wrap' }}>
                <div style={{ fontWeight: 600, fontSize: 14 }}>
                  {p.clientName}
                  <span style={{ fontWeight: 400, color: 'var(--text3)', fontSize: 12, marginLeft: 8 }}>
                    {p.invoiceNo} · {inr(p.due)} · due {p.dueDate}
                    {p.daysOverdue > 0 ? ` · ${p.daysOverdue} days late` : ''}
                  </span>
                </div>
                <span style={{
                  fontSize: 11, fontWeight: 600, padding: '2px 8px', borderRadius: 20,
                  color: '#fff', background: TONE_COLOR[p.tone] || 'var(--text3)', whiteSpace: 'nowrap',
                }}>{p.stageLabel}</span>
              </div>
              {/* The exact text. If it reads wrong here, it reads wrong to the customer. */}
              <div data-testid="message-body" style={{
                fontSize: 12.5, color: 'var(--text2)', marginTop: 6, lineHeight: 1.55,
                background: 'var(--bg)', borderRadius: 8, padding: '7px 10px',
              }}>{p.body}</div>
              <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 4 }}>to {p.to}</div>
            </div>
          ))}
        </div>
      )}

      {mayApprove && plan.planned.length > 0 && (
        <div className="flex" style={{ gap: 10, marginTop: 14, alignItems: 'center', flexWrap: 'wrap' }}>
          <button className="btn btn-primary" data-testid="send-run"
            disabled={sending || !s.enabled || plan.quietNow} onClick={send}>
            {sending ? 'Sending…' : `Send ${plan.planned.length} reminder${plan.planned.length === 1 ? '' : 's'}`}
          </button>
          <button className="btn" data-testid="refresh" onClick={load} disabled={sending}>Refresh</button>
          {!s.enabled && <span style={{ fontSize: 12, color: 'var(--text3)' }}>Switch reminders on to send.</span>}
        </div>
      )}

      {plan.skipped.length > 0 && (
        <div style={{ marginTop: 18 }}>
          <button className="btn btn-sm btn-ghost" data-testid="toggle-skipped"
            onClick={() => setShowSkipped((v) => !v)}>
            {showSkipped ? 'Hide' : 'Show'} the {plan.skipped.length} left out
          </button>
          {showSkipped && (
            <div style={{ marginTop: 8, fontSize: 12.5 }}>
              {/* Why a bill was NOT chased is as much a part of the answer as
                  why one was — it is how somebody notices 67 bills have no
                  agreed due date. */}
              {Object.entries(plan.skipped.reduce((a, x) => {
                a[x.why] = (a[x.why] || 0) + 1; return a;
              }, {})).sort((a, b) => b[1] - a[1]).map(([why, n]) => (
                <div key={why} data-testid="skip-reason" style={{
                  display: 'flex', gap: 10, padding: '5px 0', borderBottom: '1px solid var(--border)',
                }}>
                  <strong style={{ minWidth: 40, textAlign: 'right' }}>{n}</strong>
                  <span style={{ color: 'var(--text3)' }}>{why}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      )}

      {mayConfigure && (
        <div style={{
          background: 'var(--card)', border: '1px solid var(--border)',
          borderRadius: 12, padding: 16, marginTop: 20,
        }}>
          <h3 style={{ fontSize: 15, marginTop: 0 }}>Settings</h3>
          <label style={{ fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, marginBottom: 10 }}>
            <input type="checkbox" data-testid="enabled" checked={s.enabled}
              onChange={(e) => save({ enabled: e.target.checked })} />
            <span><strong>Automatic reminders are on</strong> — a run can be sent from this page</span>
          </label>

          <div className="flex" style={{ gap: 14, flexWrap: 'wrap', alignItems: 'flex-end' }}>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>Do not chase below</label>
              <input className="input" type="number" data-testid="min-outstanding" style={{ width: 120 }}
                defaultValue={s.minOutstanding} onBlur={(e) => save({ minOutstanding: Number(e.target.value) })} />
            </div>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>Max messages per customer per week</label>
              <input className="input" type="number" data-testid="max-per-week" style={{ width: 90 }}
                defaultValue={s.maxPerPartyPerWeek} onBlur={(e) => save({ maxPerPartyPerWeek: Number(e.target.value) })} />
            </div>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>Quiet from</label>
              <input className="input" type="time" data-testid="quiet-start" style={{ width: 120 }}
                defaultValue={s.quietStart} onBlur={(e) => save({ quietStart: e.target.value })} />
            </div>
            <div>
              <label style={{ fontSize: 11, color: 'var(--text3)', display: 'block' }}>until</label>
              <input className="input" type="time" data-testid="quiet-end" style={{ width: 120 }}
                defaultValue={s.quietEnd} onBlur={(e) => save({ quietEnd: e.target.value })} />
            </div>
          </div>

          <div style={{ marginTop: 14 }}>
            <strong style={{ fontSize: 12, color: 'var(--text3)' }}>WHICH STAGES RUN</strong>
            {plan.stages.map((st) => (
              <label key={st.key} data-testid="stage-toggle" style={{
                fontSize: 13, display: 'flex', alignItems: 'center', gap: 8, marginTop: 7,
              }}>
                <input type="checkbox" checked={s.stages.includes(st.key)}
                  onChange={(e) => save({
                    stages: e.target.checked
                      ? [...s.stages, st.key]
                      : s.stages.filter((k) => k !== st.key),
                  })} />
                <span style={{
                  fontSize: 10, fontWeight: 700, padding: '1px 7px', borderRadius: 20,
                  color: '#fff', background: TONE_COLOR[st.tone] || 'var(--text3)',
                }}>{st.tone}</span>
                {st.label}
              </label>
            ))}
          </div>
        </div>
      )}
    </div>
  );
}
