/**
 * QA Testing & Bug Reporting — /bug-reports
 *
 * Tracks project issues (e.g. CGP, Mera Dhanda CRM) with description,
 * steps to reproduce, screenshot/video uploads, severity, status, expected
 * resolution date, and resolution notes.
 */
import Icon, { IconLabel } from '../components/common/Icon';
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { opsApi, uploadApi } from '../services/api';
import { showToast } from '../components/common/toast';

const STATUS_BADGE = {
  open:        { label: 'Open',        cls: 'badge-red' },
  in_progress: { label: 'In Progress', cls: 'badge-blue' },
  resolved:    { label: 'Resolved',    cls: 'badge-green' },
  closed:      { label: 'Closed',      cls: 'badge-green' },
  deferred:    { label: 'Deferred',    cls: 'badge-amber' },
};

const EMPTY_BUG = {
  project: 'CGP',
  description: '',
  stepsToReproduce: '',
  severity: 'medium',
  status: 'open',
  expectedResolutionDate: '',
  assignedToName: '',
  resolutionNotes: '',
  attachments: [],
};

export default function BugReportsPage() {
  const [rows, setRows] = useState([]);
  const [summary, setSummary] = useState({ total: 0, open: 0, inProgress: 0, resolved: 0 });
  const [loading, setLoading] = useState(true);
  const [projectFilter, setProjectFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState('');
  const [q, setQ] = useState('');
  const [editing, setEditing] = useState(null);

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await opsApi.bugs({
        ...(projectFilter ? { project: projectFilter } : {}),
        ...(statusFilter ? { status: statusFilter } : {}),
      });
      setRows(res?.rows || []);
      setSummary(res?.summary || { total: 0, open: 0, inProgress: 0, resolved: 0 });
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to load bug reports', 'error');
    } finally {
      setLoading(false);
    }
  }, [projectFilter, statusFilter]);

  useEffect(() => { load(); }, [load]);

  const projects = useMemo(() => (
    Array.from(new Set(rows.map((r) => r.project).filter(Boolean))).sort()
  ), [rows]);

  const filtered = useMemo(() => {
    if (!q) return rows;
    const s = q.toLowerCase();
    return rows.filter((r) =>
      [r.project, r.description, r.stepsToReproduce, r.reportedByName, r.assignedToName]
        .filter(Boolean).join(' ').toLowerCase().includes(s),
    );
  }, [rows, q]);

  const remove = async (b) => {
    if (!window.confirm('Delete this bug report?')) return;
    try {
      await opsApi.deleteBug(b.id);
      showToast('Deleted', 'success');
      load();
    } catch {
      showToast('Delete failed', 'error');
    }
  };

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 className="crm-page-title"><IconLabel label="🐞 Testing & Bug Reporting" /></h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            QA issue log for CGP, Mera Dhanda CRM &amp; other builds with screenshots/videos and resolution dates
          </div>
        </div>
        <button className="btn btn-primary btn-sm" onClick={() => setEditing({ ...EMPTY_BUG })}>+ Report Bug</button>
      </div>

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(160px, 1fr))', gap: 10, marginBottom: 16 }}>
        <Stat label="Total Issues" value={summary.total} />
        <Stat label="Open" value={summary.open} color="var(--red, #dc2626)" />
        <Stat label="In Progress" value={summary.inProgress} color="var(--blue, #2563EB)" />
        <Stat label="Resolved / Closed" value={summary.resolved} color="var(--green, #059669)" />
      </div>

      {/* Filters */}
      <div className="card" style={{ padding: 10, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
        <input className="input" style={{ maxWidth: 260 }} placeholder="Search project, issue, steps…" value={q} onChange={(e) => setQ(e.target.value)} />
        <select className="input" style={{ width: 'auto' }} value={projectFilter} onChange={(e) => setProjectFilter(e.target.value)}>
          <option value="">All Projects</option>
          {projects.map((p) => <option key={p} value={p}>{p}</option>)}
        </select>
        <select className="input" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
          <option value="">All Statuses</option>
          <option value="open">Open</option>
          <option value="in_progress">In Progress</option>
          <option value="resolved">Resolved</option>
          <option value="closed">Closed</option>
          <option value="deferred">Deferred</option>
        </select>
      </div>

      {/* List */}
      {loading ? (
        <div className="card" style={{ padding: 28, textAlign: 'center', color: 'var(--text3)' }}>Loading bug reports…</div>
      ) : !filtered.length ? (
        <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>No bug reports logged yet.</div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {filtered.map((b) => {
            const st = STATUS_BADGE[b.status] || STATUS_BADGE.open;
            return (
              <div key={b.id} className="card" style={{ padding: 14 }}>
                <div className="flex items-start justify-between" style={{ gap: 12, flexWrap: 'wrap' }}>
                  <div style={{ flex: '1 1 360px' }}>
                    <div className="flex items-center" style={{ gap: 6, flexWrap: 'wrap' }}>
                      <span className="badge" style={{ background: 'var(--surface2)', fontWeight: 700 }}>{b.project}</span>
                      <span className={`badge ${st.cls}`}>{st.label}</span>
                      <span className="badge" style={{ background: 'var(--surface2)', textTransform: 'uppercase', fontSize: 10 }}>{b.severity}</span>
                      {b.expectedResolutionDate && (
                        <span style={{ fontSize: 11.5, color: 'var(--text3)' }}>ETA: {b.expectedResolutionDate}</span>
                      )}
                    </div>
                    <div style={{ fontWeight: 600, fontSize: 14, marginTop: 6 }}>{b.description}</div>
                    {b.stepsToReproduce && (
                      <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 4, whiteSpace: 'pre-line' }}>
                        <b>Steps to Reproduce:</b> {b.stepsToReproduce}
                      </div>
                    )}
                    {b.resolutionNotes && (
                      <div style={{ fontSize: 12, color: 'var(--green)', marginTop: 4 }}>
                        <b>Resolution:</b> {b.resolutionNotes}
                      </div>
                    )}
                    {Array.isArray(b.attachments) && b.attachments.length > 0 && (
                      <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                        {b.attachments.map((a, i) => (
                          <a key={i} href={a.url} target="_blank" rel="noopener noreferrer"
                            className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}>
                            🎥/🖼 {a.name || `Media ${i + 1}`}
                          </a>
                        ))}
                      </div>
                    )}
                    <div style={{ fontSize: 11.5, color: 'var(--text3)', marginTop: 6 }}>
                      Reported by {b.reportedByName || 'Tester'} · {b.date}{b.assignedToName ? ` · Assigned: ${b.assignedToName}` : ''}
                    </div>
                  </div>
                  <div className="flex" style={{ gap: 6 }}>
                    <button className="btn btn-xs btn-ghost" onClick={() => setEditing(b)}>Edit</button>
                    <button className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }} onClick={() => remove(b)}>Delete</button>
                  </div>
                </div>
              </div>
            );
          })}
        </div>
      )}

      {editing && (
        <BugModal
          initial={editing}
          onClose={() => setEditing(null)}
          onSaved={() => { setEditing(null); load(); }}
        />
      )}
    </div>
  );
}

