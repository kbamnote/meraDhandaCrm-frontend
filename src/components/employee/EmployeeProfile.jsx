/**
 * Everything about one employee, one section at a time. HR opens anybody's and
 * can edit; everyone opens their own from My Profile. What is missing from the
 * answer (pay, attendance, leave) this person may not see, and gets no tab.
 */
import { lazy, Suspense, useCallback, useEffect, useState } from 'react';
import { dailyTasksApi, employeesApi, sopApi, uploadApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { useLang, useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import Icon from '../common/Icon';
import { PersonPhoto } from '../common/PhotoViewer';
import { shopDate } from '../../utils/attendanceShift';
import { MonthReportButtons } from '../tasks/EmployeeMonthReport';
import { downloadSlipPdf } from '../common/StaffSalarySlipModal';
import { DATE_FIELDS, EMPLOYEE_TEXT, LONG_FIELDS, SECTION_FIELDS, clock, day, fill, money, thisMonth } from './text';
import EmployeeExtras, { EmployeePhotoInput } from './EmployeeExtras';
import EmployeePassport from './EmployeePassport';
import IdCard from './IdCard';
import FaceForPunch from './FaceForPunch';
import { mayChangeAttendance } from '../../config/access';
import InternshipJourney from './InternshipJourney';
import './employeeWorkspace.css';
const PermissionsPage = lazy(() => import('../../pages/PermissionsPage'));

const ATT_TONE = { present: 'badge-green', late: 'badge-amber', 'half-day': 'badge-amber', leave: 'badge-blue', absent: 'badge-red' };
const STATE_TONE = { approved: 'badge-green', completed: 'badge-green', closed: 'badge-gray', pending: 'badge-amber', rejected: 'badge-red', not_completed: 'badge-red', in_progress: 'badge-blue' };
const said = (s) => String(s || '—').replace(/[_-]/g, ' ');

function Panel({ title, action, children }) {
  return (
    <section className="card emp-panel">
      <div className="crm-panel-heading emp-panel-head"><h3>{title}</h3>{action}</div>
      <div className="emp-panel-body">{children}</div>
    </section>
  );
}
function Facts({ rows }) {
  return <dl className="emp-facts">{rows.map(([k, v]) => <div key={k}><dt>{k}</dt><dd>{v || '—'}</dd></div>)}</dl>;
}
function Box({ label, value, note }) {
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className="crm-stat-label">{label}</div>
      <div className="crm-stat-value" style={{ marginTop: 4 }}>{value}</div>
      {note ? <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4 }}>{note}</div> : null}
    </div>
  );
}
/** `cols`: [heading, cell(row), right-aligned] */
function Table({ cols, rows, empty }) {
  if (!rows.length) return <p style={{ color: 'var(--text2)' }}>{empty}</p>;
  return (
    <div style={{ overflowX: 'auto' }}>
      <table className="crm-table">
        <thead><tr>{cols.map(([h, , right], i) => <th key={h || i} style={right ? { textAlign: 'right' } : undefined}>{h}</th>)}</tr></thead>
        <tbody>{rows.map((r, i) => <tr key={r.id || i}>{cols.map(([h, cell, right], j) => <td key={h || j} style={right ? { textAlign: 'right' } : undefined}>{cell(r)}</td>)}</tr>)}</tbody>
      </table>
    </div>
  );
}

