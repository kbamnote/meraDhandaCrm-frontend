import { useEffect, useRef, useState } from 'react';
import { hrApi } from '../../services/api';
import { showToast } from './toast';
import SalaryAdmin from './SalaryAdmin';
import StaffSalarySlipModal from './StaffSalarySlipModal';
import { PayrollSlipModal, salaryMoney } from './PayrollSlip';
import { salaryChanged, salaryPreview } from '../../utils/salaryPreview';
import './payrollWorkflow.css';

const today = () => new Date().toLocaleDateString('en-CA', { timeZone: 'Asia/Kolkata' });
const currentMonth = () => today().slice(0, 7);
const statusLabel = value => ({ draft: 'Draft', reviewed: 'Reviewed', approved: 'Approved · Locked', settling: 'Payment recovery pending', paid: 'Paid · Awaiting release', released: 'Released' }[value] || 'Preview');
const fields = [['base', 'Monthly salary'], ['calculationDays', 'Salary calculation days'], ['dailyHours', 'Daily working hours'], ['unpaidDays', 'Unpaid days (half day = 0.5)'], ['extraPaidDays', 'Extra paid days'], ['lateMinutes', 'Late minutes'], ['overtimeHours', 'Overtime hours'], ['incentive', 'Incentive'], ['otherIncome', 'Other income'], ['advanceDeduction', 'Advance recovery'], ['otherDeduction', 'Other deductions']];

/** A slip from before the salary workflow whose attendance was put right later. */
const outdated = row => !!row.persisted && row.persisted.workflowVersion !== 2 && !row.persisted.edited && !row.error && row.persisted.absent !== undefined && Number(row.persisted.absent) !== Number(row.unpaidDays);
const paysOvertime = record => !record.settingsSnapshot || (record.settingsSnapshot.components || []).some(item => item.id === 'overtime' && item.enabled && item.mode === 'hourly');

function PayrollSettings({ initial, busy, onSave, onCancel }) {
  const [draft, setDraft] = useState(initial);
  const set = (key, value) => setDraft(old => ({ ...old, [key]: value }));
  const component = (id, key, value) => setDraft(old => ({ ...old, components: old.components.map(item => item.id === id ? { ...item, [key]: value } : item) }));
  return <form className="card payroll-settings" onSubmit={e => { e.preventDefault(); onSave(draft); }}>
    <h3>Payroll settings</h3><p>The selected salary month is the month in which the cycle ends. December covers 15 November–14 December when the start day is 15.</p>
    <div className="payroll-settings-inputs">{[['cycleStartDay', 'Cycle start day', 1, 28], ['calculationDays', 'Salary calculation days', 1, 31], ['dailyHours', 'Daily working hours', 1, 24]].map(([key, label, min, max]) => <label key={key}>{label}<input className="input" type="number" required min={min} max={max} step={key === 'cycleStartDay' ? '1' : '0.5'} value={draft[key]} onChange={e => set(key, e.target.value)} /></label>)}</div>
    <label style={{ display: 'flex', alignItems: 'center', gap: 8 }}><input type="checkbox" checked={draft.deductLateMinutes} onChange={e => set('deductLateMinutes', e.target.checked)} /> Deduct late minutes after the employee’s configured late threshold</label>
    <p>Provisions are OFF by default. Enter company-approved values before enabling. Percentages use monthly salary as the basis; allowances are additional earnings. Employer provisions are shown separately and do not reduce employee net pay. These settings do not determine statutory eligibility or filing obligations.</p>
    <div className="payroll-provisions"><table className="crm-table"><thead><tr><th>Provision</th><th>Enable</th><th>Type</th><th>Calculation</th><th>Amount / Rate</th></tr></thead><tbody>{draft.components.map(item => <tr key={item.id}><td>{item.label}</td><td><input aria-label={`Enable ${item.label}`} type="checkbox" checked={item.enabled} onChange={e => component(item.id, 'enabled', e.target.checked)} /></td><td>{item.kind}</td><td><select className="input" aria-label={`${item.label} calculation`} disabled={!item.enabled} value={item.mode} onChange={e => component(item.id, 'mode', e.target.value)}><option value="fixed">Fixed ₹</option><option value="percent">% of monthly salary</option>{item.id === 'overtime' && <option value="hourly">₹ per overtime hour</option>}</select></td><td><input className="input" aria-label={`${item.label} value`} type="number" min="0" max={item.mode === 'percent' ? 100 : undefined} step="0.01" disabled={!item.enabled} required={item.enabled} value={item.value} onChange={e => component(item.id, 'value', e.target.value)} /></td></tr>)}</tbody></table></div>
    <p className="payroll-history-note">Changes apply to future drafts. Existing salary snapshots and historical slips retain their original settings.</p>
    <div className="flex gap-2"><button className="btn btn-primary" disabled={busy}>Save payroll settings</button><button type="button" className="btn btn-ghost" onClick={onCancel}>Cancel</button></div>
  </form>;
}

