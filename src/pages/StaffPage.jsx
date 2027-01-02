/** The staff, one block each. Opening one shows that person's whole profile. */
import { lazy, useCallback, useEffect, useState } from 'react';
import { useSearchParams } from 'react-router-dom';
import { dailyTasksApi, employeesApi } from '../services/api';
import { useT } from '../i18n/LanguageContext';
import Icon from '../components/common/Icon';
import { PersonPhoto } from '../components/common/PhotoViewer';
import { shopDate } from '../utils/attendanceShift';
import EmployeeProfile from '../components/employee/EmployeeProfile';
import BulkIdCards from '../components/employee/BulkIdCards';
import IdCardPhotos from '../components/employee/IdCardPhotos';
import { hasIdCard } from '../components/employee/idCardArt';
import { EMPLOYEE_TEXT } from '../components/employee/text';
import { useAuth } from '../context/AuthContext';
import { ModuleTabs } from './ConsolidatedPages';
import ResourcePage from '../components/common/ResourcePage';
import { RESOURCES } from '../config/resources';
import '../components/employee/employeeWorkspace.css';
const PermissionsPage = lazy(() => import('./PermissionsPage'));

function StaffList({ onOpen }) {
  const t = useT(EMPLOYEE_TEXT);
  const { tenant } = useAuth();
  const [staff, setStaff] = useState(null);
  const [failed, setFailed] = useState('');
  const [q, setQ] = useState('');
  const [dept, setDept] = useState('');
  const [category, setCategory] = useState('working');
  const load = useCallback(() => {
    setFailed('');
    employeesApi.list().then(setStaff).catch((e) => setFailed(e.response?.data?.error || 'x'));
  }, []);
  useEffect(() => { load(); }, [load]);
  // Today's work beside each name. The list does not wait for it, and somebody
  // who may not see the company's tasks simply gets the list without it.
  const [today, setToday] = useState({});
  useEffect(() => {
    let live = true;
    dailyTasksApi.reportCards({ date: shopDate() })
      .then((data) => { if (live) setToday(Object.fromEntries((data?.cards || []).map((c) => [c.userId, c]))); })
      .catch(() => {});
    return () => { live = false; };
  }, []);
  const depts = [...new Set((staff || []).map((s) => s.department).filter(Boolean))].sort();
  const find = q.trim().toLowerCase();
  const kind = s => s.internship?.isIntern ? 'intern' : s.staffCategory || (s.active === false ? 'inactive' : 'working');
  const count = key => (staff || []).filter(s => kind(s) === key).length;
  const categories = [['working', 'Continue Working Staff'], ['intern', 'Interns'], ['resigned', 'Resigned Staff'], ['terminated', 'Terminated Staff'], ...(count('inactive') ? [['inactive', 'Other inactive / Needs classification']] : [])];
  const shown = (staff || []).filter((s) => kind(s) === category && (!dept || s.department === dept)
    && (!find || [s.name, s.email, s.phone, s.employeeId, s.department, s.customRole, s.role].some((v) => String(v || '').toLowerCase().includes(find))));
  // Cards are for people who work here now, and need a server that sends their details.
  const carded = hasIdCard(tenant?.name) ? (staff || []).filter((s) => s.idCard && ['working', 'intern'].includes(kind(s))) : [];
  return (
    <div className="crm-stack staff-workspace">
      <div className="ui-head">
        <h1 className="crm-page-title">{t('staff')}</h1>
        <p style={{ color: 'var(--text2)', marginTop: 4 }}>{t('staffIntro')}</p>
      </div>
      <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
        <input className="input" style={{ maxWidth: 340 }} type="search" placeholder={t('search')} aria-label={t('search')} value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 200 }} aria-label={t('department')} value={dept} onChange={(e) => setDept(e.target.value)}>
          <option value="">{t('allDepts')}</option>{depts.map((d) => <option key={d}>{d}</option>)}
        </select>
        {carded.length > 0 && <BulkIdCards staff={carded} />}
        {/* Everybody, so a card made before somebody left keeps its photo too. */}
        {carded.length > 0 && <IdCardPhotos staff={staff.filter((s) => s.idCard)} onSaved={load} />}
      </div>
      <div className="staff-category-grid" aria-label="Staff categories">{categories.map(([key, label]) => <button key={key} className={`staff-category ${category === key ? 'selected' : ''}`} aria-pressed={category === key} onClick={() => setCategory(key)}><span>{label}</span><strong>{count(key)}</strong></button>)}</div>
      {failed ? <div className="card" role="alert"><p style={{ marginBottom: 12 }}>{failed === 'x' ? t('failed') : failed}</p><button className="btn btn-outline btn-sm" onClick={load}>{t('retry')}</button></div>
        : !staff ? <div>{t('loading')}</div>
          : !shown.length ? <div className="card">{t('noStaff')}</div> : (
            <div className="crm-box-grid" style={{ '--box-min': '270px' }}>
              {shown.map((s) => (
                <button key={s.id} type="button" className="card machine-block" data-testid="staff-block" onClick={() => onOpen(s.id)}>
                  <span className="flex" style={{ gap: 12, alignItems: 'center' }}>
                    <PersonPhoto src={s.avatar} other={s.otherPhoto} name={s.name || s.email} />
                    <span style={{ minWidth: 0 }}>
                      <span style={{ display: 'block', fontSize: 16, fontWeight: 700 }}>{s.name || s.email}</span>
                      <span style={{ color: 'var(--text2)', fontSize: 13 }}>{s.customRole || String(s.role || '').replace(/_/g, ' ')}</span>
                    </span>
                  </span>
                  <span className="machine-facts">
                    <span><span>{t('department')}</span><b>{s.department || '—'}</b></span>
                    <span><span>{t('employeeId')}</span><b>{s.employeeId || '—'}</b></span>
                    <span><span>{t(['working', 'intern'].includes(kind(s)) ? 'joiningDate' : 'lastDay')}</span><b>{(['working', 'intern'].includes(kind(s)) ? s.internship?.startDate || s.joiningDate : s.lastDay) || '—'}</b></span>
                    {kind(s) === 'intern' && <span><span>Internship duration</span><b>{s.internship.durationMonths ? `${s.internship.durationMonths} month(s)` : 'Not configured'}</b></span>}
                    <span><span>{t('s_documents')}</span><b>{s.documents}</b></span>
                    {today[s.id] && <span data-testid="staff-today"><span>{t('todayTasks')}</span><b>{today[s.id].assigned ? `${today[s.id].completed}/${today[s.id].assigned} ${t('t_done').toLowerCase()}` : '—'}</b></span>}
                  </span>
                </button>
              ))}
            </div>
          )}
    </div>
  );
}