/** A section's details, with an Edit button for those who may. */
function Details({ data, section, title, values, extra = [], onSaved }) {
  const t = useT(EMPLOYEE_TEXT);
  const canEdit = data.can.sections.includes(section);
  const fields = SECTION_FIELDS[section].filter((k) => k !== 'officeNotes' || data.can.officeNotes);
  const [form, setForm] = useState(null);
  const [busy, setBusy] = useState(false);
  const [photoBusy, setPhotoBusy] = useState(false);
  const save = async (e) => {
    e.preventDefault();
    setBusy(true);
    try {
      const changed = Object.fromEntries(fields.filter((k) => (form[k] || '') !== (values[k] || '')).map((k) => [k, form[k]]));
      if (Object.keys(changed).length) await employeesApi.update(data.person.id, { [section]: changed, ...(data.recordVersion !== undefined ? { recordVersion: data.recordVersion } : {}) });
      showToast(t('saved'), 'success');
      setForm(null);
      await onSaved();
    } catch (x) { showToast(x.response?.data?.error || t('saveFailed'), 'error'); } finally { setBusy(false); }
  };
  const input = (k) => {
    const common = { id: `emp-${k}`, className: 'input', required: section === 'exit' && (k === 'reasonDetail' && !!form.exitReason || k === 'lastDay' && ['Resigned', 'Terminated'].includes(form.exitReason)), minLength: k === 'reasonDetail' ? 5 : undefined, maxLength: k === 'reasonDetail' ? 1000 : undefined, value: form[k] || '', onChange: (e) => setForm((f) => ({ ...f, [k]: e.target.value })) };
    if (k === 'photoUrl') return <EmployeePhotoInput label="Upload profile photo" value={form[k]} disabled={busy} onBusyChange={setPhotoBusy} onChange={value => setForm(old => ({ ...old, [k]: value }))} />;
    if (data.lists[k]) return <select {...common} onChange={e => setForm(old => ({ ...old, [k]: e.target.value, ...(k === 'exitReason' && e.target.value === 'Continue Working' ? { resignedOn: '', lastDay: '' } : {}) }))}><option value="">{t('choose')}</option>{data.lists[k].map((o) => <option key={o}>{o}</option>)}</select>;
    if (LONG_FIELDS.includes(k)) return <textarea {...common} rows={3} />;
    if (k === 'durationMonths') return <input {...common} type="number" min="1" max="36" step="1" />;
    return <input {...common} type={DATE_FIELDS.includes(k) ? 'date' : 'text'} autoComplete="off" />;
  };
  return (
    <Panel title={title} action={canEdit && !form ? <button className="btn btn-outline btn-xs" data-testid={`edit-${section}`} onClick={() => setForm({ ...values })}><Icon name="Pencil" /> {t('edit')}</button> : null}>
      {form ? (
        <form onSubmit={save} data-testid={`form-${section}`}>
          <div className="emp-form">{fields.map((k) => <div className={`form-group${LONG_FIELDS.includes(k) ? ' emp-wide' : ''}`} key={k}><label htmlFor={`emp-${k}`}>{t(k)}</label>{input(k)}</div>)}</div>
          <div className="flex" style={{ gap: 8 }}>
            <button className="btn btn-primary btn-sm" disabled={busy || photoBusy}>{t('save')}</button>
            <button type="button" className="btn btn-ghost btn-sm" disabled={busy || photoBusy} onClick={() => setForm(null)}>{t('cancel')}</button>
          </div>
        </form>
      ) : <>{section === 'personal' && (values.photoUrl || data.person.avatar) && <PersonPhoto zoom className="emp-photo" src={values.photoUrl} other={data.person.avatar} name={data.person.name} />}<Facts rows={[...extra, ...fields.filter(k => k !== 'photoUrl').map((k) => [t(k), values[k]])]} /></>}
    </Panel>
  );
}

function useMonth(id) {
  const [month, setMonth] = useState(thisMonth());
  const [state, setState] = useState({});
  useEffect(() => {
    let live = true;
    employeesApi.month(id, month).then((data) => { if (live) setState({ month, data }); }).catch(() => { if (live) setState({ month, failed: true }); });
    return () => { live = false; };
  }, [id, month]);
  return { month, setMonth, data: state.month === month ? state.data : null, failed: state.month === month && state.failed };
}
function MonthPicker({ m }) {
  const t = useT(EMPLOYEE_TEXT);
  return (
    <div className="flex items-center" style={{ gap: 10 }}>
      <label htmlFor="emp-month" style={{ fontSize: 13 }}>{t('month')}</label>
      <input id="emp-month" type="month" className="input" style={{ width: 180 }} max={thisMonth()} value={m.month} onChange={(e) => e.target.value && m.setMonth(e.target.value)} />
      {m.failed ? <span role="alert">{t('failed')}</span> : null}
    </div>
  );
}

