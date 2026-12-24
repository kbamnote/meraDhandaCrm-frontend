/**
 * RoleDashboard — the home screen at /admin. Renders a different dashboard per
 * role so staff never land on the company/admin console. Owners and admins go to
 * Analytics; managers get the business overview; functional roles get their own dashboard; everyone else
 * gets the personal "My Dashboard".
 */
import { Navigate } from 'react-router-dom';
import { useAuth } from '../context/AuthContext';
import PlatformConsolePage from './PlatformConsolePage';
import AdminDashboard from './dashboards/AdminDashboard';
import SalesDashboard from './dashboards/SalesDashboard';
import DesignerDashboard from './dashboards/DesignerDashboard';
import StaffDashboard from './dashboards/StaffDashboard';
import DepartmentDashboard from '../components/analytics/DepartmentDashboard';
import { DashHeader, QuickLinks } from '../components/common/DashboardCharts';
import { ANALYTICS_TEXT } from '../components/analytics/text';
import { useT } from '../i18n/LanguageContext';
import { analyticsDepartments, homeIsAnalytics, isSectionHidden } from '../config/access';

const BY_ROLE = {
  manager: AdminDashboard,
  sales: SalesDashboard,
  designer: DesignerDashboard,
};

// These open on their department's dashboard, the same one Analytics shows.
const HOME_DEPARTMENT = { hr: 'hr', jobsetter: 'production', floor_manager: 'production' };
const HOME_LINKS = {
  production: [['/production', 'toProduction'], ['/qc', 'toQc'], ['/dispatch', 'toDispatch'], ['/assign-prod', 'toAssign']],
  hr: [['/hr-staff', 'toStaff'], ['/hr-leaves', 'toLeaves'], ['/hr-payroll', 'toPayroll'], ['/hr-attendance', 'toAttendance']],
};

function DepartmentHome({ department, profile }) {
  const t = useT(ANALYTICS_TEXT);
  return (
    <div data-legacy-id="page-dashboard">
      <DashHeader title={t(`d_${department}`)} subtitle={profile.name} />
      <DepartmentDashboard department={department} />
      <QuickLinks links={HOME_LINKS[department].filter(([to]) => !isSectionHidden(to, profile)).map(([to, label]) => ({ to, label: t(label) }))} />
    </div>
  );
}

export default function RoleDashboard() {
  const { profile, isPlatformAdmin } = useAuth();
  if (isPlatformAdmin) return <PlatformConsolePage />; // MeraDhanda staff → cross-tenant console
  if (homeIsAnalytics(profile)) return <Navigate to="/analytics" replace />;
  const department = HOME_DEPARTMENT[profile?.role];
  if (department && analyticsDepartments(profile).includes(department)) return <DepartmentHome department={department} profile={profile} />;
  const Comp = BY_ROLE[profile?.role] || StaffDashboard; // staff/pending/unknown → personal dashboard
  return <Comp />;
}
