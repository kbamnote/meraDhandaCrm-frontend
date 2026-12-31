/**
 * One department's dashboard: how things stand now, what happened in the
 * period, and the people or jobs behind the figures. Also the home screen of
 * the people who run that department, so there is only one of each.
 */
import { useCallback, useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { analyticsApi } from '../../services/api';
import { socket } from '../../services/realtime';
import { useT } from '../../i18n/LanguageContext';
import { Bars, DataTable, Figures, Panel } from './AnalyticsParts';
import { periodDates } from './period';
import { ANALYTICS_TEXT, figure } from './text';

const LIVE = { design: ['jobs'], production: ['jobs', 'machines'], sales: ['jobs', 'leads'], hr: ['attendance', 'leaves', 'users'] };
const LIST_LINK = { lateJobs: '/job-cards', leavesPending: '/hr-leaves' };

export default function DepartmentDashboard({ department, period = 'month' }) {
  const t = useT(ANALYTICS_TEXT);
  const [state, setState] = useState({});
  const wanted = useRef('');
  const key = `${department}:${period}`;
  const load = useCallback(() => {
    wanted.current = key;
    return analyticsApi.department(department, periodDates(period))
      .then((data) => { if (wanted.current === key) setState({ key, data }); })
      // A refresh that fails leaves the last figures on screen.
      .catch((e) => { if (wanted.current === key) setState((s) => (s.key === key && s.data ? s : { key, failed: e.response?.data?.error || true })); });
  }, [department, period, key]);
  useEffect(() => {
    load();
    let timer;
    const refresh = ({ path } = {}) => {
      if (!LIVE[department].includes(String(path || '').split('/')[1])) return;
      clearTimeout(timer);
      timer = setTimeout(load, 1500);
    };
    socket.on('data:change', refresh);
    return () => { wanted.current = ''; clearTimeout(timer); socket.off('data:change', refresh); };
  }, [department, load]);

  if (state.key !== key) return <div>{t('loading')}</div>;
  if (state.failed) return <div className="card" role="alert"><p style={{ marginBottom: 12 }}>{state.failed === true ? t('failed') : state.failed}</p><button className="btn btn-outline btn-sm" onClick={load}>{t('retry')}</button></div>;
  const d = state.data;
  return (
    <div className="crm-stack" data-testid={`department-${department}`}>
      <Panel title={t('now')} flush><Figures rows={d.now} /></Panel>
      <Panel title={t('inPeriod')} action={<span style={{ fontSize: 13, color: 'var(--text2)' }}>{d.from} → {d.to}</span>} flush><Figures rows={d.period} /></Panel>
      <div className="crm-box-grid" style={{ '--box-min': '380px' }}>
        {d.bars ? <Panel title={t(d.bars.key)} figures={t(d.bars.key)}><Bars items={d.bars.items} /></Panel> : null}
        {d.list ? (
          <Panel title={t(d.list.key)} action={<Link className="btn btn-outline btn-xs" to={LIST_LINK[d.list.key]}>{t('open')}</Link>}>
            {d.list.rows.length ? (
              <ul className="plain-rows">
                {d.list.rows.map((r) => <li key={r.id}><span><b>{r.title}</b><small>{r.note ? t(r.note) : r.text}</small></span><span>{r.date}</span></li>)}
              </ul>
            ) : <p style={{ color: 'var(--text2)' }}>{t('nothing')}</p>}
          </Panel>
        ) : null}
      </div>
      {d.people ? (
        <Panel title={t('team')} figures={t('team')} flush>
          <DataTable empty={t('nobody')} rows={d.people.rows}
            cols={[[t('person'), (r) => <b>{r.name}</b>], ...d.people.columns.map((c) => [t(c.key), (r) => figure(r[c.key], c.unit), true])]} />
        </Panel>
      ) : null}
    </div>
  );
}