function Stat({ label, value, color }) {
  return (
    <div className="card" style={{ padding: 12 }}>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || 'var(--text)', marginTop: 4 }}>{value}</div>
    </div>
  );
}

function BugModal({ initial, onClose, onSaved }) {
  const isEdit = !!initial.id;
  const [f, setF] = useState({ ...EMPTY_BUG, ...initial });
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const set = (k, v) => setF((p) => ({ ...p, [k]: v }));

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        const res = await uploadApi.upload(file);
        if (res?.url) {
          setF((p) => ({ ...p, attachments: [...(p.attachments || []), { url: res.url, name: file.name, type: file.type }] }));
        }
      }
      showToast('Screenshot / Video uploaded', 'success');
    } catch (err) {
      showToast(err?.response?.data?.error || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    if (!f.project.trim() || !f.description.trim()) return showToast('Project and description required', 'error');
    setSaving(true);
    try {
      if (isEdit) await opsApi.updateBug(initial.id, f);
      else await opsApi.createBug(f);
      showToast('Bug report saved', 'success');
      onSaved();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Save failed', 'error');
    } finally {
      setSaving(false);
    }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(e) => { if (e.target === e.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(e) => e.stopPropagation()}
        style={{ width: '100%', maxWidth: 560, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>{isEdit ? 'Edit Bug Report' : 'Report New Bug'}</h3>
          <button aria-label="Close" type="button" className="btn btn-ghost btn-xs" onClick={onClose}><Icon name="X" size={14} /></button>
        </div>

        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="form-group">
            <label>Project Name *</label>
            <input className="input" value={f.project} onChange={(e) => set('project', e.target.value)} placeholder="e.g. CGP, Mera Dhanda CRM" required />
          </div>
          <div className="form-group">
            <label>Severity</label>
            <select className="input" value={f.severity} onChange={(e) => set('severity', e.target.value)}>
              <option value="low">Low</option>
              <option value="medium">Medium</option>
              <option value="high">High</option>
              <option value="critical">Critical</option>
            </select>
          </div>
          <div className="form-group">
            <label>Status</label>
            <select className="input" value={f.status} onChange={(e) => set('status', e.target.value)}>
              <option value="open">Open</option>
              <option value="in_progress">In Progress</option>
              <option value="resolved">Resolved</option>
              <option value="closed">Closed</option>
              <option value="deferred">Deferred</option>
            </select>
          </div>
          <div className="form-group">
            <label>Expected Resolution Date</label>
            <input type="date" className="input" value={f.expectedResolutionDate || ''} onChange={(e) => set('expectedResolutionDate', e.target.value)} />
          </div>
        </div>

        <div className="form-group">
          <label>Issue Description *</label>
          <textarea className="input" rows={2} value={f.description} onChange={(e) => set('description', e.target.value)} required />
        </div>
        <div className="form-group">
          <label>Steps to Reproduce</label>
          <textarea className="input" rows={3} value={f.stepsToReproduce || ''} onChange={(e) => set('stepsToReproduce', e.target.value)} placeholder="1. Go to…&#10;2. Click…&#10;3. Observe…" />
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
          <div className="form-group">
            <label>Assigned To (Optional)</label>
            <input className="input" value={f.assignedToName || ''} onChange={(e) => set('assignedToName', e.target.value)} placeholder="Developer name" />
          </div>
          <div className="form-group">
            <label>Resolution Notes</label>
            <input className="input" value={f.resolutionNotes || ''} onChange={(e) => set('resolutionNotes', e.target.value)} placeholder="Fix / build version" />
          </div>
        </div>

        <div className="form-group">
          <label>Screenshot or Video</label>
          <input type="file" multiple accept="image/*,video/*" onChange={handleFiles} disabled={uploading} />
          {uploading && <div style={{ fontSize: 12, color: 'var(--blue)', marginTop: 4 }}>Uploading…</div>}
          {(f.attachments || []).length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
              {f.attachments.map((a, i) => (
                <div key={i} className="flex items-center justify-between" style={{ fontSize: 12, padding: '3px 6px', background: 'var(--surface2)', borderRadius: 4 }}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer">📎 {a.name}</a>
                  <button aria-label="Remove" type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }}
                    onClick={() => set('attachments', f.attachments.filter((_, idx) => idx !== i))}><Icon name="X" size={14} /></button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>{saving ? 'Saving…' : 'Save Bug Report'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
