/**
 * Analytics — consolidated business dashboard (KPIs, monthly revenue trend,
 * jobs-by-stage, sales funnel) from analyticsApi.overview, with an FY/all filter.
 * Dependency-free charts (CSS/SVG bars) to keep the bundle lean.
 */
import { useEffect, useState } from 'react';
import { analyticsApi } from '../services/api';
import { useT } from '../i18n/LanguageContext';

const inr = (n) => '₹' + (Math.round((Number(n) || 0) * 100) / 100).toLocaleString('en-IN');
const RUST = '#C05621';

function currentFY() {
  const d = new Date();
  const startY = d.getMonth() >= 3 ? d.getFullYear() : d.getFullYear() - 1;
  return { from: `${startY}-04-01`, to: `${startY + 1}-03-31`, label: `FY ${String(startY).slice(-2)}-${String(startY + 1).slice(-2)}` };
}

const S = {
  title:   { en: '📊 Analytics', hi: '📊 एनालिटिक्स', hinglish: '📊 Analytics', gu: '📊 એનાલિટિક્સ', mr: '📊 अॅनालिटिक्स', mwr: '📊 एनालिटिक्स' },
  all:     { en: 'All time', hi: 'सभी समय', hinglish: 'All time', gu: 'બધો સમય', mr: 'सर्व काळ', mwr: 'सगळो टैम' },
  revenue: { en: 'Revenue', hi: 'रेवेन्यू', hinglish: 'Revenue', gu: 'આવક', mr: 'महसूल', mwr: 'रेवेन्यू' },
  collected:{ en: 'Collected', hi: 'वसूल', hinglish: 'Collected', gu: 'વસૂલ', mr: 'जमा', mwr: 'वसूल' },
  outstanding:{ en: 'Outstanding', hi: 'बकाया', hinglish: 'Outstanding', gu: 'બાકી', mr: 'थकबाकी', mwr: 'बकाया' },
  profit:  { en: 'Profit', hi: 'लाभ', hinglish: 'Profit', gu: 'નફો', mr: 'नफा', mwr: 'लाभ' },
  jobs:    { en: 'Jobs', hi: 'जॉब', hinglish: 'Jobs', gu: 'જોબ', mr: 'जॉब', mwr: 'जॉब' },
  delivered:{ en: 'Delivered', hi: 'डिलीवर', hinglish: 'Delivered', gu: 'ડિલિવર્ડ', mr: 'डिलिव्हर्ड', mwr: 'डिलीवर' },
  leads:   { en: 'Leads', hi: 'लीड्स', hinglish: 'Leads', gu: 'લીડ્સ', mr: 'लीड्स', mwr: 'लीड्स' },
  conversion:{ en: 'Conversion', hi: 'कन्वर्ज़न', hinglish: 'Conversion', gu: 'કન્વર્ઝન', mr: 'रूपांतर', mwr: 'कन्वर्ज़न' },
  monthlyRev:{ en: 'Monthly revenue (12 mo)', hi: 'मासिक रेवेन्यू (12 माह)', hinglish: 'Monthly revenue (12 mo)', gu: 'માસિક આવક (12 મહિના)', mr: 'मासिक महसूल (12 महिने)', mwr: 'मासिक रेवेन्यू (12 महीना)' },
  byStage: { en: 'Jobs by stage', hi: 'स्टेज अनुसार जॉब', hinglish: 'Jobs by stage', gu: 'સ્ટેજ પ્રમાણે જોબ', mr: 'स्टेजनुसार जॉब', mwr: 'स्टेज अनुसार जॉब' },
  funnel:  { en: 'Sales funnel', hi: 'सेल्स फनल', hinglish: 'Sales funnel', gu: 'સેલ્સ ફનલ', mr: 'सेल्स फनेल', mwr: 'सेल्स फनल' },
  won:     { en: 'Won', hi: 'जीते', hinglish: 'Won', gu: 'જીત્યા', mr: 'जिंकले', mwr: 'जीत्या' },
  lost:    { en: 'Lost', hi: 'हारे', hinglish: 'Lost', gu: 'હાર્યા', mr: 'हरले', mwr: 'हार्या' },
  pending: { en: 'Pending', hi: 'पेंडिंग', hinglish: 'Pending', gu: 'પેન્ડિંગ', mr: 'प्रलंबित', mwr: 'पेंडिंग' },
  deptTitle: { en: '🏢 Department-wise Detailed Analytics', hi: '🏢 विभाग अनुसार विस्तृत एनालिटिक्स', hinglish: '🏢 Department-wise Detailed Analytics', gu: '🏢 વિભાગ મુજબ વિગતવાર એનાલિટિક્સ', mr: '🏢 विभागनिहाय सविस्तर अॅनालिटिक्स', mwr: '🏢 विभाग अनुसार विस्तृत एनालिटिक्स' },
  allDepts: { en: 'All Departments', hi: 'सभी विभाग', hinglish: 'All Departments', gu: 'બધા વિભાગો', mr: 'सर्व विभाग', mwr: 'सगळा विभाग' },
  noData:  { en: 'No data in this period.', hi: 'इस अवधि में डेटा नहीं।', hinglish: 'Is period mein data nahi.', gu: 'આ સમયગાળામાં ડેટા નથી.', mr: 'या कालावधीत डेटा नाही.', mwr: 'इण अवधि मांय डेटा कोनी।' },
};

