import { useEffect, useMemo, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { describeError, kpiApi } from '../services/api';
import { isoDay } from '../utils/jobDateFilter';
import Icon from '../components/common/Icon';
import { showToast } from '../components/common/toast';
import { socket } from '../services/realtime';

const policyRoles = ['owner', 'admin', 'superadmin', 'hr'];
const scoreFormat = new Intl.NumberFormat('en-IN', { maximumFractionDigits: 2 });
const format = (value) => value === null || value === undefined || !Number.isFinite(Number(value)) ? '—' : scoreFormat.format(Number(value));
const hasScore = (row) => typeof row.total === 'number' && Number.isFinite(row.total);
const reviewStatus = (row) => {
  if (!hasScore(row)) return row.reason ? 'Scorecard required' : 'Awaiting evidence';
  if (row.automaticSop || row.skipped?.length || row.awaitingManualRating || row.redistributed) return 'Provisional';
  return 'Calculated';
};

function monthRange() {
  const today = isoDay(new Date());
  return { from: `${today.slice(0, 7)}-01`, to: today };
}

function StatusBadge({ row }) {
  const status = reviewStatus(row);
  return <span className={`badge ${status === 'Calculated' ? 'badge-green' : 'badge-amber'}`}>{status}</span>;
}

const monthName = (month) => new Date(`${month}-15T00:00:00`).toLocaleDateString('en-IN', { month: 'long', year: 'numeric' });

/** The marks only a person can give, one set per month. */
function RatingForm({ employee, onSaved }) {
  const rows = employee.rows.filter((row) => row.source === 'manual');
  const start = () => Object.fromEntries(rows.map((row) => [row.id, row.rating ? String(row.rating.value) : '']));
  const [values, setValues] = useState(start);
  const [note, setNote] = useState(rows.find((row) => row.rating?.note)?.rating.note || '');
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState('');
  const before = start();
  const firstNote = rows.find((row) => row.rating?.note)?.rating.note || '';
  // A changed note belongs to every rating given; a changed figure to itself.
  const changed = rows.filter((row) => values[row.id] !== before[row.id] || (note.trim() !== firstNote && values[row.id] !== ''));

  async function save(event) {
    event.preventDefault();
    if (saving || !changed.length) return;
    setSaving(true);
    setError('');
    try {
      await kpiApi.rate(employee.userId, {
        month: employee.ratingMonth, note,
        ratings: Object.fromEntries(changed.map((row) => [row.id, values[row.id] === '' ? null : Number(values[row.id])])),
      });
      showToast('Ratings saved', 'success');
      onSaved();
    } catch (err) { setError(describeError(err, 'Could not save the ratings.')); setSaving(false); }
  }

  return <form className="card" style={{ marginTop: 16 }} onSubmit={save}>
    <h4 style={{ margin: 0 }}>Your ratings for {monthName(employee.ratingMonth)}</h4>
    <p style={{ color: 'var(--text2)', margin: '4px 0 12px' }}>{employee.name} can see the ratings, the note and your name. Leave a box empty if you cannot judge it.</p>
    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(180px, 1fr))', gap: 12 }}>
      {rows.map((row) => <label key={row.id}>{row.label} (0 to {format(row.ratingMax)})
        <input className="input" type="number" min="0" max={row.ratingMax} step="any" value={values[row.id]} disabled={saving}
          onChange={(event) => setValues((all) => ({ ...all, [row.id]: event.target.value }))} />
        {row.rating && <span style={{ color: 'var(--text2)', fontSize: 12 }}>Given by {row.rating.byName || 'a manager'}</span>}
      </label>)}
    </div>
    <label style={{ display: 'block', marginTop: 12 }}>Reason or note<textarea className="input" rows={2} maxLength={500} value={note} disabled={saving} onChange={(event) => setNote(event.target.value)} /></label>
    {error && <p role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
    <button type="submit" className="btn btn-primary" style={{ marginTop: 12 }} disabled={saving || !changed.length}>{saving ? 'Saving…' : 'Save ratings'}</button>
  </form>;
}

function ScoreDetails({ employee, onClose, onRated, onManage }) {
  return (
    <div role="dialog" aria-modal="true" aria-label={`KPI details for ${employee.name}`} style={overlay} onClick={(event) => { if (event.target === event.currentTarget) onClose(); }}>
      <section className="card" style={{ ...modal, maxWidth: 850 }}>
        <div className="flex items-center justify-between" style={{ gap: 12, flexWrap: 'wrap' }}>
          <div><h3 style={{ margin: 0 }}>{employee.name}</h3><div style={{ color: 'var(--text2)', marginTop: 4 }}>{[employee.designation, employee.department].filter(Boolean).join(' · ') || 'No designation'}</div></div>
          <button className="btn btn-ghost" aria-label="Close KPI details" onClick={onClose}><Icon name="X" size={20} /></button>
        </div>
        <div className="flex items-center" style={{ gap: 12, margin: '18px 0' }}>
          <strong style={{ fontSize: 30 }}>{hasScore(employee) ? `${format(employee.total)} / ${employee.outOf || 100}${employee.automaticSop ? ' estimated' : ''}` : '—'}</strong><StatusBadge row={employee} />
        </div>
        {employee.reason && <p style={{ color: 'var(--text2)' }}>{employee.reason}</p>}
        {onManage && employee.rows?.length > 0 && <div style={{ marginBottom: 12 }}>
          <button className="btn btn-outline" onClick={() => onManage()}><Icon name="Pencil" size={16} /> Edit parameters</button>
          <p style={{ fontSize: 13, color: 'var(--text2)' }}>Parameter changes apply to everyone using this designation's scorecard. You can review the draft before saving.</p>
        </div>}
        {employee.automaticSop && <div className="card" style={{ marginBottom: 12 }}>
          <b>Automatic SOP score · {employee.sopDocumentId}</b>
          <p>{employee.sopDesignation} · version {employee.sopVersion}. {employee.sopCustomized ? 'Management-customized parameter weights are used.' : "The role's original parameter weights are used automatically."}</p>
          <p>Evidence covers {format(employee.coveredWeight)} of 100 allocated marks; {format(employee.earnedMarks)} marks earned within that coverage. The score above is an estimate normalized from measured parameters. Missing evidence is pending, not a zero or a pass.</p>
          <p>Management approval, the initial 30-day baseline and verification of compound parameters are required before formal appraisal. This score does not change salary.</p>
        </div>}
        {employee.skipped?.length > 0 && <p style={{ color: 'var(--text2)', marginBottom: 12 }}>Some parameters have no verified measurement. The current score uses the measured parameters and is provisional.</p>}
        {employee.rows?.length > 0 && <div className="card" style={{ overflowX: 'auto', padding: 0 }}>
          <table className="crm-table">
            <thead><tr>{['Parameter', 'Weight', 'Target', 'Actual', 'Effective weight', 'Marks', 'Status', ...(onManage ? ['Actions'] : [])].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
            <tbody>{employee.rows.map(row => <tr key={row.id}>
              <td><b>{row.label}</b><div style={{ color: 'var(--text3)', fontSize: 12 }}>{row.source === 'manual' ? 'Manual assessment' : 'CRM measurement'}{!employee.canRate && row.rating?.byName ? ` by ${row.rating.byName}` : ''}{!employee.canRate && row.rating?.note ? <div>{row.rating.note}</div> : null}{row.evidenceRule && <div>{row.evidenceRule}</div>}</div></td>
              <td>{format(row.weight)}</td><td>{format(row.target)}</td><td>{format(row.value)}</td>
              <td>{row.applied ? format(row.effectiveWeight) : '—'}</td><td>{row.applied ? format(row.marks) : '—'}</td>
              <td><span className={`badge ${row.applied ? 'badge-green' : 'badge-amber'}`}>{row.applied ? 'Measured' : 'Pending'}</span></td>
              {onManage && <td><div className="flex gap-2">
                <button className="btn btn-ghost btn-xs" aria-label={`Edit parameter ${row.label}`} onClick={() => onManage({ focusParameterId: row.id })}><Icon name="Pencil" size={14} /> Edit</button>
                <button className="btn btn-ghost btn-xs" aria-label={`Delete parameter ${row.label}`} disabled={employee.rows.length === 1} title={employee.rows.length === 1 ? 'Keep at least one parameter' : 'Remove from a draft and review before saving'} onClick={() => onManage({ removeParameterId: row.id })}><Icon name="Trash2" size={14} /> Delete</button>
              </div></td>}
            </tr>)}</tbody>
          </table>
        </div>}
        {employee.canRate && <RatingForm key={employee.userId} employee={employee} onSaved={onRated} />}
      </section>
    </div>
  );
}

const overlay = { position: 'fixed', inset: 0, zIndex: 1000, display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 16, background: '#0008' };
const modal = { width: '100%', maxHeight: '90vh', overflowY: 'auto', padding: 20 };

const blankParameter = () => ({ id: globalThis.crypto.randomUUID(), label: '', weight: '', source: 'auto', metric: '', direction: 'higher', target: '', zeroAt: '', ratingMax: 5 });

function ScorecardEditor({ designations, initialDesignation, initialCard, focusParameterId, removeParameterId, onClose, onSaved }) {
  const [catalogue, setCatalogue] = useState(null);
  const [designation, setDesignation] = useState(initialDesignation || designations[0] || '');
  const [parameters, setParameters] = useState([]);
  const [notes, setNotes] = useState('');
  const [error, setError] = useState('');
  const [saving, setSaving] = useState(false);
  const [dirty, setDirty] = useState(false);

  useEffect(() => {
    let active = true;
    Promise.all([kpiApi.metrics(), kpiApi.scorecards()]).then(([metrics, cards]) => {
      if (active) setCatalogue({ metrics: metrics.metrics || [], cards: cards.scorecards || [] });
    }).catch(err => { if (active) setError(describeError(err, 'Could not load scorecards.')); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    if (!catalogue) return;
    const card = initialCard?.designation?.toLowerCase() === designation.toLowerCase() ? initialCard : catalogue.cards.find(item => item.designation.toLowerCase() === designation.toLowerCase());
    setParameters(card?.parameters?.filter(param => !(card === initialCard && param.id === removeParameterId))?.map(param => ({ ...param, target: param.target ?? '', zeroAt: param.zeroAt ?? '', ratingMax: param.ratingMax ?? 5 })) || [blankParameter()]);
    setNotes(card?.notes || '');
    setDirty(Boolean(removeParameterId && card === initialCard));
  }, [catalogue, designation, initialCard, removeParameterId]);

  const choices = [...new Set([...designations, ...(catalogue?.cards || []).map(card => card.designation)])].sort((a, b) => a.localeCompare(b));
  const total = parameters.reduce((sum, param) => sum + (Number(param.weight) || 0), 0);
  const weightValid = Math.abs(total - 100) < 0.01;
  const activeCard = initialCard?.designation?.toLowerCase() === designation.toLowerCase() ? initialCard : catalogue?.cards.find(item => item.designation.toLowerCase() === designation.toLowerCase());
  function update(index, fields) {
    setParameters(previous => previous.map((param, i) => i === index ? { ...param, ...fields } : param));
    setDirty(true);
  }
  const canDiscard = () => !dirty || window.confirm('Discard unsaved scorecard changes?');
  const close = () => { if (!saving && canDiscard()) onClose(); };

  async function save(event) {
    event.preventDefault();
    if (saving || !weightValid || !designation || !parameters.length) return;
    setError('');
    setSaving(true);
    try {
      await kpiApi.saveScorecard(designation, { parameters, notes, ...(activeCard?.sopDocumentId ? { sopDocumentId: activeCard.sopDocumentId } : {}) });
      onSaved();
    } catch (err) { setError(describeError(err, 'Could not save scorecard.')); }
    finally { setSaving(false); }
  }

  return <div role="dialog" aria-modal="true" aria-label="Configure KPI scorecard" style={overlay}>
    <form className="card" style={{ ...modal, maxWidth: 850 }} onSubmit={save}>
      <div className="flex items-center justify-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div><h3 style={{ margin: 0 }}>Configure designation scorecard</h3><p style={{ marginTop: 5, color: 'var(--text2)' }}>Edit or remove parameters, then save. Changes apply to all employees using this designation's scorecard. Weights must total 100.</p></div>
        <button type="button" className="btn btn-ghost" aria-label="Close scorecard editor" onClick={close} disabled={saving}><Icon name="X" size={20} /></button>
      </div>
      {error && <p role="alert" style={{ color: 'var(--red)' }}>{error}</p>}
      {!catalogue && !error && <p role="status">Loading scorecards…</p>}
      {catalogue && <>
        {removeParameterId && <p role="status">The selected parameter is removed from this draft. Adjust the remaining weights to total 100, then save to apply.</p>}
        <label className="form-group" style={{ display: 'block', margin: '14px 0' }}>Designation
          <select className="input" value={designation} disabled={saving} onChange={event => { if (canDiscard()) setDesignation(event.target.value); }} required>
            <option value="">Choose designation</option>{choices.map(name => <option key={name} value={name}>{name}</option>)}
          </select>
        </label>
        {designation && <>
          <div className="flex items-center justify-between" style={{ marginBottom: 12, gap: 8 }}><b>Performance parameters</b><span className={`badge ${weightValid ? 'badge-green' : 'badge-amber'}`}>{format(total)} / 100 marks</span></div>
          {parameters.map((param, index) => <div key={param.id} role="group" aria-label={`Parameter ${index + 1}`} style={{ border: '1px solid var(--border)', borderRadius: 10, padding: 14, marginBottom: 10, background: 'var(--surface2)' }}>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(145px, 1fr))', gap: 10, alignItems: 'end' }}>
              <label style={{ display: 'block' }}>Parameter name<input className="input" value={param.label} autoFocus={param.id === focusParameterId} onChange={event => update(index, { label: event.target.value })} required disabled={saving} /></label>
              <label style={{ display: 'block' }}>Weight<input className="input" type="number" min="0.01" max="100" step="0.01" value={param.weight} onChange={event => update(index, { weight: event.target.value })} required disabled={saving} /></label>
              <label style={{ display: 'block' }}>Source<select className="input" value={param.source} onChange={event => update(index, { source: event.target.value, evidenceRule: '' })} disabled={saving}><option value="auto">CRM measurement</option><option value="manual">Manual assessment</option></select></label>
              <button type="button" className="btn btn-ghost" aria-label={`Delete parameter ${index + 1}`} disabled={saving || parameters.length === 1} onClick={() => { setParameters(previous => previous.filter((_, i) => i !== index)); setDirty(true); }}><Icon name="Trash2" size={16} /> Delete</button>
              {param.source === 'auto' ? <>
                <label>CRM metric<select className="input" value={param.metric || ''} required disabled={saving} onChange={event => { const metric = catalogue.metrics.find(m => m.key === event.target.value); update(index, { metric: event.target.value, direction: metric?.better || 'higher', evidenceRule: '' }); }}><option value="">Choose metric</option>{catalogue.metrics.map(metric => <option key={metric.key} value={metric.key}>{metric.label}</option>)}</select></label>
                <label>Direction<select className="input" value={param.direction || 'higher'} disabled={saving} onChange={event => update(index, { direction: event.target.value })}><option value="higher">Higher is better</option><option value="lower">Lower is better</option></select></label>
                <label>Target<input className="input" type="number" min={param.direction === 'lower' ? 0 : 0.01} step="any" value={param.target} onChange={event => update(index, { target: event.target.value })} required disabled={saving} /></label>
                {param.direction === 'lower' && <label>Zero marks at<input className="input" type="number" step="any" min={Number(param.target || 0)} value={param.zeroAt} onChange={event => update(index, { zeroAt: event.target.value })} placeholder="Optional" disabled={saving} /></label>}
              </> : <label>Maximum rating<input className="input" type="number" step="any" min="0.01" value={param.ratingMax} onChange={event => update(index, { ratingMax: event.target.value })} required disabled={saving} /></label>}
            </div>
          </div>)}
          <button type="button" className="btn btn-ghost" disabled={saving} onClick={() => { setParameters(previous => [...previous, blankParameter()]); setDirty(true); }}><Icon name="Plus" size={16} /> Add parameter</button>
          <label style={{ display: 'block', marginTop: 14 }}>Approval and measurement notes<textarea className="input" value={notes} onChange={event => { setNotes(event.target.value); setDirty(true); }} rows={3} disabled={saving} placeholder="Record the approved targets and evidence rules" /></label>
        </>}
        <div className="flex gap-2" style={{ marginTop: 16 }}><button type="submit" className="btn btn-primary" disabled={saving || !designation || !weightValid || !dirty}>{saving ? 'Saving…' : 'Save scorecard'}</button><button type="button" className="btn btn-ghost" disabled={saving} onClick={close}>Cancel</button></div>
      </>}
    </form>
  </div>;
}

export default function KpiScoresPage() {
  const { profile } = useAuth();
  const [range, setRange] = useState(monthRange);
  const [scores, setScores] = useState(null);
  const [error, setError] = useState('');
  const [revision, setRevision] = useState(0);
  const [department, setDepartment] = useState('');
  const [search, setSearch] = useState('');
  const [status, setStatus] = useState('');
  const [selectedId, setSelectedId] = useState(null);
  const [editor, setEditor] = useState(null);
  const canConfigure = policyRoles.includes(profile?.role) || profile?.permissions?.['kpi.write'] === true;
  const validRange = !!range.from && !!range.to && range.from <= range.to;

  useEffect(() => {
    let timer;
    const refresh = () => { clearTimeout(timer); timer = setTimeout(() => setRevision(value => value + 1), 500); };
    const changed = event => { if (/^(dailyTasks|dailyReports|attendance|users|kpiScorecards|kpiRatings)(\/|$)/.test(String(event?.path || '').replace(/^mpw\//, ''))) refresh(); };
    socket.on('data:change', changed);
    socket.on('connect', refresh);
    return () => { clearTimeout(timer); socket.off('data:change', changed); socket.off('connect', refresh); };
  }, []);

  useEffect(() => {
    let active = true;
    setScores(null);
    setError('');
    setSelectedId(null);
    if (!validRange) return undefined;
    kpiApi.scores(range).then(result => { if (active) setScores(result.scores || []); })
      .catch(err => { if (active) setError(describeError(err, 'Could not load employee KPI scores.')); });
    return () => { active = false; };
  }, [range.from, range.to, validRange, revision, profile?.id, profile?.tenantId, profile?.role]);

  const employees = scores || [];
  const designations = [...new Set(employees.map(row => row.designation).filter(Boolean))];
  const departments = [...new Set(employees.map(row => row.department).filter(Boolean))].sort((a, b) => a.localeCompare(b));
  const filtered = useMemo(() => (scores || []).filter(row =>
    (!department || row.department === department) && (!status || reviewStatus(row) === status) &&
    [row.name, row.designation, row.department].some(value => String(value || '').toLowerCase().includes(search.trim().toLowerCase()))
  ), [scores, department, status, search]);
  const calculated = filtered.filter(row => reviewStatus(row) === 'Calculated');
  const provisional = filtered.filter(row => reviewStatus(row) === 'Provisional');
  const average = calculated.length ? calculated.reduce((sum, row) => sum + row.total, 0) / calculated.length : null;
  const selected = employees.find(row => row.userId === selectedId);

  return <div>
    <header className="flex items-center justify-between" style={{ gap: 14, flexWrap: 'wrap', marginBottom: 18 }}>
      <div><h2 className="crm-page-title"><Icon name="ChartNoAxesCombined" size={24} /> Employee KPI Scores</h2><p style={{ color: 'var(--text2)', marginTop: 5 }}>Performance for the employees you are authorized to review.</p></div>
      <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
        <button className="btn btn-ghost" disabled={!validRange || (!scores && !error)} onClick={() => setRevision(value => value + 1)}><Icon name="RefreshCw" size={16} /> Refresh</button>
        {canConfigure && <button className="btn btn-primary" disabled={!scores} onClick={() => setEditor({ designation: '' })}><Icon name="Settings" size={16} /> Configure scorecards</button>}
      </div>
    </header>
    <div className="card" style={{ display: 'flex', flexWrap: 'wrap', alignItems: 'end', gap: 12, marginBottom: 16 }}>
      <label style={{ minWidth: 140 }}>From<input aria-label="KPI start date" type="date" className="input" value={range.from} onChange={event => setRange(current => ({ ...current, from: event.target.value }))} /></label>
      <label style={{ minWidth: 140 }}>To<input aria-label="KPI end date" type="date" className="input" value={range.to} onChange={event => setRange(current => ({ ...current, to: event.target.value }))} /></label>
      <button className="btn btn-ghost" onClick={() => setRange(monthRange())}>This month</button>
      <button className="btn btn-ghost" onClick={() => { const start = new Date(); start.setDate(start.getDate() - 6); setRange({ from: isoDay(start), to: isoDay(new Date()) }); }}>Last 7 days</button>
      <label style={{ minWidth: 150 }}>Department<select aria-label="Filter by department" className="input" value={department} onChange={event => setDepartment(event.target.value)}><option value="">All departments</option>{departments.map(name => <option key={name} value={name}>{name}</option>)}</select></label>
      <label style={{ minWidth: 155 }}>Score status<select aria-label="Filter by KPI status" className="input" value={status} onChange={event => setStatus(event.target.value)}><option value="">All statuses</option>{['Calculated', 'Provisional', 'Scorecard required', 'Awaiting evidence'].map(label => <option key={label}>{label}</option>)}</select></label>
      <input className="input" aria-label="Search employees" placeholder="Search employee or designation…" value={search} onChange={event => setSearch(event.target.value)} style={{ flex: '1 1 210px', maxWidth: 320 }} />
    </div>
    {!validRange && <div className="card" role="alert">Select a valid date range.</div>}
    {error && <div className="card" role="alert" style={{ color: 'var(--red)' }}>{error} <button className="btn btn-ghost" onClick={() => setRevision(value => value + 1)}>Retry</button></div>}
    {validRange && !scores && !error && <div className="card" role="status">Loading employee KPI scores…</div>}
    {scores && <>
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(155px, 1fr))', gap: 12, marginBottom: 16 }}>
        {[['Employees', filtered.length, 'UsersRound'], ['Calculated', calculated.length, 'CircleCheck'], ['Provisional', provisional.length, 'Clock'], ['Awaiting score', filtered.length - calculated.length - provisional.length, 'FileText'], ['Average calculated score', format(average), 'ChartNoAxesCombined']].map(([label, value, icon]) => <div key={label} className="card"><div className="flex items-center" style={{ gap: 8, color: 'var(--text2)' }}><Icon name={icon} size={17} />{label}</div><strong style={{ display: 'block', fontSize: 27, marginTop: 8, fontVariantNumeric: 'tabular-nums' }}>{value}</strong></div>)}
      </div>
      <p style={{ color: 'var(--text2)', fontSize: 13, marginBottom: 14 }}>Assigned SOP scorecards are applied automatically when no matching management-configured card exists. Automatic SOP scores use recorded evidence and remain provisional; missing evidence is pending. Formal appraisal requires management review.</p>
      <div className="card" style={{ padding: 0, overflowX: 'auto' }}>
        <table className="crm-table"><thead><tr>{['Employee', 'Designation', 'Department', 'Score / 100', 'Evidence', 'Status', 'Details'].map(label => <th key={label} scope="col">{label}</th>)}</tr></thead>
          <tbody>{filtered.map(employee => <tr key={employee.userId}>
            <td><b>{employee.name}</b></td><td>{employee.designation || '—'}{employee.automaticSop && <div style={{ fontSize: 12, color: 'var(--text2)' }}>Automatic · {employee.sopDocumentId}</div>}</td><td>{employee.department || '—'}</td>
            <td style={{ minWidth: 140 }}>{hasScore(employee) ? <><b>{format(employee.total)}</b>{employee.automaticSop && <div style={{ fontSize: 12, color: 'var(--text2)' }}>Provisional estimate</div>}<progress aria-label={`Score for ${employee.name}`} value={employee.total} max={employee.outOf || 100} style={{ display: 'block', width: 100, height: 7, marginTop: 5, accentColor: reviewStatus(employee) === 'Provisional' ? 'var(--amber)' : 'var(--green)' }} /></> : '—'}</td>
            <td>{employee.rows?.length ? `${employee.rows.filter(row => row.applied).length} / ${employee.rows.length}` : '—'}{employee.automaticSop && <div style={{ fontSize: 12, color: 'var(--text2)' }}>{format(employee.coveredWeight)} / 100 marks covered</div>}</td><td><StatusBadge row={employee} /></td>
            <td><div className="flex gap-2" style={{ flexWrap: 'wrap' }}><button className="btn btn-ghost btn-sm" aria-label={`View KPI details for ${employee.name}`} onClick={() => setSelectedId(employee.userId)}>{employee.canRate && employee.awaitingManualRating ? 'Details and rating' : 'Details'}</button>{canConfigure && employee.reason && employee.designation && <button className="btn btn-ghost btn-sm" aria-label={`Configure scorecard for ${employee.designation}`} onClick={() => setEditor({ designation: employee.designation })}>Configure</button>}</div></td>
          </tr>)}</tbody>
        </table>
        {!filtered.length && <p style={{ padding: 18, color: 'var(--text2)' }}>No employees match the selected filters.</p>}
      </div>
    </>}
    {selected && !editor && <ScoreDetails employee={selected} onClose={() => setSelectedId(null)} onRated={() => setRevision(value => value + 1)} onManage={canConfigure ? (action = {}) => setEditor({ designation: selected.configuration?.designation || selected.designation, initialCard: selected.configuration, ...action }) : undefined} />}
    {editor && <ScorecardEditor designations={designations} initialDesignation={editor.designation} initialCard={editor.initialCard} focusParameterId={editor.focusParameterId} removeParameterId={editor.removeParameterId} onClose={() => setEditor(null)} onSaved={() => { setEditor(null); setRevision(value => value + 1); }} />}
  </div>;
}