export default function StaffPage() {
  const t = useT(EMPLOYEE_TEXT);
  const { profile } = useAuth();
  const [params, setParams] = useSearchParams();
  const id = params.get('employee');
  const admin = ['owner', 'admin', 'superadmin'].includes(profile?.role);
  const hr = admin || (profile?.permissions?.['hr.read'] !== false && (profile?.role === 'hr' || profile?.permissions?.['hr.read'] === true));
  const options = [
    ...(hr ? [{ key: 'staff', label: 'Staff Profiles' }] : []),
    ...(['owner', 'admin', 'superadmin', 'hr', 'manager'].includes(profile?.role) ? [{ key: 'departments', label: 'Departments' }] : []),
    ...(admin ? [{ key: 'management', label: 'Staff Access & Setup' }] : []),
  ];
  if (!id && !options.length) return <div className="card">Only authorized management and HR can open staff management.</div>;
  if (!id) return <ModuleTabs options={options}>
    {tab => tab === 'departments' ? <ResourcePage config={RESOURCES['dept-mgmt']} /> : tab === 'management' ? <PermissionsPage /> : <StaffList onOpen={(employee) => setParams({ employee })} />}
  </ModuleTabs>;
  return (
    <div className="crm-stack">
      <div><button className="btn btn-ghost btn-sm" onClick={() => setParams({})}><Icon name="ArrowLeft" /> {t('back')}</button></div>
      <EmployeeProfile key={id} id={id} />
    </div>
  );
}