function SalaryActions({ record, rights, busy, onAction, onCorrect, onPreview, stale, staleWhy }) {
  const [draft, setDraft] = useState(null), [reason, setReason] = useState('');
  const changed = salaryChanged(record, draft);
  const live = changed ? salaryPreview(record, draft) : {};
  // The slip below follows what is typed. A half-typed figure leaves the last whole one showing.
  useEffect(() => { onPreview(old => (changed ? live.record || old : null)); }, [record, draft]); // eslint-disable-line react-hooks/exhaustive-deps
  const [payment, setPayment] = useState({ date: today(), mode: 'Bank Transfer', reference: '' });
  return <section className="payroll-action-panel">
    <h4>{statusLabel(record.status)}</h4>
    {stale && <p role="status">Changed since this draft was made{staleWhy ? `: ${staleWhy}` : ''}. Refresh it before review or approval. What you corrected by hand is kept.</p>}
    {!!record.daysToCome && <p>{record.daysToCome} working days of this cycle were still to come and are not counted as absent.</p>}
    {rights.canWrite && ['draft', 'reviewed'].includes(record.status) && <button className="btn btn-outline" disabled={busy || changed} onClick={() => onAction('refresh', { reason: 'Refresh attendance and advance repayments' })}>Refresh attendance and repayments</button>}
    {rights.canWrite && ['approved', 'settling'].includes(record.status) && <div><p>Reconcile changed advance repayments to return this unpaid salary to Draft for a fresh review and approval. Already recovered payments cannot be reopened here.</p><button className="btn btn-outline" disabled={busy} onClick={() => onAction('reconcile', { reason: 'Reconcile advance repayments before salary payment' })}>Reconcile advance repayments</button></div>}
    {rights.canWrite && ['draft', 'reviewed'].includes(record.status) && <div className="flex gap-2" style={{ marginBottom: 14 }}><button className="btn btn-outline" disabled={busy} onClick={() => { setDraft(Object.fromEntries(fields.map(([key]) => [key, record[key] ?? 0]))); setReason(''); }}>Edit salary</button>{record.status === 'draft' && <button className="btn btn-primary" disabled={busy || changed || stale} title={changed ? 'Save or cancel the correction first' : undefined} onClick={() => onAction('review')}>Mark reviewed</button>}</div>}
    {draft && <form className="payroll-correction" onSubmit={async e => { e.preventDefault(); if (await onCorrect({ ...draft, reason })) setDraft(null); }}><div className="payroll-correction-grid">{fields.map(([key, label]) => <label key={key}>{label}<input className="input" type="number" min={['calculationDays', 'dailyHours'].includes(key) ? 1 : 0} step="0.01" required value={draft[key]} onChange={e => setDraft(old => ({ ...old, [key]: e.target.value }))} /></label>)}</div>{Number(draft.overtimeHours) > 0 && !paysOvertime(record) && <p role="status" style={{ margin: 0 }}>Overtime pay per hour is switched off for this salary, so these hours add nothing. Use Incentive or Other income instead.</p>}{live.error && <p role="alert" style={{ margin: 0, color: 'var(--red, #b42318)' }}>{live.error}</p>}<label>Reason for correction (required)<textarea className="input" minLength={5} maxLength={500} required value={reason} onChange={e => setReason(e.target.value)} /></label><div className="flex gap-2"><button className="btn btn-primary" disabled={busy}>Save correction</button><button type="button" className="btn btn-ghost" onClick={() => setDraft(null)}>Cancel correction</button></div><p>Saving a correction returns this salary to Draft for a fresh review.</p></form>}
    {record.status === 'reviewed' && rights.canApprove && <button className="btn btn-primary" disabled={busy || changed || stale} title={changed ? 'Save or cancel the correction first' : undefined} onClick={() => onAction('approve')}>Approve and lock salary</button>}
    {['approved', 'settling'].includes(record.status) && rights.canWrite && <form className="payroll-payment" onSubmit={e => { e.preventDefault(); onAction('payment', payment); }}>{record.status === 'approved' ? <><label>Payment date<input className="input" type="date" max={today()} required value={payment.date} onChange={e => setPayment(old => ({ ...old, date: e.target.value }))} /></label><label>Payment mode<select className="input" value={payment.mode} onChange={e => setPayment(old => ({ ...old, mode: e.target.value }))}>{['Bank Transfer', 'UPI', 'Cash', 'Cheque'].map(mode => <option key={mode}>{mode}</option>)}</select></label><label>Transaction reference<input className="input" required={payment.mode !== 'Cash'} maxLength={200} value={payment.reference} onChange={e => setPayment(old => ({ ...old, reference: e.target.value }))} /></label></> : <p>Payment details are saved. Retry to finish pending advance recovery; completed recoveries will not be repeated.</p>}<button className="btn btn-primary" disabled={busy}>{record.status === 'settling' ? 'Retry payment recovery' : 'Record payment'}</button></form>}
    {record.status === 'paid' && rights.canApprove && <button className="btn btn-primary" disabled={busy} onClick={() => onAction('release')}>Release salary slip to employee</button>}
    {['approved', 'settling', 'paid', 'released'].includes(record.status) && <p className="payroll-history-note">Salary is locked. Recording payment saves the payment details and advance recovery; it does not transfer money through a bank.</p>}
    {record.status === 'released' && <p>Employee can view and download this slip in My Salary.</p>}
    {!!record.corrections?.length && <details className="payroll-history-note"><summary>Correction history ({record.corrections.length})</summary>{record.corrections.map((item, i) => <p key={i}>{item.byName || 'Payroll reviewer'} · {new Date(item.at).toLocaleString()} · {item.reason} · Previous net: {salaryMoney(item.previousNet)}</p>)}</details>}
  </section>;
}