function Attendance({ id }) {
  const t = useT(EMPLOYEE_TEXT);
  const m = useMonth(id);
  const a = m.data?.attendance;
  return (
    <>
      <MonthPicker m={m} />
      {a ? (
        <>
          <div className="crm-box-grid" style={{ '--box-min': '120px' }}>
            {['present', 'late', 'halfDay', 'leave', 'absent', 'hours'].map((k) => <Box key={k} label={t(`a_${k}`)} value={a.totals[k]} />)}
          </div>
          <Panel title={t('s_attendance')}>
            <Table empty={t('noAttendance')} rows={a.days} cols={[
              [t('date'), (r) => r.date],
              [t('status'), (r) => <span className={`badge ${ATT_TONE[r.status] || 'badge-gray'}`}>{t(`a_${r.status === 'half-day' ? 'halfDay' : r.status}`)}</span>],
              [t('in'), (r) => clock(r.checkIn)], [t('out'), (r) => clock(r.checkOut)], [t('a_hours'), (r) => r.hours || '—', true],
            ]} />
          </Panel>
        </>
      ) : m.failed ? null : <div>{t('loading')}</div>}
    </>
  );
}

function Leaves({ leaves }) {
  const t = useT(EMPLOYEE_TEXT);
  const kinds = Object.entries(leaves.balance?.types || {});
  return (
    <>
      <div className="crm-box-grid" style={{ '--box-min': '170px' }}>
        {kinds.map(([k, b]) => <Box key={k} label={b.label} value={b.entitled == null ? b.used : fill(t('remaining'), { n: b.remaining })} note={b.entitled == null ? t('used') : fill(t('of'), { used: b.used, total: b.entitled })} />)}
      </div>
      <Panel title={t('s_leaves')}>
        <Table empty={t('noLeaves')} rows={leaves.rows} cols={[
          [t('date'), (r) => { const from = r.fromDate || r.from; const to = r.toDate || r.to; return to && to !== from ? `${from} → ${to}` : from || '—'; }],
          [t('type'), (r) => said(r.type)], [t('reason'), (r) => r.reason || '—'],
          [t('status'), (r) => <span className={`badge ${STATE_TONE[r.status] || 'badge-gray'}`}>{said(r.status)}</span>],
        ]} />
      </Panel>
    </>
  );
}

function Pay({ data, onSaved }) {
  const t = useT(EMPLOYEE_TEXT);
  const { tenant } = useAuth();
  const p = data.pay;
  return (
    <>
      <div className="crm-box-grid" style={{ '--box-min': '190px' }}>
        <Box label={t('monthly')} value={p.salary ? money(p.salary) : '—'} />
        <Box label={t('owed')} value={money(p.owed)} />
      </div>
      <Details data={data} section="pay" title={t('bank')} values={p.details} onSaved={onSaved} />
      <Panel title={t('slips')}>
        <Table empty={t('noSlips')} rows={p.slips} cols={[
          [t('month'), (r) => r.month], [t('days'), (r) => (r.workflowVersion === 2 ? `${r.paidEligibleDays}/${r.calculationDays}` : r.present == null ? '—' : `${r.present}/${r.workingDays || 26}`)],
          [t('base'), (r) => money(r.workflowVersion === 2 ? r.base : r.gross || r.base), true], [t('cuts'), (r) => money(r.workflowVersion === 2 ? r.totalDeductions : Number(r.deduction || 0) + Number(r.advanceDeduction || 0)), true],
          [t('net'), (r) => <b>{money(r.net)}</b>, true],
          ['', (r) => <button className="btn btn-outline btn-xs" data-testid="slip-download" onClick={() => downloadSlipPdf({ name: data.person.name, ...r }, { month: r.month }, tenant?.name)}><Icon name="Download" /> {t('download')}</button>, true],
        ]} />
      </Panel>
      <Panel title={t('advances')}>
        <Table empty={t('noAdvances')} rows={p.advances} cols={[
          [t('date'), (r) => day(r.appliedAt)], [t('reason'), (r) => r.reason || '—'], [t('amount'), (r) => money(r.amount), true], [t('balance'), (r) => money(r.outstanding), true],
          [t('status'), (r) => <span className={`badge ${STATE_TONE[r.status] || 'badge-gray'}`}>{said(r.status)}</span>],
        ]} />
      </Panel>
      {p.revisions.length ? (
        <Panel title={t('raises')}>
          <Table rows={p.revisions} cols={[
            [t('date'), (r) => r.effectiveMonth || day(r.at)], [t('base'), (r) => `${money(r.from)} → ${money(r.to)}`],
            [t('amount'), (r) => `${money(r.hike)}${r.percent ? ` (${r.percent}%)` : ''}`, true],
          ]} />
        </Panel>
      ) : null}
    </>
  );
}

