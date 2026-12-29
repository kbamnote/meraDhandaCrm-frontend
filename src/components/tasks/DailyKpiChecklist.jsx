import { useCallback, useEffect, useState } from 'react';
import { describeError, kpiApi } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const percent = (done, total) => Math.round((done / total) * 100);
const figure = (value) => new Intl.NumberFormat('en-IN', { maximumFractionDigits: 1 }).format(value);

/** What the CRM measured so far in that month, or that there is nothing to measure yet. */
function Measured({ row, loading }) {
  if (loading) return 'Loading…';
  if (!row || row.value === null || row.value === undefined) return 'Filled by the system · no figure yet this month';
  return `Filled by the system · ${figure(row.value)} this month (target ${figure(row.target)})`;
}

/**
 * A person's KPI points, ticked once a day. The ticks are a reminder their
 * manager can look at; the KPI score never uses them.
 */
export default function DailyKpiChecklist() {
  const { user, profile } = useAuth();
  const [date, setDate] = useState(today);
  const [who, setWho] = useState('');
  const [data, setData] = useState(null);
  const [figures, setFigures] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [open, setOpen] = useState(false);

  const fetchList = useCallback(async () => {
    const result = await kpiApi.checklist({ date, ...(who ? { userId: who } : {}) });
    // This box sits on the Daily Tasks page, and must never take the tasks down with it.
    if (!Array.isArray(result?.points)) throw new Error('Could not load the KPI checklist');
    return result;
  }, [date, who]);
  useEffect(() => {
    let live = true;
    setData(null); setError('');
    fetchList().then((result) => { if (live) setData(result); })
      .catch((e) => { if (live) setError(describeError(e, 'Could not load the KPI checklist')); });
    return () => { live = false; };
  }, [fetchList]);

  // The figures take the server longer to work out, so only once somebody looks.
  const person = who || user?.uid;
  const measured = !!data?.points.some((p) => p.source === 'auto');
  useEffect(() => {
    if (!open || !measured || !person) return undefined;
    let live = true;
    setFigures(null);
    kpiApi.scores({ from: `${date.slice(0, 7)}-01`, to: date, userId: person })
      .then((result) => { if (live) setFigures(result.scores?.[0]?.rows || []); })
      .catch(() => { if (live) setFigures([]); });
    return () => { live = false; };
  }, [open, measured, person, date]);

  const tick = async (pointId, done) => {
    setBusy(true); setError('');
    try { await kpiApi.tickChecklist({ date, pointId, done }); }
    catch (e) { setError(describeError(e, 'Could not save the tick')); }
    try { setData(await fetchList()); } catch { /* what is on screen stays */ }
    setBusy(false);
  };

  const points = data?.points || [];
  const ticks = points.filter((p) => p.source === 'manual');
  const done = ticks.filter((p) => p.done).length;
  const own = !who || who === user?.uid;
  const readOnly = busy || date !== today() || !own;
  const team = data?.team || [];
  const name = team.find((p) => p.userId === who)?.name;

  return (
    <details data-testid="kpi-checklist" onToggle={(e) => setOpen(e.currentTarget.open)}>
      <summary>Daily KPI checklist {ticks.length > 0 && `— ${done}/${ticks.length} ticked`}</summary>
      {ticks.length > 0 && (
        <div role="progressbar" aria-label="KPI points ticked" aria-valuenow={percent(done, ticks.length)} aria-valuemin={0} aria-valuemax={100}
          style={{ height: 8, margin: '12px 0', borderRadius: 5, background: 'var(--surface2)', overflow: 'hidden' }}>
          <div style={{ width: `${percent(done, ticks.length)}%`, height: '100%', background: 'var(--green)' }} />
        </div>
      )}
      <p style={{ fontSize: 13, color: 'var(--text2)' }}>Tick each KPI point you took care of today. Ticks are not counted as tasks and do not change the KPI score.</p>
      <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
        <input aria-label="KPI checklist date" className="input" style={{ width: 'auto' }} type="date" value={date} max={today()} disabled={busy}
          onChange={(e) => { if (e.target.value) setDate(e.target.value); }} />
        {!own && <button type="button" className="btn btn-outline btn-sm" onClick={() => setWho('')}>Back to my checklist</button>}
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading checklist…</p>}
      {data && (
        <section style={{ padding: '12px 0' }}>
          <b>{[own ? 'My KPI points' : name, data.designation].filter(Boolean).join(' · ')}</b>
          {!data.designation && !points.length && <p>{own && profile?.role === 'owner' ? 'The owner has no KPI points to tick. Your team is listed below.' : 'No KPI scorecard matches this designation. HR can correct the designation in Staff.'}</p>}
          {data.notRecorded && <p>Nothing was ticked on this date.</p>}
          {points.map((p) => (p.source === 'manual' ? (
            <label key={p.id} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input type="checkbox" checked={p.done} disabled={readOnly} onChange={(e) => tick(p.id, e.target.checked)} />
              <span>{p.label} <small style={{ color: 'var(--text3)' }}>{figure(p.weight)} marks</small></span>
            </label>
          ) : (
            <div key={p.id} style={{ marginTop: 10, paddingLeft: 21 }}>
              {p.label} <small style={{ color: 'var(--text3)' }}>{figure(p.weight)} marks</small>
              <div style={{ fontSize: 12.5, color: 'var(--text2)' }}><Measured loading={!figures} row={figures?.find((r) => r.id === p.id)} /></div>
            </div>
          )))}
        </section>
      )}
      {team.length > 0 && (
        <div style={{ overflowX: 'auto' }}>
          <table className="crm-table" aria-label="Team KPI checklist">
            <thead><tr><th>Employee</th><th>KPI list</th><th>Ticked</th><th /></tr></thead>
            <tbody>{team.map((p) => (
              <tr key={p.userId}>
                <td>{p.name}</td>
                <td>{p.designation || <span style={{ color: 'var(--red)' }}>No KPI scorecard for this designation</span>}</td>
                <td>{p.total ? `${p.done} of ${p.total} (${percent(p.done, p.total)}%)` : '—'}</td>
                <td><button type="button" className="btn btn-ghost btn-xs" onClick={() => setWho(p.userId)}>View</button></td>
              </tr>
            ))}</tbody>
          </table>
        </div>
      )}
    </details>
  );
}
