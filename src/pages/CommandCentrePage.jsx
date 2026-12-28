import Icon from '../components/common/Icon';
import Icon3D from '../components/common/Icon3D';
/**
 * The command centre: one screen for the morning.
 *
 * Nearly every figure here existed already — but on six different pages.
 * Attendance was on the HR dashboard, today's tasks on Daily Tasks, jobs
 * on the job board, money on Analytics. A manager with six screens to
 * open opens the one they like and misses the rest.
 *
 * So the ordering of this page is deliberate: what is WRONG comes first,
 * before any grid of numbers. A dashboard that shows everything equally
 * shows nothing.
 */
import { useEffect, useState, useCallback } from 'react';
import { Link } from 'react-router-dom';
import { analyticsApi } from '../services/api';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../components/common/toast';

const money = (n) => `₹${Number(n || 0).toLocaleString('en-IN', { maximumFractionDigits: 0 })}`;

const SEVERITY = {
  high:   { bg: 'var(--red-light)',  border: 'var(--red-light)',  dot: 'var(--red)' },
  medium: { bg: 'var(--amber-light)', border: 'var(--amber-light)', dot: 'var(--amber)' },
  low:    { bg: 'var(--surface2)',      border: 'var(--border)',        dot: 'var(--text3)' },
};

function Tile({ label, value, sub, tone }) {
  return (
    <div className="card" data-testid="cc-tile" style={{ padding: '12px 14px', minWidth: 0 }}>
      <div className="crm-stat-label">{label}</div>
      <div className="crm-stat-value" style={{ color: tone || 'var(--text)' }}>{value}</div>
      {sub ? <div style={{ fontSize: 11, color: 'var(--text2)', marginTop: 2 }}>{sub}</div> : null}
    </div>
  );
}

/**
 * A section header may carry an icon. Pass a NAME for one of the rendered
 * 3D objects, or a NODE when the icon has to answer to state — the 3D set
 * is raster and cannot take a colour, so a warning that must go red stays
 * a line icon. That is the right split anyway: a warning should look
 * urgent, not charming.
 */
function Section({ title, icon, right, children }) {
  return (
    <div style={{ marginTop: 20 }}>
      <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
        <h3 style={{ margin: 0, fontSize: 14, display: 'flex', alignItems: 'center', gap: 8 }}>
          {typeof icon === 'string' ? <Icon3D name={icon} size={24} /> : icon}
          {title}
        </h3>
        {right}
      </div>
      {children}
    </div>
  );
}