function Documents({ data, onSaved }) {
  const t = useT(EMPLOYEE_TEXT);
  const [type, setType] = useState(data.docTypes[0]);
  const [busy, setBusy] = useState(false);
  const run = async (work) => {
    setBusy(true);
    try { await work(); showToast(t('saved'), 'success'); await onSaved(); } catch (x) { showToast(x.response?.data?.error || t('saveFailed'), 'error'); } finally { setBusy(false); }
  };
  const add = (e) => {
    const file = e.target.files && e.target.files[0];
    e.target.value = '';
    if (!file) return;
    run(async () => {
      const up = await uploadApi.upload(file);
      await employeesApi.addDocument(data.person.id, { docType: type, name: file.name, url: up.url, type: file.type, size: file.size });
    });
  };
  return (
    <Panel title={t('s_documents')}>
      {data.can.edit ? (
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap', marginBottom: 14 }}>
          <select className="input" style={{ width: 200 }} aria-label={t('type')} value={type} onChange={(e) => setType(e.target.value)}>{data.docTypes.map((d) => <option key={d}>{d}</option>)}</select>
          <label className="btn btn-outline btn-sm" style={{ cursor: 'pointer' }}><Icon name="Upload" /> {t('addDoc')}
            <input type="file" hidden data-testid="doc-file" accept=".pdf,.doc,.docx,image/*" disabled={busy} onChange={add} /></label>
        </div>
      ) : null}
      <Table empty={t('noDocs')} rows={data.documents} cols={[
        [t('type'), (d) => <b>{d.docType}</b>], ['', (d) => d.name], [t('date'), (d) => day(d.uploadedAt)],
        [' ', (d) => (
          <span className="flex" style={{ gap: 6, justifyContent: 'flex-end' }}>
            <a className="btn btn-outline btn-xs" href={d.url} target="_blank" rel="noreferrer">{t('open')}</a>
            {data.can.edit ? <button className="btn btn-ghost btn-xs" disabled={busy} onClick={() => window.confirm(t('removeAsk')) && run(() => employeesApi.removeDocument(data.person.id, d.id))}>{t('remove')}</button> : null}
          </span>
        ), true],
      ]} />
    </Panel>
  );
}

function Sops({ data }) {
  const t = useT(EMPLOYEE_TEXT);
  const { lang } = useLang();
  const open = async (doc) => {
    const want = lang === 'mr' ? 'mr' : ['hi', 'hinglish', 'mwr'].includes(lang) ? 'hinglish' : 'en';
    const w = window.open('', '_blank');
    try {
      const url = URL.createObjectURL(await sopApi.pdf(doc.id, doc.languages.includes(want) ? want : doc.languages[0]));
      if (w) w.location = url;
      setTimeout(() => URL.revokeObjectURL(url), 60000);
    } catch { if (w) w.close(); showToast(t('failed'), 'error'); }
  };
  const params = data.scorecard?.parameters || [];
  return (
    <>
      <Panel title={t('sops')}>
        <Table rows={data.sops} empty="—" cols={[
          ['ID', (d) => d.id], [t('sops'), (d) => <b>{d.title}</b>],
          ['', (d) => (d.languages.length ? <button className="btn btn-outline btn-xs" onClick={() => open(d)}>{t('open')}</button> : <span style={{ color: 'var(--text3)' }}>{t('notUploaded')}</span>), true],
        ]} />
      </Panel>
      <Panel title={`${t('scorecard')}${data.person.designation ? `: ${data.person.designation}` : ''}`}>
        <Table empty={t('noScorecard')} rows={params} cols={[['KPI', (p) => p.label], [t('weight'), (p) => `${p.weight}%`, true], [t('target'), (p) => p.target ?? '—', true]]} />
      </Panel>
    </>
  );
}

