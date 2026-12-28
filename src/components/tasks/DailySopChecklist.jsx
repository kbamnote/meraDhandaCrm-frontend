import { useCallback, useEffect, useState } from 'react';
import { sopApi, describeError } from '../../services/api';
import { useAuth } from '../../context/AuthContext';

const today = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);
const percent = (done, total) => Math.round((done / total) * 100);

/** Everyone who reports to me, and how much of today's routine each has ticked. */
function TeamProgress({ date, reload, onOpen }) {
  const [people, setPeople] = useState(null);
  const [error, setError] = useState('');
  useEffect(() => {
    let live = true;
    setError('');
    sopApi.routineSummary({ date }).then(result => { if (live) setPeople(result.people); })
      .catch(e => { if (live) setError(describeError(e, 'Could not load the team')); });
    return () => { live = false; };
  }, [date, reload]);
  if (error) return <p role="alert">{error}</p>;
  if (!people?.length) return null;
  return (
    <div style={{ overflowX: 'auto', marginTop: 14 }}>
      <table className="crm-table" aria-label="Team checklist progress">
        <thead><tr><th>Employee</th><th>Checklist</th><th>Done</th><th /></tr></thead>
        <tbody>{people.map(person => (
          <tr key={person.userId}>
            <td>{person.name}</td>
            <td>{person.role || <span style={{ color: 'var(--red)' }}>No SOP matches this designation</span>}</td>
            <td>{person.total ? `${person.done} of ${person.total} (${percent(person.done, person.total)}%)` : '—'}</td>
            <td><button type="button" className="btn btn-ghost btn-xs" onClick={() => onOpen(person.userId)}>View</button></td>
          </tr>
        ))}</tbody>
      </table>
    </div>
  );
}

/** Owner, admin and HR check the points taken from the SOP papers, then approve. */
function Approvals({ templates, busy, mutate, editor, setEditor }) {
  const waiting = templates.filter(template => template.status !== 'approved');
  const approveAll = () => {
    if (!window.confirm(`Approve ${waiting.length} checklists exactly as written in the SOP papers? Staff will see them at once.`)) return;
    mutate(async () => {
      for (const { sopId, version, items } of waiting) {
        await sopApi.saveRoutine(sopId, { version, items: items.map(({ text }) => ({ text })), approve: true });
      }
    });
  };
  const save = approve => mutate(() => sopApi.saveRoutine(editor.sopId, {
    version: editor.version, items: editor.text.split('\n').filter(x => x.trim()).map(text => ({ text })), approve,
  }));
  return (
    <details style={{ marginTop: 14 }}>
      <summary>Review and approve SOP routine drafts</summary>
      <p>{waiting.length ? `${waiting.length} of ${templates.length} checklists are waiting for approval. Staff cannot see them until then.` : 'All checklists are approved.'}</p>
      {waiting.length > 0 && <button type="button" className="btn btn-primary btn-sm" disabled={busy} onClick={approveAll}>Approve all as written</button>}
      {templates.map(template => (
        <div key={template.sopId} style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-outline btn-sm" disabled={busy}
            onClick={() => setEditor({ ...template, text: template.items.map(x => x.text).join('\n') })}>
            {template.sopId} · {template.title} · {template.status}
          </button>
        </div>
      ))}
      {editor && (
        <form style={{ marginTop: 14 }} onSubmit={e => { e.preventDefault(); save(true); }}>
          <h4>{editor.title}: checklist points</h4>
          <p>Source: {editor.sourceFile}. One point per line. Days already recorded keep their old points.</p>
          <textarea aria-label="SOP routine points" className="input" rows={10} required value={editor.text} onChange={e => setEditor(old => ({ ...old, text: e.target.value }))} />
          <div className="flex gap-2" style={{ marginTop: 8 }}>
            <button className="btn btn-primary" disabled={busy}>Approve checklist</button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => save(false)}>Save draft</button>
            <button type="button" className="btn btn-ghost" onClick={() => setEditor(null)}>Cancel</button>
          </div>
        </form>
      )}
    </details>
  );
}