export default function PayrollWorkspace() {
  const [month, setMonth] = useState(currentMonth), [data, setData] = useState(null), [rights, setRights] = useState({}), [settings, setSettings] = useState(null);
  const [busy, setBusy] = useState(false), [error, setError] = useState(''), [selected, setSelected] = useState(null), [typed, setTyped] = useState(null), [configure, setConfigure] = useState(false);
  const request = useRef(0);
  const load = async () => {
    const id = ++request.current;
    setError('');
    try {
      const [config, preview] = await Promise.all([hrApi.workflowSettings(), hrApi.workflowPreview(month)]);
      if (id !== request.current) return null;
      setRights(config); setSettings(config.settings); setData(preview);
      return preview;
    } catch (failure) { if (id === request.current) { setData(null); setError(failure.response?.data?.error || 'Unable to load payroll. Please retry.'); } return null; }
  };
  useEffect(() => { setData(null); setSelected(null); setConfigure(false); load(); return () => { request.current += 1; }; }, [month]); // eslint-disable-line react-hooks/exhaustive-deps
  const mutate = async work => {
    setBusy(true);
    try { const result = await work(); await load(); return result; }
    catch (failure) { showToast(failure.response?.data?.error || 'Payroll action failed', 'error'); const refreshed = await load(); if (selected) { const row = refreshed?.rows.find(item => item.userId === selected.userId); if (row?.persisted) setSelected(row.persisted); } return null; }
    finally { setBusy(false); }
  };
  const action = async (name, body = {}) => { const saved = await mutate(() => hrApi.workflowAction(selected.id || selected._id, name, { ...body, version: selected.version })); if (saved) setSelected(saved); };
  const correct = async body => { const saved = await mutate(() => hrApi.workflowCorrect(selected.id || selected._id, { ...body, version: selected.version })); if (saved) setSelected(saved); return !!saved; };
  const current = data?.rows.find(row => row.userId === selected?.userId);
  return <div className="payroll-workspace"><div className="ui-head"><h2 className="crm-page-title">Payroll & Salary Slips</h2><p>Generate drafts, verify attendance and adjustments, approve, record payment and release employee slips.</p></div>
    <div className="payroll-flow">{[['1. Automatic draft', 'Attendance, approved leave, salary and advances'], ['2. Salary review', 'HR / Accounts verifies the calculation'], ['3. Manual correction', 'Editable inputs with a mandatory reason'], ['4. Final approval', 'Authorized approver locks salary'], ['5. Record payment', 'Date, mode and transaction reference'], ['6. Slip release', 'My Salary, print and PDF download']].map(([title, detail]) => <div key={title}><b>{title}</b><span>{detail}</span></div>)}</div>
    <SalaryAdmin />
    <div className="flex gap-2" style={{ flexWrap: 'wrap', alignItems: 'end', margin: '20px 0' }}><label>Salary month (cycle end)<input className="input" type="month" value={month} onChange={e => { if (e.target.value) setMonth(e.target.value); }} disabled={busy} /></label><button className="btn btn-outline" disabled={busy} onClick={load}>Refresh</button>{rights.canWrite && <><button className="btn btn-primary" disabled={busy || !data?.rows?.length} onClick={() => mutate(async () => { const result = await hrApi.workflowGenerate(month); showToast(`${result.created} drafts created; ${result.retained} existing slips retained; ${result.skipped || 0} need input corrections`, 'success'); return result; })}>Generate salary drafts</button><button className="btn btn-outline" disabled={busy || !settings} onClick={() => setConfigure(old => !old)}>Payroll settings</button></>}</div>
    {error && <p role="alert">{error}</p>}{!data && !error && <p>Loading payroll…</p>}
    {configure && settings && <PayrollSettings initial={settings} busy={busy} onCancel={() => setConfigure(false)} onSave={async draft => { if (await mutate(() => hrApi.saveWorkflowSettings(draft))) { setConfigure(false); showToast('Payroll settings saved', 'success'); } }} />}
    {data && <><p><b>Salary period:</b> {data.period.from} → {data.period.to} · Calculation basis: {data.settings.calculationDays} days / {data.settings.dailyHours} hours per day</p><p className="payroll-history-note">Drafts remain private to payroll reviewers until released. Existing historical records are retained. Extra paid days, overtime and incentives require verification during review.</p><div className="card" style={{ padding: 0, overflowX: 'auto' }}><table className="crm-table"><thead><tr><th>Employee</th><th>Monthly salary</th><th>Unpaid days</th><th>Deductions</th><th>Net salary</th><th>Status / Action</th></tr></thead><tbody>{data.rows.map(row => { const record = row.persisted || { ...row, status: 'preview' }; return row.error && !row.persisted ? <tr key={row.userId}><td>{row.name}</td><td colSpan="5" role="alert">Cannot generate salary: {row.error}</td></tr> : <tr key={row.userId}><td><b>{record.name}</b><div>{record.designation || row.designation}</div></td><td>{salaryMoney(record.base)}</td><td>{record.unpaidDays ?? record.absent}{!!record.daysToCome && <div className="payroll-history-note">{record.daysToCome} days to come</div>}</td><td>{salaryMoney(record.totalDeductions ?? (Number(record.deduction || 0) + Number(record.advanceDeduction || 0)))}</td><td><b>{salaryMoney(record.net)}</b></td><td>{row.stale && <div role="status">{row.staleWhy || 'Attendance or repayments changed'} · refresh draft</div>}{outdated(row) && <div role="status">Attendance now says {row.unpaidDays} unpaid days · open the slip to correct it</div>}<span className="badge">{row.persisted && record.workflowVersion !== 2 ? 'Historical slip' : statusLabel(record.status)}</span> <button className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setSelected(record)}>View slip</button></td></tr>; })}{!data.rows.length && <tr><td colSpan="6">No employees found.</td></tr>}</tbody><tfoot><tr><td colSpan="4"><b>Total net salary</b></td><td><b>{salaryMoney(data.rows.reduce((sum, row) => sum + Number((row.persisted || row).net || 0), 0))}</b></td><td /></tr></tfoot></table></div></>}
    {selected && (selected.workflowVersion === 2 || selected.status === 'preview' ? <PayrollSlipModal record={selected} preview={typed} onClose={() => { setSelected(null); setTyped(null); }}>{selected.workflowVersion === 2 ? <SalaryActions key={selected.id || selected._id} record={selected} rights={rights} busy={busy} stale={current?.stale} staleWhy={current?.staleWhy} onAction={action} onCorrect={correct} onPreview={setTyped} /> : <p>Preview only. Generate salary drafts to begin review.</p>}</PayrollSlipModal> : <StaffSalarySlipModal open record={selected} period={{ month: selected.month, from: selected.from, to: selected.to }} onClose={() => setSelected(null)} canEdit={!!rights.canWrite} counted={current && outdated(current) ? current : undefined} onSaved={saved => { setSelected(saved); load(); }} />)}
  </div>;
}
