/** The company-wide views: the overview, and every team side by side. */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { analyticsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import { homeIsAnalytics } from '../../config/access';
import { useT } from '../../i18n/LanguageContext';
import { ColumnChart } from '../common/DashboardCharts';
import Icon from '../common/Icon';
import PipelineTiles from '../common/PipelineTiles';
import { Dots, Private, usePrivate } from '../common/PrivateFigures';
import { Bars, DataTable, Figures, Panel } from './AnalyticsParts';
import { periodDates } from './period';
import { ANALYTICS_TEXT } from './text';

function useOverview(period) {
  const [state, setState] = useState({});
  const [tries, setTries] = useState(0);
  useEffect(() => {
    let live = true;
    analyticsApi.overview(periodDates(period))
      .then((data) => { if (live) setState({ period, data }); })
      .catch(() => { if (live) setState({ period, failed: true }); });
    return () => { live = false; };
  }, [period, tries]);
  return { data: state.period === period ? state.data : null, failed: state.period === period && state.failed, retry: () => { setState({}); setTries((n) => n + 1); } };
}
function Waiting({ q }) {
  const t = useT(ANALYTICS_TEXT);
  return q.failed
    ? <div className="card" role="alert"><p style={{ marginBottom: 12 }}>{t('failed')}</p><button className="btn btn-outline btn-sm" onClick={q.retry}>{t('retry')}</button></div>
    : <div>{t('loading')}</div>;
}

// Those who start on Analytics get the live job counts their Dashboard had.
export function Overview({ period }) {
  const { profile } = useAuth();
  return <>{homeIsAnalytics(profile) ? <PipelineTiles /> : null}<CompanyFigures period={period} /></>;
}

function CompanyFigures({ period }) {
  const t = useT(ANALYTICS_TEXT);
  const q = useOverview(period);
  if (!q.data) return <Waiting q={q} />;
  const { kpis: k, jobsByStage, salesFunnel: f, monthlyRevenue } = q.data;
  return (
    <div className="crm-stack" data-testid="department-overview">
      <Panel title={t('d_overview')} flush>
        <Figures rows={[
          { key: 'revenue', value: k.revenue, unit: 'money' }, { key: 'collected', value: k.collected, unit: 'money' },
          { key: 'outstanding', value: k.outstanding, unit: 'money', tone: 'amber' }, { key: 'profit', value: k.profit, unit: 'money', tone: k.profit < 0 ? 'red' : null },
          { key: 'jobs', value: k.jobsTotal }, { key: 'delivered', value: k.delivered },
          { key: 'newLeads', value: k.leads }, { key: 'conversion', value: k.conversion, unit: 'pct' },
        ]} />
      </Panel>
      <Panel title={t('monthly')} figures={t('monthly')}>
        <ColumnChart money data={monthlyRevenue.map((m) => ({ label: m.month.slice(5), value: m.revenue }))} color="var(--blue)" />
      </Panel>
      <div className="crm-box-grid" style={{ '--box-min': '380px' }}>
        <Panel title={t('jobsByStage')} figures={t('jobsByStage')}><Bars items={Object.entries(jobsByStage).filter(([, n]) => n > 0).map(([s, value]) => ({ key: `stage_${s}`, value }))} /></Panel>
        <Panel title={t('funnel')} figures={t('funnel')}><Bars items={[{ key: 'newLeads', value: f.total }, { key: 'leadsWon', value: f.won }, { key: 'leadsLost', value: f.lost }, { key: 'waiting', value: f.pending }]} /></Panel>
      </div>
    </div>
  );
}

export function Teams({ period }) {
  const t = useT(ANALYTICS_TEXT);
  const navigate = useNavigate();
  const q = useOverview(period);
  const [team, setTeam] = useState('');
  if (!q.data) return <Waiting q={q} />;
  const nameOf = (d) => (d === 'Unassigned' ? t('unassigned') : d);
  const days = (r) => `${r.presentDays} / ${r.lateDays} / ${r.halfDays}`;
  const open = q.data.departments.find((d) => d.department === team);
  if (open) {
    return (
      <div className="crm-stack">
        <div><button className="btn btn-ghost btn-sm" onClick={() => setTeam('')}><Icon name="ArrowLeft" /> {t('backTeams')}</button></div>
        <Panel title={<>{nameOf(open.department)} (<Private>{open.staffCount}</Private>)</>} figures={nameOf(open.department)} flush>
          <DataTable empty={t('nobody')} rows={open.employees.map((e) => ({ ...e, id: e.userId }))} onRow={(e) => navigate(`/hr-staff?employee=${encodeURIComponent(e.id)}`)}
            cols={[
              [t('person'), (e) => <><b>{e.name}</b><div style={{ fontSize: 12, color: 'var(--text2)' }}>{String(e.role).replace(/_/g, ' ')}</div></>],
              [t('attendance'), days, true], [t('tasksDone'), (e) => `${e.tasksCompleted} / ${e.tasksTotal}`, true],
              [t('overdue'), (e) => <span style={e.tasksOverdue ? { color: 'var(--red)', fontWeight: 700 } : undefined}>{e.tasksOverdue}</span>, true],
              [t('reports'), (e) => e.reportsSubmitted, true], [t('rating'), (e) => (e.avgQualityRating ? `${e.avgQualityRating}/5` : '—'), true],
            ]} />
        </Panel>
      </div>
    );
  }
  return (
    <div className="crm-box-grid" style={{ '--box-min': '300px' }} data-testid="department-teams">
      {q.data.departments.map((d) => (
        <TeamCard key={d.department} name={nameOf(d.department)} onOpen={() => setTeam(d.department)}
          facts={[['staff', d.staffCount], ['tasksDone', `${d.tasksCompleted} / ${d.tasksTotal}`], ['overdue', d.tasksOverdue], ['reports', d.dailyReportsSubmitted],
            ['attendance', days(d)], ['rating', d.avgQualityRating ? `${d.avgQualityRating}/5` : '—']]} />
      ))}
    </div>
  );
}

function TeamCard({ name, facts, onOpen }) {
  const t = useT(ANALYTICS_TEXT);
  const { hidden, eye } = usePrivate(name);
  return (
    <div className="private-box private-box-top">
      <button type="button" className="card machine-block" data-testid="team-block" onClick={onOpen}>
        <span style={{ fontSize: 16, fontWeight: 700 }}>{name}</span>
        <span className="machine-facts">
          {facts.map(([k, v]) => (
            <span key={k}><span>{t(k)}</span><b style={k === 'overdue' && v && !hidden ? { color: 'var(--red)' } : undefined}>{hidden ? <Dots /> : v}</b></span>
          ))}
        </span>
      </button>
      {eye}
    </div>
  );
}