/** The day's list: the same work, with the same status, as their Daily Tasks. */
function DayTasks({ id }) {
  const t = useT(EMPLOYEE_TEXT);
  const [date, setDate] = useState(shopDate());
  const [state, setState] = useState({});
  useEffect(() => {
    let live = true;
    dailyTasksApi.reportCards({ date, assignedTo: id })
      .then((data) => { if (live) setState({ date, card: data?.cards?.[0] || {} }); })
      .catch((e) => { if (live) setState({ date, failed: e.response?.data?.error || t('failed') }); });
    return () => { live = false; };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id, date]);
  const card = state.date === date ? state.card : null;
  const rows = card ? [...(card.tasks || []), ...(card.routineTasks || [])] : [];
  return (
    <Panel title={t('dayTasks')} action={<input type="date" className="input" style={{ width: 160 }} aria-label={t('date')} max={shopDate()} value={date} onChange={(e) => e.target.value && setDate(e.target.value)} />}>
      {state.date === date && state.failed ? <p role="alert">{state.failed}</p> : !card ? <p>{t('loading')}</p> : (
        <div data-testid="day-tasks">
          {card.assigned ? <p style={{ marginBottom: 10 }}><b>{card.completed}/{card.assigned}</b> {t('t_done').toLowerCase()}</p> : null}
          <Table empty={t('noDayTasks')} rows={rows} cols={[
            [t('t_all'), (r) => <><b style={{ fontWeight: 600 }}>{r.title}</b>{r.reason || r.remarks ? <div style={{ fontSize: 12, color: 'var(--text2)' }}>{r.reason || r.remarks}</div> : null}</>],
            [t('status'), (r) => <span className={`badge ${STATE_TONE[r.status] || 'badge-gray'}`}>{said(r.status)}</span>],
            [t('due'), (r) => r.deadlineDate || '—'],
            [t('t_carried'), (r) => (r.carriedDays ? r.carriedDays : '—'), true],
          ]} />
        </div>
      )}
    </Panel>
  );
}

function Tasks({ id }) {
  const t = useT(EMPLOYEE_TEXT);
  const m = useMonth(id);
  const s = m.data?.tasks;
  const pct = (n) => (n == null ? '—' : `${n}%`);
  return (
    <>
      <DayTasks id={id} />
      <div className="flex items-center" style={{ gap: 12, flexWrap: 'wrap' }}><MonthPicker m={m} /><MonthReportButtons userId={id} month={m.month} /></div>
      {s ? (
        <>
          <div className="crm-box-grid" style={{ '--box-min': '140px' }}>
            <Box label={t('t_all')} value={s.all} /><Box label={t('t_done')} value={pct(s.completionPct)} note={s.completed} />
            <Box label={t('t_onTime')} value={pct(s.onTimePct)} /><Box label={t('t_carried')} value={s.everCarried} />
            <Box label={t('t_rating')} value={s.avgRating == null ? '—' : `${s.avgRating}/5`} />
          </div>
          <Panel title={t('recent')}>
            <Table empty={t('noTasks')} rows={m.data.recentTasks} cols={[[t('date'), (r) => r.date], [t('t_all'), (r) => r.title], [t('status'), (r) => <span className={`badge ${STATE_TONE[r.status] || 'badge-gray'}`}>{said(r.status)}</span>]]} />
          </Panel>
        </>
      ) : m.failed ? null : <div>{t('loading')}</div>}
    </>
  );
}

