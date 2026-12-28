import { useEffect, useState } from 'react';
import { Link } from 'react-router-dom';
import { dailyTasksApi, describeError } from '../services/api';

const blankEntry = { type: 'brand', name: '', brandId: '', department: '' };
const dateValue = (date) => [date.getFullYear(), String(date.getMonth() + 1).padStart(2, '0'), String(date.getDate()).padStart(2, '0')].join('-');
const statusLabel = (status) => (status || 'todo').replaceAll('_', ' ').replace(/^./, (letter) => letter.toUpperCase());

function ProjectReporting({ brands, projects }) {
  const [brandId, setBrandId] = useState('');
  const [projectId, setProjectId] = useState('');
  const [from, setFrom] = useState(() => {
    const today = new Date();
    return dateValue(new Date(today.getFullYear(), today.getMonth(), 1));
  });
  const [to, setTo] = useState(() => dateValue(new Date()));
  const [groupBy, setGroupBy] = useState('project');
  const [report, setReport] = useState(null);
  const [error, setError] = useState('');

  useEffect(() => {
    if (!from || !to || from > to) return;
    let current = true;
    dailyTasksApi.list({ from, to, brandId, projectId, projectReport: '1' }).then((result) => {
      if (current) setReport(result);
    }).catch((failure) => {
      if (current) setError(describeError(failure, 'Could not load the project report.'));
    });
    return () => { current = false; };
  }, [brandId, projectId, from, to]);

  const updateFilter = (setter, value) => {
    setReport(null);
    setError('');
    setter(value);
  };

  const groups = new Map();
  const entriesById = new Map([...brands, ...projects].map((entry) => [entry.id, entry]));
  for (const task of report?.tasks || []) {
    const id = groupBy === 'brand' ? task.brandId : task.projectId;
    const fallbackName = groupBy === 'brand' ? task.brandName || 'Unassigned brand' : task.project || 'Unassigned project';
    const key = id || fallbackName;
    if (!groups.has(key)) groups.set(key, { name: entriesById.get(id)?.name || fallbackName, tasks: [] });
    groups.get(key).tasks.push(task);
  }
  const total = report?.counts.reduce((sum, row) => sum + row.total, 0) ?? 0;
  const completed = report?.counts.find((row) => row._id === 'completed')?.total ?? 0;
  const minutes = report?.counts.reduce((sum, row) => sum + row.minutes, 0) ?? 0;

  return (
    <section className="card" aria-label="Project task report">
      <h3>Project task report</h3>
      <div className="flex" style={{ gap: 12, flexWrap: 'wrap' }}>
        <label className="form-group">From<input className="input" type="date" value={from} onChange={(event) => updateFilter(setFrom, event.target.value)} /></label>
        <label className="form-group">To<input className="input" type="date" value={to} onChange={(event) => updateFilter(setTo, event.target.value)} /></label>
        <label className="form-group">Filter by brand
          <select className="input" value={brandId} onChange={(event) => {
            updateFilter(setBrandId, event.target.value);
            setProjectId('');
          }}>
            <option value="">All brands</option>
            {brands.map((brand) => <option key={brand.id} value={brand.id}>{brand.name}{brand.archived ? ' (archived)' : ''}</option>)}
          </select>
        </label>
        <label className="form-group">Filter by project
          <select className="input" value={projectId} onChange={(event) => updateFilter(setProjectId, event.target.value)}>
            <option value="">All projects</option>
            {projects.filter((project) => !brandId || project.brandId === brandId).map((project) => (
              <option key={project.id} value={project.id}>{project.name}{project.archived ? ' (archived)' : ''}</option>
            ))}
          </select>
        </label>
        <label className="form-group">Group by
          <select className="input" value={groupBy} onChange={(event) => setGroupBy(event.target.value)}>
            <option value="project">Project</option><option value="brand">Brand</option>
          </select>
        </label>
      </div>
      {(!from || !to || from > to) && <p>Choose a valid date range.</p>}
      {error && <p role="alert">{error}</p>}
      {!report && !error && from && to && from <= to && <p role="status">Loading task report…</p>}
      {report && (
        <>
          <p><strong>{total}</strong> tasks · <strong>{completed}</strong> completed · <strong>{minutes.toLocaleString()}</strong> minutes logged</p>
          {report.hasMore && <p>Showing the latest 200 tasks. The totals cover the full date range.</p>}
          {groups.size === 0 && <p>No project tasks in this date range.</p>}
          {[...groups].map(([key, group]) => (
            <div key={key} style={{ overflowX: 'auto' }}>
              <h4>{group.name}</h4>
              <table className="crm-table">
                <thead><tr><th>Task</th><th>Date</th><th>Assignee</th><th>Status</th><th>Minutes</th></tr></thead>
                <tbody>{group.tasks.map((task) => (
                  <tr key={task._id}><td>{task.title}</td><td>{task.date}</td><td>{task.assignedToName || '—'}</td>
                    <td>{statusLabel(task.status)}</td><td>{task.actualMinutes ?? '—'}</td></tr>
                ))}</tbody>
              </table>
            </div>
          ))}
        </>
      )}
    </section>
  );
}