export default function DailySopChecklist({ staff = [] }) {
  const { user } = useAuth();
  const [date, setDate] = useState(today);
  const [who, setWho] = useState('');
  const [data, setData] = useState(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [editor, setEditor] = useState(null);
  const [reload, setReload] = useState(0);

  const load = useCallback(async () => {
    setData(await sopApi.routines({ date, ...(who ? { userId: who } : {}) }));
    setReload(n => n + 1);
  }, [date, who]);
  useEffect(() => {
    let live = true;
    setData(null); setError(''); setEditor(null);
    sopApi.routines({ date, ...(who ? { userId: who } : {}) }).then(result => { if (live) setData(result); })
      .catch(e => { if (live) setError(describeError(e, 'Could not load SOP checklist')); });
    return () => { live = false; };
  }, [date, who]);
  const mutate = async work => {
    setBusy(true); setError('');
    try { await work(); setEditor(null); } catch (e) { setError(describeError(e, 'Could not save checklist')); }
    // Reload after a failure too: some of several approvals may have gone through.
    await load().catch(() => {});
    setBusy(false);
  };

  const items = (data?.days || []).flatMap(day => day.items);
  const completed = items.filter(item => item.done).length;
  const readOnly = busy || date !== today() || (!!who && who !== user?.uid);

  return (
    <details className="card" style={{ padding: 14, marginBottom: 14 }}>
      <summary style={{ cursor: 'pointer', fontWeight: 700 }}>Daily SOP checklist {data && `— ${completed}/${items.length} checked`}</summary>
      {items.length > 0 && (
        <div role="progressbar" aria-label="Routine completion" aria-valuenow={percent(completed, items.length)} aria-valuemin={0} aria-valuemax={100}
          style={{ height: 8, margin: '12px 0', borderRadius: 5, background: 'var(--surface2)', overflow: 'hidden' }}>
          <div style={{ width: `${percent(completed, items.length)}%`, height: '100%', background: 'var(--green)' }} />
        </div>
      )}
      <p style={{ fontSize: 13, color: 'var(--text2)' }}>Tick each point as you finish it. These are routine duties and are not counted as tasks.</p>
      <div className="flex gap-2" style={{ flexWrap: 'wrap' }}>
        <input aria-label="SOP checklist date" className="input" style={{ width: 'auto' }} type="date" value={date} max={today()} disabled={busy} onChange={e => setDate(e.target.value)} />
        {data?.canReview && staff.length > 0 && (
          <select aria-label="SOP checklist employee" className="input" style={{ width: 'auto' }} value={who} disabled={busy} onChange={e => setWho(e.target.value)}>
            <option value="">My checklist</option>
            {staff.map(p => <option key={p.uid || p.id} value={p.uid || p.id}>{p.name || p.email}</option>)}
          </select>
        )}
        <button type="button" className="btn btn-outline btn-sm" disabled={busy} onClick={() => { setError(''); load().catch(e => setError(describeError(e, 'Could not refresh'))); }}>Refresh</button>
      </div>
      {error && <p role="alert">{error}</p>}
      {!data && !error && <p>Loading checklist…</p>}
      {data?.noRole && <p>No SOP matches this designation, so only the common points are shown. HR can correct the designation in Staff.</p>}
      {data?.days?.map(day => (
        <section key={day.sopId} style={{ padding: '12px 0', borderBottom: '1px solid var(--border)' }}>
          <b>{day.title || day.sopId}</b>
          {day.notRecorded && <p>No checklist record was submitted for this date.</p>}
          {day.awaitingApproval && <p>Waiting for the owner, admin or HR to approve these points.</p>}
          {day.items.map(item => (
            <label key={item.id} style={{ display: 'flex', gap: 8, marginTop: 10 }}>
              <input type="checkbox" checked={!!item.done} disabled={readOnly}
                onChange={e => { const done = e.target.checked; mutate(() => sopApi.tickRoutine(day.sopId, { date, itemId: item.id, done, version: day.version, templateVersion: day.templateVersion })); }} />
              <span>{item.text}</span>
            </label>
          ))}
        </section>
      ))}
      {data?.canReview && staff.length > 0 && <TeamProgress date={date} reload={reload} onOpen={setWho} />}
      {data?.canConfigure && <Approvals templates={data.templates || []} busy={busy} mutate={mutate} editor={editor} setEditor={setEditor} />}
    </details>
  );
}