export default function CommandCentrePage() {
  const { profile } = useAuth();
  // Default to today in the shop's own day, not the browser's UTC date —
  // after 5.30am IST those differ, and the page would open on yesterday.
  const istToday = new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
  const [date, setDate] = useState(istToday);
  const [data, setData] = useState(null);
  const [loading, setLoading] = useState(true);

  const load = useCallback(async (d) => {
    setLoading(true);
    try {
      setData(await analyticsApi.commandCentre({ date: d }));
    } catch (e) {
      showToast(e.response?.data?.error || 'Could not load the overview', 'error');
      setData(null);
    } finally { setLoading(false); }
  }, []);

  useEffect(() => { load(date); }, [date, load]);

  if (loading && !data) return <div className="card" style={{ margin: 16 }}>Loading…</div>;
  if (!data) {
    return (
      <div className="card" data-testid="cc-error" style={{ margin: 16 }}>
        Could not load the overview.
        <button className="btn btn-ghost btn-sm" style={{ marginLeft: 8 }} onClick={() => load(date)}>Try again</button>
      </div>
    );
  }

  const { attendance: att, tasks, jobs, money: m, reports, attention } = data;

  return (
    <div style={{ padding: 16, maxWidth: 1100 }}>
      <div className="flex items-center justify-between" style={{ gap: 12, flexWrap: 'wrap', marginBottom: 4 }}>
        <div>
          <h2 className="crm-page-title" style={{ margin: 0 }}>
           <Icon name="Compass" className="crm-icon-inline" />  {profile?.tenantName || 'Shop'} — today
          </h2>
          <div style={{ fontSize: 12, color: 'var(--text3)' }}>
            Everything that needs you, in one place
          </div>
        </div>
        <input
          type="date" className="input" data-testid="cc-date" value={date}
          max={istToday} onChange={(e) => setDate(e.target.value)} style={{ width: 160 }}
        />
      </div>

      {/* What is wrong, first. */}
      <Section
        title="Needs you"
        icon={attention.length
          ? (
            <span style={{ color: 'var(--red)', display: 'inline-flex' }}>
              <Icon name="TriangleAlert" size={20} />
            </span>
          )
          : 'done'}
      >
        {attention.length === 0 ? (
          <div className="card" data-testid="cc-all-clear" style={{ padding: 14, fontSize: 13, color: 'var(--text2)' }}>
            Nothing outstanding — everybody in, no job past its date, nothing waiting to be signed off.
          </div>
        ) : (
          <div style={{ display: 'grid', gap: 6 }}>
            {attention.map((a) => {
              const s = SEVERITY[a.severity] || SEVERITY.low;
              return (
                <Link
                  key={a.kind} to={a.link} data-testid="cc-attention"
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '10px 12px',
                    background: s.bg, border: `1px solid ${s.border}`, borderRadius: 10,
                    textDecoration: 'none', color: 'var(--text)',
                  }}
                >
                  <span style={{ width: 8, height: 8, borderRadius: '50%', background: s.dot, flexShrink: 0 }} />
                  <span style={{ flex: 1, minWidth: 0, fontSize: 13 }}>
                    {a.label}
                    {a.detail ? (
                      <span style={{ display: 'block', fontSize: 11, color: 'var(--text3)' }}>{a.detail}</span>
                    ) : null}
                  </span>
                  <span style={{ fontSize: 11, color: 'var(--text3)' }}>→</span>
                </Link>
              );
            })}
          </div>
        )}
      </Section>

      <Section title="Who is in" icon="attendance">
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
          <Tile label="Present" value={`${att.present}/${att.staff}`} sub={`${att.staff} on the rolls`} />
          <Tile label="On leave" value={att.onLeave} sub={att.onLeaveNames.map((p) => p.name).join(', ') || '—'} />
          <Tile
            label="Not in" value={att.absent}
            tone={att.absent ? 'var(--red)' : undefined}
            sub={att.absent ? 'no leave applied' : 'all accounted for'}
          />
          <Tile label="Never punched out" value={att.notPunchedOut} sub="from today" />
        </div>
      </Section>

      <Section
        title="Today's tasks"
        icon="calendar"
        right={<Link to="/daily-tasks" style={{ fontSize: 12 }}>Open daily tasks →</Link>}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
          <Tile label="Given out" value={tasks.total} sub={tasks.cancelled ? `${tasks.cancelled} called off` : null} />
          <Tile label="Done" value={tasks.completed} sub={`${tasks.completionPct}% of what counts`} />
          <Tile label="Still open" value={tasks.open} tone={tasks.open ? 'var(--amber)' : undefined} />
          <Tile label="Past deadline" value={tasks.overdue} tone={tasks.overdue ? 'var(--red)' : undefined} />
          <Tile label="To sign off" value={tasks.needsReview} sub={tasks.delegated ? `${tasks.delegated} passed down` : null} />
          <Tile label="Reports filed" value={`${reports.filed}`} sub={reports.owed ? `${reports.owed} still owed` : 'all in'} />
        </div>
      </Section>

      <Section
        title="Jobs on the floor"
        icon="production"
        right={<Link to="/job-cards" style={{ fontSize: 12 }}>Open job cards →</Link>}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(130px,1fr))', gap: 8 }}>
          <Tile label="Open" value={jobs.open} />
          <Tile label="Due today" value={jobs.dueToday} />
          <Tile label="Past the date" value={jobs.late} tone={jobs.late ? 'var(--red)' : undefined} />
          <Tile label="On hold" value={jobs.onHold} tone={jobs.onHold ? 'var(--amber)' : undefined} />
          {/* Surfaced rather than hidden: a job whose delivery date cannot
              be read is exactly the kind that slips quietly. */}
          {jobs.undated ? (
            <Tile label="No readable date" value={jobs.undated} sub="can't tell if late" tone="#d97706" />
          ) : null}
        </div>

        {jobs.list.length > 0 && (
          <div className="card" style={{ marginTop: 8, padding: 0, overflow: 'hidden' }}>
            <table className="crm-table" style={{ margin: 0, fontSize: 12 }}>
              <thead>
                <tr><th>Due</th><th>Job</th><th>Customer</th><th>Stage</th></tr>
              </thead>
              <tbody>
                {jobs.list.map((j) => (
                  <tr key={j.id} data-testid="cc-job">
                    <td style={{ whiteSpace: 'nowrap', color: j.deliveryDate < date ? 'var(--red)' : 'var(--text2)' }}>
                      {j.deliveryDate.split('-').reverse().join('/')}
                    </td>
                    <td>{j.label}{j.jobNo ? <span style={{ color: 'var(--text3)' }}> · {j.jobNo}</span> : null}</td>
                    <td>{j.clientName || '—'}</td>
                    <td><span className="badge">{j.stage}</span></td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </Section>

      <Section
        title="This month"
        icon="money"
        right={<Link to="/analytics" style={{ fontSize: 12 }}>Open analytics →</Link>}
      >
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(150px,1fr))', gap: 8 }}>
          <Tile label="Billed" value={money(m.monthRevenue)} sub={`${m.monthInvoices} bill${m.monthInvoices === 1 ? '' : 's'}`} />
          <Tile label="Received" value={money(m.monthCollected)} />
          <Tile
            label="Outstanding" value={money(m.monthOutstanding)}
            tone={m.monthOutstanding > 0 ? 'var(--amber)' : undefined}
          />
          <Tile label="Billed today" value={money(m.todayRevenue)} sub={`${m.todayInvoices} bill${m.todayInvoices === 1 ? '' : 's'}`} />
        </div>
        <div style={{ fontSize: 11, color: 'var(--text3)', marginTop: 6 }}>
          GST bills only, cancelled ones excluded.
        </div>
      </Section>
    </div>
  );
}