export default function EmployeeProfile({ id }) {
  const t = useT(EMPLOYEE_TEXT);
  const { profile } = useAuth();
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState('');
  const [tab, setTab] = useState('personal');
  const load = useCallback(() => {
    setFailed('');
    return employeesApi.get(id).then(setData).catch((e) => setFailed(e.response?.data?.error || t('failed')));
    // The words change with the language; the person does not.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);
  useEffect(() => { load(); }, [load]);
  if (failed && !data) return <div className="card" role="alert"><p style={{ marginBottom: 12 }}>{failed}</p><button className="btn btn-outline btn-sm" onClick={load}>{t('retry')}</button></div>;
  if (!data) return <div>{t('loading')}</div>;

  const p = data.person;
  const tabs = ['personal', 'employment', 'internship', 'family', 'career', data.can.attendance && 'attendance', data.can.leaves && 'leaves', data.pay && 'pay', 'documents', 'sop', 'tasks', 'exit', ['owner', 'admin', 'superadmin'].includes(profile?.role) && 'permissions'].filter(Boolean);
  const time = p.workTiming ? `${p.workTiming.startTime} · ${t('a_late')} > ${p.workTiming.lateTime}` : '';
  return (
    <div className="crm-stack employee-workspace" data-testid="employee-profile">
      <div className="card emp-top">
        <PersonPhoto zoom className="emp-photo" src={data.personal?.photoUrl} other={p.avatar} name={p.name} />
        <div style={{ flex: 1, minWidth: 200 }}>
          <h1 className="crm-page-title">{p.name}</h1>
          <div style={{ color: 'var(--text2)', marginTop: 4 }}>{[p.designation || said(p.role), p.department, p.employeeId].filter(Boolean).join(' · ')}</div>
        </div>
        <div><span className={`badge ${p.staffCategory === 'terminated' ? 'badge-red' : p.staffCategory === 'resigned' ? 'badge-amber' : p.active ? 'badge-green' : 'badge-gray'}`}>{({ working: 'Continue Working', resigned: 'Resigned', terminated: 'Terminated', inactive: 'Other inactive' })[p.staffCategory] || t(p.active ? 'active' : 'left')}</span><div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 5 }}>Login {p.active ? 'enabled' : 'disabled'}</div></div>
        <EmployeePassport data={data} />
        <IdCard data={data} onSaved={load} />
        {data.internshipSummary?.isIntern && <span className="badge badge-blue">Intern</span>}
      </div>
      <div className="flex" role="tablist" style={{ gap: 6, flexWrap: 'wrap' }}>
        {tabs.map((k) => <button key={k} role="tab" aria-selected={k === tab} data-testid={`tab-${k}`} className={`btn btn-sm ${k === tab ? 'btn-primary' : 'btn-outline'}`} onClick={() => setTab(k)}>{k === 'permissions' ? 'Permissions & Access' : t(`s_${k}`)}</button>)}
      </div>
      {tab === 'personal' ? <Details data={data} section="personal" title={t('s_personal')} values={data.personal} extra={[[t('loginEmail'), p.email]]} onSaved={load} /> : null}
      {tab === 'employment' ? <Details data={data} section="employment" title={t('s_employment')} values={data.employment} onSaved={load}
        extra={[[t('employeeId'), p.employeeId], [t('department'), p.department], [t('designation'), p.designation || said(p.role)], [t('reportsTo'), p.reportsTo], [t('workTiming'), time]]} /> : null}
      {['family', 'career'].includes(tab) ? <EmployeeExtras key={tab} data={data} section={tab} onSaved={load} /> : null}
      {tab === 'internship' ? <><Details data={data} section="internship" title="Internship setup" values={data.internship || {}} onSaved={load} /><InternshipJourney data={data} onSaved={load} /></> : null}
      {tab === 'attendance' ? <>{mayChangeAttendance(profile) && <FaceForPunch id={p.id} name={p.name} active={p.active} />}<Attendance id={p.id} /></> : null}
      {tab === 'leaves' ? <Leaves leaves={data.leaves} /> : null}
      {tab === 'pay' ? <Pay data={data} onSaved={load} /> : null}
      {tab === 'documents' ? <Documents data={data} onSaved={load} /> : null}
      {tab === 'sop' ? <Sops data={data} /> : null}
      {tab === 'tasks' ? <Tasks id={p.id} /> : null}
      {tab === 'permissions' && ['owner', 'admin', 'superadmin'].includes(profile?.role) ? <Suspense fallback={<div className="card">Loading…</div>}><PermissionsPage employeeId={p.id} /></Suspense> : null}
      {tab === 'exit' ? <><p style={{ fontSize: 13 }}>Record the staff category, last working date and the reason below. Login access is managed separately in Staff Access & Setup.</p><Details data={data} section="exit" title={t('s_exit')} values={data.exit} onSaved={load}
        extra={[[t('joiningDate'), data.employment.joiningDate], ['Staff category', p.staffCategory || (p.active ? 'working' : 'inactive')]]} /><Panel title="Staff category & exit history">{!data.exitHistory?.length ? <p>No category changes recorded yet. Existing exit details are preserved above.</p> : <ol className="employee-exit-history">{[...data.exitHistory].reverse().map((event, index) => <li key={index}><b>{event.current.exitReason || 'Exit details updated'}</b><p>{event.current.reasonDetail || '—'}</p><p>Last working day: {event.current.lastDay || '—'} · {event.byName || 'HR'} · {day(event.at)}</p><details><summary>Previous details</summary><p>{event.previous.exitReason || 'No exit category'} · {event.previous.reasonDetail || 'No reason recorded'} · {event.previous.lastDay || '—'}</p></details></li>)}</ol>}</Panel></> : null}
      {data.self && !data.can.edit ? <p style={{ fontSize: 13, color: 'var(--text2)' }}>{t('askHr')}</p> : null}
    </div>
  );
}
