/**
 * AdminDashboard — business-overview dashboard for owner/admin/superadmin/manager.
 * The live pipeline, the money, and the way into Analytics, where every
 * department's charts are.
 */
import { useEffect, useState } from 'react';
import { useNavigate } from 'react-router-dom';
import { analyticsApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';
import {
  DashHeader, Kpi, KpiGrid, QuickLinks, inr,
} from '../../components/common/DashboardCharts';
import PipelineTiles from '../../components/common/PipelineTiles';

export default function AdminDashboard() {
  const { profile } = useAuth();
  const navigate = useNavigate();
  const [data, setData] = useState(null);

  useEffect(() => {
    analyticsApi.overview().then(setData).catch(() => {});
  }, []);

  const k = data?.kpis || {};

  return (
    <div data-legacy-id="page-dashboard">
      <DashHeader
        title="Business Overview"
        subtitle={`Welcome${profile?.name ? `, ${profile.name}` : ''}`}
      />

      <PipelineTiles />

      {/* Money only — the job counts live in the pipeline strip above, so
          repeating Jobs/Delivered/Leads/Conversion here was noise. Each tile
          opens the ledger it summarises. */}
      <KpiGrid>
        <Kpi label="Revenue" value={inr(k.revenue || 0)} color="var(--blue)" icon="💰" onClick={() => navigate('/analytics?department=accounts')} />
        <Kpi label="Collected" value={inr(k.collected || 0)} color="var(--green)" onClick={() => navigate('/analytics?department=accounts')} />
        <Kpi label="Outstanding" value={inr(k.outstanding || 0)} color="var(--amber)" onClick={() => navigate('/client-ledger')} />
        <Kpi label="Sales less costs" value={inr(k.profit || 0)} color={(Number(k.profit) || 0) >= 0 ? 'var(--green)' : 'var(--red)'} onClick={() => navigate('/analytics?department=accounts')} />
      </KpiGrid>

      {/* Charts and departments live in Analytics, once. */}
      <QuickLinks
        links={[
          { to: '/analytics', label: 'Analytics' },
          { to: '/job-cards', label: 'Job Cards' },
          { to: '/analytics?department=accounts', label: 'Accounts' },
          { to: '/permissions', label: 'Team' },
        ]}
      />
    </div>
  );
}