const STAGE_COLOR = { enquiry: '#6B7280', designer: '#8B5CF6', jobsetter: '#0EA5E9', production: '#F59E0B', qc: '#CA8A04', dispatch: '#3B82F6', delivered: '#16A34A', hold: '#9CA3AF', cancelled: '#DC2626' };

export default function AnalyticsPage() {
  const t = useT(S);
  const fy = currentFY();
  const [range, setRange] = useState('fy');
  const [data, setData] = useState(null);
  const [selectedDept, setSelectedDept] = useState('');

  useEffect(() => {
    const params = range === 'fy' ? { from: fy.from, to: fy.to } : {};
    analyticsApi.overview(params).then(setData).catch(() => setData(null));
  }, [range]); // eslint-disable-line

  const k = data?.kpis;
  const stageData = data ? Object.entries(data.jobsByStage).filter(([, v]) => v > 0) : [];
  const maxStage = Math.max(1, ...stageData.map(([, v]) => v));
  const maxRev = data ? Math.max(1, ...data.monthlyRevenue.map((m) => m.revenue)) : 1;

  return (
    <div>
      <div className="flex items-center justify-between mb-4">
        <h2 style={{ fontSize: 20, fontWeight: 600 }}>{t('title')}</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          {[['fy', fy.label], ['all', t('all')]].map(([k2, label]) => (
            <button key={k2} className="btn btn-xs" onClick={() => setRange(k2)}
              style={{ background: range === k2 ? RUST : 'var(--surface2)', color: range === k2 ? '#fff' : 'var(--text2)', border: 'none', borderRadius: 12 }}>{label}</button>
          ))}
        </div>
      </div>

      {!data ? <div className="card" style={{ textAlign: 'center', padding: 40, color: 'var(--text3)' }}>…</div> : (
        <>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(140px, 1fr))', gap: 10, marginBottom: 16 }}>
            <Kpi label={t('revenue')} value={inr(k.revenue)} color="var(--green)" />
            <Kpi label={t('collected')} value={inr(k.collected)} />
            <Kpi label={t('outstanding')} value={inr(k.outstanding)} color="var(--red)" />
            <Kpi label={t('profit')} value={inr(k.profit)} color={k.profit >= 0 ? 'var(--green)' : 'var(--red)'} />
            <Kpi label={t('jobs')} value={k.jobsTotal} />
            <Kpi label={t('delivered')} value={k.delivered} color="var(--green)" />
            <Kpi label={t('leads')} value={k.leads} />
            <Kpi label={t('conversion')} value={`${k.conversion}%`} />
          </div>

          <div className="card" style={{ marginBottom: 16 }}>
            <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 12 }}>{t('monthlyRev')}</div>
            <div style={{ display: 'flex', alignItems: 'flex-end', gap: 4, height: 160 }}>
              {data.monthlyRevenue.map((m, i) => (
                <div key={i} title={inr(m.revenue)} style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'flex-end', height: '100%' }}>
                  <div style={{ width: '72%', height: `${Math.round((m.revenue / maxRev) * 100)}%`, background: RUST, borderRadius: '3px 3px 0 0', minHeight: m.revenue > 0 ? 3 : 0 }} />
                  <div style={{ fontSize: 9, color: 'var(--text3)', marginTop: 4 }}>{m.month.slice(5)}</div>
                </div>
              ))}
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(280px, 1fr))', gap: 16 }}>
            <div className="card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{t('byStage')}</div>
              {!stageData.length && <div style={{ color: 'var(--text3)', fontSize: 13 }}>{t('noData')}</div>}
              {stageData.map(([stage, count]) => (
                <Bar key={stage} label={stage} value={count} max={maxStage} color={STAGE_COLOR[stage] || RUST} />
              ))}
            </div>
            <div className="card">
              <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{t('funnel')}</div>
              <Bar label={t('leads')} value={data.salesFunnel.total} max={data.salesFunnel.total} color="#6B7280" />
              <Bar label={t('won')} value={data.salesFunnel.won} max={data.salesFunnel.total} color="#16A34A" />
              <Bar label={t('lost')} value={data.salesFunnel.lost} max={data.salesFunnel.total} color="#DC2626" />
              <Bar label={t('pending')} value={data.salesFunnel.pending} max={data.salesFunnel.total} color="#F59E0B" />
            </div>
          </div>

          <DepartmentAnalyticsSection
            departments={data.departments || []}
            selectedDept={selectedDept}
            onSelectDept={setSelectedDept}
            title={t('deptTitle')}
            allLabel={t('allDepts')}
          />
        </>
      )}
    </div>
  );
}