export default function ProjectsPage() {
  const [register, setRegister] = useState(null);
  const [entry, setEntry] = useState(blankEntry);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    let current = true;
    dailyTasksApi.projectRegister().then((result) => {
      if (current) setRegister(result);
    }).catch((failure) => {
      if (current) setError(describeError(failure, 'Could not load the project register.'));
    });
    return () => { current = false; };
  }, []);

  const save = async (values, id) => {
    setBusy(true);
    setError('');
    try {
      await dailyTasksApi.saveProject(values, id);
      setEntry(blankEntry);
      setRegister(await dailyTasksApi.projectRegister());
    } catch (failure) {
      setError(describeError(failure, 'Could not update the project register.'));
    } finally { setBusy(false); }
  };

  const update = (field, value) => setEntry((previous) => ({ ...previous, [field]: value }));
  const brands = (register?.entries || []).filter((item) => item.type === 'brand');
  const projects = (register?.entries || []).filter((item) => item.type === 'project');
  const departmentChoices = new Set([...(register?.departments || []), entry.department].filter(Boolean));

  return (
    <div style={{ display: 'grid', gridTemplateColumns: 'minmax(0, 1fr)', gap: 16 }}>
      <header className="flex items-center justify-between" style={{ gap: 12 }}>
        <h2 className="crm-page-title" style={{ margin: 0 }}>Brands &amp; Projects</h2>
        <Link className="btn btn-ghost btn-sm" to="/daily-tasks">Daily Tasks</Link>
      </header>
      {error && <p role="alert">{error}</p>}
      {!register && !error && <p role="status">Loading register…</p>}
      {register?.canManage && (
        <section className="card" aria-label="Manage brands and projects">
          <h3>{entry.id ? 'Edit register entry' : 'Add to the register'}</h3>
          <form onSubmit={(event) => {
            event.preventDefault();
            const { type, name, brandId, department, id } = entry;
            save({ type, name, brandId, department }, id);
          }}>
            <div className="flex" style={{ gap: 12, flexWrap: 'wrap' }}>
              <label className="form-group">Type
                <select className="input" value={entry.type} disabled={Boolean(entry.id)} onChange={(event) => update('type', event.target.value)}>
                  <option value="brand">Brand</option><option value="project">Project</option>
                </select>
              </label>
              <label className="form-group">Name<input className="input" value={entry.name} maxLength={120} required onChange={(event) => update('name', event.target.value)} /></label>
              {entry.type === 'project' && (
                <>
                  <label className="form-group">Brand
                    <select className="input" value={entry.brandId} disabled={Boolean(entry.id)} required onChange={(event) => update('brandId', event.target.value)}>
                      <option value="">Select a brand</option>
                      {brands.filter((brand) => !brand.archived || brand.id === entry.brandId).map((brand) => <option key={brand.id} value={brand.id}>{brand.name}</option>)}
                    </select>
                  </label>
                  <label className="form-group">Department
                    <select className="input" value={entry.department} required onChange={(event) => update('department', event.target.value)}>
                      <option value="">Select a department</option>
                      {[...departmentChoices].map((name) => <option key={name} value={name}>{name}</option>)}
                    </select>
                  </label>
                </>
              )}
            </div>
            <button className="btn btn-primary btn-sm" disabled={busy}>{entry.id ? 'Save changes' : 'Add entry'}</button>
            {entry.id && <button type="button" className="btn btn-ghost btn-sm" onClick={() => setEntry(blankEntry)}>Cancel edit</button>}
          </form>
          <div style={{ overflowX: 'auto', marginTop: 16 }}>
            <table className="crm-table">
              <thead><tr><th>Name</th><th>Type</th><th>Brand</th><th>Department</th><th>Status</th><th>Actions</th></tr></thead>
              <tbody>{register.entries.map((item) => (
                <tr key={item.id}>
                  <td>{item.name}</td><td>{item.type === 'brand' ? 'Brand' : 'Project'}</td>
                  <td>{brands.find((brand) => brand.id === item.brandId)?.name || '—'}</td><td>{item.department || '—'}</td>
                  <td>{item.archived ? 'Archived' : brands.some((brand) => brand.id === item.brandId && brand.archived) ? 'Brand archived' : 'Active'}</td>
                  <td>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => setEntry({ ...blankEntry, ...item })}>Edit</button>
                    <button type="button" className="btn btn-ghost btn-sm" disabled={busy} onClick={() => save({ archived: !item.archived }, item.id)}>
                      {item.archived ? 'Restore' : 'Archive'}
                    </button>
                  </td>
                </tr>
              ))}</tbody>
            </table>
          </div>
        </section>
      )}
      {register && <ProjectReporting brands={brands} projects={projects} />}
    </div>
  );
}
