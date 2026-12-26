import { useEffect, useState } from 'react';
import { dailyTasksApi } from '../../services/api';
export default function DeletedTaskHistory({ refresh }) {
  const [open, setOpen] = useState(false), [rows, setRows] = useState([]), [error, setError] = useState('');
  useEffect(() => {
    if (!open) return;
    let live = true;
    dailyTasksApi.deletedHistory().then(r => { if (live) { setRows(r.tasks || []); setError(''); } }).catch(() => { if (live) setError('Could not load deleted task history.'); });
    return () => { live = false; };
  }, [open, refresh]);
  return <section style={{ marginBottom: 12 }}><button className="btn btn-outline btn-sm" aria-expanded={open} onClick={() => setOpen(v => !v)}>Deleted task history</button>{open && <div className="card" style={{ marginTop: 8, overflowX: 'auto' }}><p>Most recent 200 recorded deletions. Older deletions may only be available in Audit Log.</p>{error && <p role="alert">{error}</p>}<table className="crm-table"><thead><tr><th>Task / Employee</th><th>Deleted by / When</th><th>Reason</th></tr></thead><tbody>{rows.map(row => <tr key={row.id}><td>{row.title}<br />{row.assignedToName || row.assignedTo}</td><td>{row.deletedByName}<br />{new Date(row.deletedAt).toLocaleString()}</td><td>{row.deletionReason}</td></tr>)}{!rows.length && !error && <tr><td colSpan="3">No recorded deletions.</td></tr>}</tbody></table></div>}</section>;
}