function DepartmentAnalyticsSection({ departments, selectedDept, onSelectDept, title, allLabel }) {
  const activeDept = departments.find((d) => d.department === selectedDept) || null;
  const thStyle = (right = false) => ({
    padding: '8px 10px',
    fontSize: 11.5,
    fontWeight: 700,
    color: 'var(--text2)',
    background: 'var(--surface2, #f8fafc)',
    borderBottom: '1px solid var(--border)',
    borderRight: '1px solid var(--border)',
    textAlign: right ? 'right' : 'left',
  });
  const tdStyle = (right = false) => ({
    padding: '8px 10px',
    fontSize: 12.5,
    borderBottom: '1px solid var(--border)',
    borderRight: '1px solid var(--border)',
    textAlign: right ? 'right' : 'left',
    wordBreak: 'break-word',
  });

  return (
    <div style={{ marginTop: 20 }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
        <h3 style={{ fontSize: 16, fontWeight: 700, margin: 0 }}>{title} ({departments.length})</h3>
        <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="btn btn-xs"
            onClick={() => onSelectDept('')}
            style={{
              background: !selectedDept ? RUST : 'var(--surface2)',
              color: !selectedDept ? '#fff' : 'var(--text2)',
              border: 'none',
              borderRadius: 12,
            }}
          >
            {allLabel} ({departments.length})
          </button>
          {departments.map((d) => (
            <button
              key={d.department}
              type="button"
              className="btn btn-xs"
              onClick={() => onSelectDept(d.department === selectedDept ? '' : d.department)}
              style={{
                background: selectedDept === d.department ? RUST : 'var(--surface2)',
                color: selectedDept === d.department ? '#fff' : 'var(--text2)',
                border: 'none',
                borderRadius: 12,
              }}
            >
              {d.department} ({d.staffCount})
            </button>
          ))}
        </div>
      </div>

      {/* All Departments Summary Table */}
      <div className="card" style={{ padding: 0, overflow: 'hidden', marginBottom: 16 }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
          <thead>
            <tr>
              <th style={thStyle()}>Department</th>
              <th style={thStyle(true)}>Staff</th>
              <th style={thStyle()}>Attendance (P / L / HD)</th>
              <th style={thStyle()}>Daily Tasks (Done / Total)</th>
              <th style={thStyle(true)}>Task %</th>
              <th style={thStyle(true)}>Overdue</th>
              <th style={thStyle(true)}>Reports</th>
              <th style={thStyle()}>Jobs (Deliv / Total)</th>
              <th style={thStyle()}>Leads (Won / Total)</th>
              <th style={{ ...thStyle(true), borderRight: 'none' }}>Rating</th>
            </tr>
          </thead>
          <tbody>
            {!departments.length ? (
              <tr><td colSpan={10} style={{ padding: 24, textAlign: 'center', color: 'var(--text3)' }}>No departments found.</td></tr>
            ) : departments.map((d) => {
              const isSelected = selectedDept === d.department;
              return (
                <tr
                  key={d.department}
                  onClick={() => onSelectDept(isSelected ? '' : d.department)}
                  style={{ cursor: 'pointer', background: isSelected ? 'rgba(192,86,33,.06)' : undefined }}
                >
                  <td style={{ ...tdStyle(), fontWeight: 700 }}>{d.department}</td>
                  <td style={tdStyle(true)}>{d.staffCount}</td>
                  <td style={tdStyle()}>
                    <span style={{ color: 'var(--green)' }}>{d.presentDays}P</span>
                    {' / '}
                    <span style={{ color: 'var(--amber)' }}>{d.lateDays}L</span>
                    {' / '}
                    <span style={{ color: 'var(--red)' }}>{d.halfDays}HD</span>
                  </td>
                  <td style={tdStyle()}>{d.tasksCompleted} / {d.tasksTotal}</td>
                  <td style={{ ...tdStyle(true), fontWeight: 700 }}>
                    <span className={`badge ${d.taskCompletionPct >= 80 ? 'badge-green' : d.taskCompletionPct >= 40 ? 'badge-blue' : 'badge-amber'}`}>
                      {d.taskCompletionPct}%
                    </span>
                  </td>
                  <td style={{ ...tdStyle(true), color: d.tasksOverdue > 0 ? 'var(--red)' : 'inherit', fontWeight: d.tasksOverdue > 0 ? 700 : 400 }}>
                    {d.tasksOverdue}
                  </td>
                  <td style={tdStyle(true)}>{d.dailyReportsSubmitted}</td>
                  <td style={tdStyle()}>{d.jobsDelivered} / {d.jobsTotal}</td>
                  <td style={tdStyle()}>{d.leadsWon} / {d.leadsTotal}</td>
                  <td style={{ ...tdStyle(true), borderRight: 'none' }}>{d.avgQualityRating ? `⭐ ${d.avgQualityRating}` : '—'}</td>
                </tr>
              );
            })}
          </tbody>
        </table>
      </div>

      {/* Selected Department Detail + Team Breakdown */}
      {(activeDept ? [activeDept] : departments).map((d) => (
        <div key={d.department} className="card" style={{ padding: 14, marginBottom: 12 }}>
          <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
            <div style={{ fontWeight: 700, fontSize: 15 }}>🏢 {d.department} — Detailed Breakdown</div>
            <div style={{ fontSize: 12, color: 'var(--text2)', display: 'flex', gap: 12, flexWrap: 'wrap' }}>
              <span>👥 Staff: <b>{d.staffCount}</b></span>
              <span>✅ Tasks: <b>{d.tasksCompleted}/{d.tasksTotal}</b> ({d.taskCompletionPct}%)</span>
              <span>⏱ Time Spent: <b>{d.totalTaskMinutes ? `${d.totalTaskMinutes} min` : '—'}</b></span>
              <span>📝 Reports: <b>{d.dailyReportsSubmitted}</b></span>
              <span>📦 Jobs: <b>{d.jobsDelivered}/{d.jobsTotal}</b> delivered</span>
              <span>💼 Leads: <b>{d.leadsWon}/{d.leadsTotal}</b> won ({d.conversionPct}%)</span>
            </div>
          </div>
          {!d.employees || !d.employees.length ? (
            <div style={{ fontSize: 12.5, color: 'var(--text3)', padding: '6px 0' }}>No employees assigned to this department yet.</div>
          ) : (
            <div style={{ border: '1px solid var(--border)', borderRadius: 8, overflow: 'hidden' }}>
              <table style={{ width: '100%', borderCollapse: 'collapse', tableLayout: 'fixed' }}>
                <thead>
                  <tr>
                    <th style={thStyle()}>Employee</th>
                    <th style={thStyle()}>Role</th>
                    <th style={thStyle()}>Attendance (P / L / HD)</th>
                    <th style={thStyle()}>Tasks (Done / Total)</th>
                    <th style={thStyle(true)}>Completion</th>
                    <th style={thStyle(true)}>Overdue</th>
                    <th style={thStyle(true)}>Reports</th>
                    <th style={{ ...thStyle(true), borderRight: 'none' }}>Avg Rating</th>
                  </tr>
                </thead>
                <tbody>
                  {d.employees.map((e) => (
                    <tr key={e.userId}>
                      <td style={{ ...tdStyle(), fontWeight: 600 }}>{e.name}</td>
                      <td style={{ ...tdStyle(), color: 'var(--text2)' }}>{e.role}</td>
                      <td style={tdStyle()}>
                        <span style={{ color: 'var(--green)' }}>{e.presentDays}P</span>
                        {' / '}
                        <span style={{ color: 'var(--amber)' }}>{e.lateDays}L</span>
                        {' / '}
                        <span style={{ color: 'var(--red)' }}>{e.halfDays}HD</span>
                      </td>
                      <td style={tdStyle()}>{e.tasksCompleted} / {e.tasksTotal}</td>
                      <td style={tdStyle(true)}>
                        <span className={`badge ${e.taskCompletionPct >= 80 ? 'badge-green' : e.taskCompletionPct >= 40 ? 'badge-blue' : 'badge-amber'}`}>
                          {e.taskCompletionPct}%
                        </span>
                      </td>
                      <td style={{ ...tdStyle(true), color: e.tasksOverdue > 0 ? 'var(--red)' : 'inherit' }}>{e.tasksOverdue}</td>
                      <td style={tdStyle(true)}>{e.reportsSubmitted}</td>
                      <td style={{ ...tdStyle(true), borderRight: 'none' }}>{e.avgQualityRating ? `⭐ ${e.avgQualityRating}` : '—'}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ))}
    </div>
  );
}

function Kpi({ label, value, color }) {
  return (
    <div className="card" style={{ padding: 14 }}>
      <div style={{ fontSize: 20, fontWeight: 800, color: color || 'var(--text)' }}>{value}</div>
      <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 2 }}>{label}</div>
    </div>
  );
}

function Bar({ label, value, max, color }) {
  const pct = max ? Math.round((value / max) * 100) : 0;
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: 12, marginBottom: 2 }}><span style={{ textTransform: 'capitalize' }}>{label}</span><span>{value}</span></div>
      <div style={{ height: 8, background: 'var(--surface2)', borderRadius: 4, overflow: 'hidden' }}>
        <div style={{ width: `${pct}%`, height: '100%', background: color }} />
      </div>
    </div>
  );
}
