import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { isSectionHidden } from '../config/access';
import { RESOURCES } from '../config/resources';
import ResourcePage from '../components/common/ResourcePage';

const Machines = lazy(() => import('./MachineHistoryPage'));
const Attendance = lazy(() => import('./HrAttendancePage'));
const Productivity = lazy(() => import('./ProductivityPage'));
const KpiScores = lazy(() => import('./KpiScoresPage'));

export function ModuleTabs({ options, children }) {
  const [params, setParams] = useSearchParams();
  const active = options.some(option => option.key === params.get('tab')) ? params.get('tab') : options[0]?.key;
  return <div className="crm-stack">
    <nav role="tablist" className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
      {options.map(option => <button key={option.key} type="button" role="tab" aria-selected={active === option.key} className={`btn btn-sm ${active === option.key ? 'btn-primary' : 'btn-outline'}`} onClick={() => { const next = new URLSearchParams(params); next.set('tab', option.key); setParams(next, { replace: true }); }}>{option.label}</button>)}
    </nav>
    <div role="tabpanel"><Suspense fallback={<div className="card">Loading…</div>}>{children(active)}</Suspense></div>
  </div>;
}

export function MachinesWorkspace() {
  return <ModuleTabs options={[{ key: 'history', label: 'Machine History & QR' }, { key: 'machines', label: 'Manage Machines' }]}>
    {tab => tab === 'machines' ? <ResourcePage config={RESOURCES.machines} /> : <Machines />}
  </ModuleTabs>;
}

export function AttendanceWorkspace() {
  const { profile } = useAuth();
  const manager = ['owner', 'admin', 'superadmin', 'hr'].includes(profile?.role);
  const options = [...(manager ? [{ key: 'team', label: 'Team Attendance' }] : []), { key: 'records', label: 'Attendance Records' }];
  return <ModuleTabs options={options}>{tab => tab === 'team' ? <Attendance /> : <ResourcePage config={RESOURCES.attendance} />}</ModuleTabs>;
}

export function PerformanceWorkspace() {
  const { profile } = useAuth();
  const options = [{ key: 'kpi', label: 'KPI Scores' }, ...(!isSectionHidden('/productivity', profile) ? [{ key: 'productivity', label: 'Productivity' }] : [])];
  return <ModuleTabs options={options}>{tab => tab === 'productivity' ? <Productivity /> : <KpiScores />}</ModuleTabs>;
}
