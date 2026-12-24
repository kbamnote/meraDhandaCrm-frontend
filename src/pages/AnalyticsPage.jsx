/**
 * Analytics: every department's dashboard in one place. The one on screen is
 * in the address, so it can be bookmarked and older links lead straight to it.
 */
import { lazy } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import { analyticsDepartments } from '../config/access';
import DepartmentDashboard from '../components/analytics/DepartmentDashboard';
import { Overview, Teams } from '../components/analytics/CompanyDashboards';
import { ANALYTICS_TEXT } from '../components/analytics/text';

const AccountingDashboard = lazy(() => import('./accounting/AccountingDashboardPage'));

export default function AnalyticsPage() {
  const t = useT(ANALYTICS_TEXT);
  const { profile, tenant } = useAuth();
  const [params, setParams] = useSearchParams();
  const departments = analyticsDepartments(profile, tenant?.settings?.modules);
  const asked = params.get('department');
  const department = departments.includes(asked) ? asked : departments[0];
  const company = ['overview', 'teams'].includes(department);
  const periods = ['month', 'lastMonth', 'fy', ...(company ? ['all'] : [])];
  const period = periods.includes(params.get('period')) ? params.get('period') : 'month';
  const go = (next) => setParams({ department, period, ...next }, { replace: true });

  return (
    <div className="crm-stack">
      <div>
        <h1 className="crm-page-title">{t('title')}</h1>
        <p style={{ color: 'var(--text2)', marginTop: 4 }}>{t('intro')}</p>
      </div>
      <div className="flex" role="tablist" style={{ gap: 6, flexWrap: 'wrap' }}>
        {departments.map((d) => <button key={d} role="tab" aria-selected={d === department} data-testid={`tab-${d}`} className={`btn btn-sm ${d === department ? 'btn-primary' : 'btn-outline'}`} onClick={() => go({ department: d })}>{t(`d_${d}`)}</button>)}
      </div>
      {department && department !== 'accounts' ? (
        <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
          {periods.map((p) => <button key={p} aria-pressed={p === period} data-testid={`period-${p}`} className={`btn btn-xs ${p === period ? 'btn-primary' : 'btn-ghost'}`} onClick={() => go({ period: p })}>{t(p === 'month' ? 'thisMonth' : p)}</button>)}
        </div>
      ) : null}
      {!department ? <div className="card">{t('nothing')}</div>
        : department === 'overview' ? <Overview period={period} />
          : department === 'teams' ? <Teams period={period} />
            : department === 'accounts' ? <AccountingDashboard />
              : <DepartmentDashboard department={department} period={period} />}
    </div>
  );
}
