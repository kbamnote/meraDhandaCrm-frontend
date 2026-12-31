/**
 * Analytics: every department's dashboard in one place. The one on screen is
 * in the address, so it can be bookmarked and older links lead straight to it.
 */
import { lazy, Suspense } from 'react';
import { useSearchParams } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import { useT } from '../i18n/LanguageContext';
import { analyticsDepartments } from '../config/access';
import DepartmentDashboard from '../components/analytics/DepartmentDashboard';
import { Overview, Teams } from '../components/analytics/CompanyDashboards';
import PeriodFilter from '../components/analytics/PeriodFilter';
import { ANALYTICS_TEXT } from '../components/analytics/text';
import { EyeForAll, PrivateFigures } from '../components/common/PrivateFigures';

const AccountingDashboard = lazy(() => import('./accounting/AccountingDashboardPage'));
const SystemOverview = lazy(() => import('./SuperAdminPage'));
const StaffActivity = lazy(() => import('./AuditLogPage'));

export default function AnalyticsPage() {
  const t = useT(ANALYTICS_TEXT);
  const { profile, tenant } = useAuth();
  const [params, setParams] = useSearchParams();
  const departments = analyticsDepartments(profile, tenant?.settings?.modules);
  const asked = params.get('department');
  const department = departments.includes(asked) ? asked : departments[0];
  const wide = ['overview', 'teams', 'accounts'].includes(department);
  const wanted = params.get('period') || 'month';
  // Only the company-wide views can read everything there is.
  const period = wanted === 'all' && !wide ? 'month' : wanted;
  const go = (next) => setParams({ department, period, ...next }, { replace: true });

  return (
    <PrivateFigures>
    <div className="crm-stack">
      <div className="ui-head private-title">
        <div>
          <h1 className="crm-page-title">{t('title')}</h1>
          <p className="analytics-choices" style={{ color: 'var(--text2)', marginTop: 4 }}>{t('intro')}</p>
        </div>
        {/* Staff activity is a list of who did what: no figures to hide. */}
        {department && department !== 'activity' ? <EyeForAll /> : null}
      </div>
      {/* On a phone: a dropdown in place of the row of buttons. */}
      {department ? (
        <div className="analytics-pickers">
          <label>{t('pickDepartment')}
            <select className="input" value={department} onChange={(e) => go({ department: e.target.value })}>
              {departments.map((d) => <option key={d} value={d}>{t(`d_${d}`)}</option>)}
            </select>
          </label>
        </div>
      ) : null}
      <div className="flex analytics-choices" role="tablist" style={{ gap: 6, flexWrap: 'wrap' }}>
        {departments.map((d) => <button key={d} role="tab" aria-selected={d === department} data-testid={`tab-${d}`} className={`btn btn-sm ${d === department ? 'btn-primary' : 'btn-outline'}`} onClick={() => go({ department: d })}>{t(`d_${d}`)}</button>)}
      </div>
      {department && !['system', 'activity'].includes(department)
        ? <PeriodFilter period={period} withAll={wide} onChange={(next) => go({ period: next })} /> : null}
      {!department ? <div className="card">{t('nothing')}</div>
        : department === 'overview' ? <Overview period={period} />
          : department === 'teams' ? <Teams period={period} />
            : department === 'accounts' ? <AccountingDashboard period={period} />
              : department === 'system' ? <Suspense fallback={<div className="card">Loading…</div>}><SystemOverview /></Suspense>
                : department === 'activity' ? <Suspense fallback={<div className="card">Loading…</div>}><StaffActivity /></Suspense> : <DepartmentDashboard department={department} period={period} />}
    </div>
    </PrivateFigures>
  );
}
