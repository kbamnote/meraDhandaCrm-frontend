/**
 * Daily Tasks — /daily-tasks
 *
 * Separate from /tasks so existing single-task workflows remain untouched.
 * Features:
 *  - Employee view: Today's tasks + Previous pending tasks, 4-state progress
 *    (Pending, In Progress, Completed, On Hold) with mandatory reason + expected
 *    date for Pending/On Hold, work remarks, actual time spent, media/doc
 *    attachments, and direct Daily Work Report submission.
 *  - Bulk Assignment (Managers): Copy & paste task list parser, multi-row
 *    builder, multi-employee & department selection, default EOD deadline
 *    (19:00) with optional urgent completion time, automatic notifications.
 *  - Management Dashboard (Managers): Daily/Weekly/Monthly reports,
 *    employee-wise & department-wise breakdown, overdue & completion %,
 *    timestamps & actual time spent, quality rating & feedback, daily report
 *    status, and Carry Forward for previous pending tasks.
 */
import { useCallback, useEffect, useMemo, useState } from 'react';
import { createPortal } from 'react-dom';
import { dailyTasksApi, uploadApi, describeError } from '../services/api';
import { ref, onValue, db } from '../services/realtime';
import { useAuth } from '../context/AuthContext';
import { showToast } from '../components/common/toast';

const MANAGER_ROLES = new Set(['superadmin', 'admin', 'owner', 'manager', 'hr', 'floor_manager']);
const todayStr = () => new Date().toISOString().slice(0, 10);
const DEFAULT_EOD = '19:00';

/**
 * Where a task can stand.
 *
 * `todo` is a task nobody has answered yet, and is NOT one of the four the
 * employee picks from. Mind the word `pending`: here it means STARTED AND
 * BLOCKED, with a reason — "not yet begun" is `todo`.
 */
const STATUS_META = {
  todo:          { label: 'To do',         badge: '' },
  in_progress:   { label: 'In Progress',   badge: 'badge-blue' },
  completed:     { label: 'Completed',     badge: 'badge-green' },
  pending:       { label: 'Pending',       badge: 'badge-amber' },
  not_completed: { label: 'Not Completed', badge: 'badge-red' },
};

/** The four the employee answers with, in the order they are offered. */
const OUTCOMES = ['completed', 'in_progress', 'pending', 'not_completed'];
/** The two that mean the work did not happen, and must say why. */
const NEEDS_REASON = ['pending', 'not_completed'];

function fmtTime(ts) {
  if (!ts) return '—';
  const d = new Date(ts);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
}

function isOverdue(tk, today) {
  if (!tk || tk.status === 'completed') return false;
  const dl = tk.deadlineDate || tk.date;
  if (!dl) return false;
  if (dl < today) return true;
  if (dl === today && tk.deadlineTime) {
    const nowTime = new Date().toTimeString().slice(0, 5);
    return nowTime > tk.deadlineTime;
  }
  return false;
}

export const DAY_OPENS_UPTO = 8;

export function listsStartOpen({ total, filtered }) {
  if (filtered) return true;
  return total <= DAY_OPENS_UPTO;
}

export function groupTasksByList(tasks) {
  const groups = [];
  const byId = new Map();
  for (const tk of tasks || []) {
    const key = tk.listId || null;
    let g = byId.get(key);
    if (!g) {
      g = { listId: key, listTitle: key ? (tk.listTitle || 'Assigned tasks') : null, tasks: [] };
      byId.set(key, g);
      groups.push(g);
    }
    g.tasks.push(tk);
  }
  const rank = (t) => (t.listOrder == null ? Number.MAX_SAFE_INTEGER : Number(t.listOrder));
  groups.forEach((g) => g.tasks.sort((a, b) => rank(a) - rank(b)));
  // The ungrouped pile last, whatever order the server sent things in.
  groups.sort((a, b) => (a.listId ? 0 : 1) - (b.listId ? 0 : 1));
  return groups;
}

export function parseTaskLines(raw) {
  return String(raw || '')
    .split(/\r?\n/)
    .map((line) => line.replace(/^(?:\s*(?:[-*•]+|\d+[.)]|\[[ xX]?\]))+\s*/, '').trim())
    .filter(Boolean);
}

export default function DailyTasksPage() {
  const { profile, user } = useAuth();
  const isMgr = !!(profile && (MANAGER_ROLES.has(profile.role) || profile.permissions?.tasks?.manage));

  const [tab, setTab] = useState('my'); // 'my' | 'assign' | 'dashboard'
  const [date, setDate] = useState(todayStr());
  const [statusFilter, setStatusFilter] = useState('all');
  const [addingMine, setAddingMine] = useState(false);
  // listId -> true/false, set only for headings the user has clicked.
  // Anything untouched follows the default for the size of the day, so
  // the day's shape keeps deciding until somebody overrides it.
  const [openOverride, setOpenOverride] = useState({});
  const [empFilter, setEmpFilter] = useState('');
  const [deptFilter, setDeptFilter] = useState('');

  // Clear the per-heading overrides whenever the day on screen changes.
  // Yesterday's "I opened that one" should not decide what today's lists
  // do, and a key collision between two days' lists would be invisible.
  useEffect(() => { setOpenOverride({}); }, [date, statusFilter, empFilter, deptFilter]);

  const [tasks, setTasks] = useState([]);
  const [previousPending, setPreviousPending] = useState([]);
  const [loading, setLoading] = useState(true);
  const [usersMap, setUsersMap] = useState({});

  // Modals
  const [updatingTask, setUpdatingTask] = useState(null);
  const [feedbackTask, setFeedbackTask] = useState(null);
  const [showReportModal, setShowReportModal] = useState(false);

  // Dashboard state
  const [period, setPeriod] = useState('daily');
  const [dashData, setDashData] = useState({ summary: {}, employees: [], departments: [] });
  const [dashLoading, setDashLoading] = useState(false);

  // Subscribe to users list for multi-employee / department picker
  useEffect(() => {
    const unsub = onValue(ref(db, 'mpw/users'), (snap) => setUsersMap(snap.val() || {}));
    return () => unsub();
  }, []);

  const staffList = useMemo(() => (
    Object.entries(usersMap || {})
      .map(([uid, u]) => ({ uid, ...u }))
      .filter((u) => u.active !== false && u.role !== 'pending' && u.role !== 'customer')
      .sort((a, b) => String(a.name || '').localeCompare(String(b.name || '')))
  ), [usersMap]);

  const departments = useMemo(() => (
    Array.from(new Set(staffList.map((u) => u.department).filter(Boolean))).sort()
  ), [staffList]);

  const filteredStaff = useMemo(() => (
    deptFilter ? staffList.filter((u) => u.department === deptFilter) : staffList
  ), [staffList, deptFilter]);

  const loadTasks = useCallback(async () => {
    setLoading(true);
    try {
      const params = { date, includePreviousPending: 1 };
      if (statusFilter !== 'all') params.status = statusFilter;
      if (isMgr && empFilter) params.assignedTo = empFilter;
      if (isMgr && deptFilter) params.department = deptFilter;
      const res = await dailyTasksApi.list(params);
      setTasks(res?.tasks || []);
      setPreviousPending(res?.previousPending || []);
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to load daily tasks', 'error');
    } finally {
      setLoading(false);
    }
  }, [date, statusFilter, isMgr, empFilter, deptFilter]);

  const loadDashboard = useCallback(async () => {
    if (!isMgr) return;
    setDashLoading(true);
    try {
      const params = { period, date };
      if (deptFilter) params.department = deptFilter;
      if (empFilter) params.assignedTo = empFilter;
      const res = await dailyTasksApi.dashboard(params);
      setDashData(res || { summary: {}, employees: [], departments: [] });
    } catch {
      setDashData({ summary: {}, employees: [], departments: [] });
    } finally {
      setDashLoading(false);
    }
  }, [isMgr, period, date, deptFilter, empFilter]);

  useEffect(() => { loadTasks(); }, [loadTasks]);
  useEffect(() => { if (tab === 'dashboard' && isMgr) loadDashboard(); }, [tab, isMgr, loadDashboard]);

  // Live refresh on socket changes
  useEffect(() => {
    const unsub = onValue(ref(db, 'mpw/dailyTasks'), () => {
      loadTasks();
      if (tab === 'dashboard' && isMgr) loadDashboard();
    });
    return () => unsub();
  }, [loadTasks, loadDashboard, tab, isMgr]);

  const quickStart = async (tk) => {
    try {
      await dailyTasksApi.updateStatus(tk.id, { status: 'in_progress' });
      showToast('Task started', 'success');
      loadTasks();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to start task', 'error');
    }
  };

  const carryForwardAll = async (taskIds = []) => {
    try {
      const r = await dailyTasksApi.carryForward({ taskIds, targetDate: todayStr() });
      showToast(`Carried forward ${r?.carriedCount || 0} task(s) to today`, 'success');
      loadTasks();
      if (isMgr) loadDashboard();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to carry forward', 'error');
    }
  };

  const deleteTask = async (tk) => {
    if (!window.confirm(`Delete daily task "${tk.title}"?`)) return;
    try {
      await dailyTasksApi.remove(tk.id);
      showToast('Daily task deleted', 'success');
      loadTasks();
      if (isMgr) loadDashboard();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to delete task', 'error');
    }
  };

  const toggleSubtask = async (tk, subId) => {
    const nextSubtasks = (tk.subtasks || []).map((st) => (
      st.id === subId ? { ...st, done: !st.done } : st
    ));
    try {
      await dailyTasksApi.updateStatus(tk.id, { subtasks: nextSubtasks });
      loadTasks();
      if (isMgr) loadDashboard();
    } catch (e) {
      showToast(e?.response?.data?.error || 'Failed to update checklist', 'error');
    }
  };

  const myTasksForToday = useMemo(() => {
    const uid = user?.uid;
    if (!isMgr || tab === 'my') {
      return isMgr ? tasks : tasks.filter((t) => t.assignedTo === uid);
    }
    return tasks;
  }, [tasks, isMgr, tab, user?.uid]);

  const today = todayStr();

  return (
    <div>
      <div className="flex items-center justify-between mb-4" style={{ flexWrap: 'wrap', gap: 10 }}>
        <div>
          <h2 style={{ fontSize: 20, fontWeight: 700, margin: 0 }}>📌 Daily Tasks</h2>
          <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 2 }}>
            Bulk daily task allocation, 4-state progress tracking, work proof &amp; EOD reporting
          </div>
        </div>
        <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-sm" onClick={() => setShowReportModal(true)}
            style={{ background: 'rgba(16,185,129,.12)', color: 'var(--green, #059669)', border: '1px solid rgba(16,185,129,.35)', fontWeight: 600 }}>
            📝 Submit Daily Report
          </button>
          {/* Not gated on isMgr: the whole point is that work which never
              came from a manager can still reach the day's list. */}
          <button className="btn btn-sm" data-testid="add-my-task" onClick={() => setAddingMine(true)}
            style={{ border: '1px solid var(--border)' }}>
            ✋ Add my own task
          </button>
          {isMgr && (
            <button className="btn btn-primary btn-sm" onClick={() => setTab('assign')}>
              + Assign Bulk Daily Tasks
            </button>
          )}
        </div>
      </div>

      {/* Tabs */}
      <div style={{ display: 'flex', gap: 4, borderBottom: '2px solid var(--border)', marginBottom: 16, flexWrap: 'wrap' }}>
        <TabBtn active={tab === 'my'} onClick={() => setTab('my')}>📋 Daily Tasks ({myTasksForToday.length})</TabBtn>
        {isMgr && <TabBtn active={tab === 'assign'} onClick={() => setTab('assign')}>➕ Assign Tasks (Bulk / Paste)</TabBtn>}
        {isMgr && <TabBtn active={tab === 'dashboard'} onClick={() => setTab('dashboard')}>📊 Management Dashboard</TabBtn>}
      </div>

      {/* Filters bar for My Tasks & Dashboard */}
      {tab !== 'assign' && (
        <div className="card" style={{ padding: 10, marginBottom: 14, display: 'flex', gap: 8, flexWrap: 'wrap', alignItems: 'center' }}>
          <input type="date" className="input" style={{ width: 'auto' }} value={date} onChange={(e) => setDate(e.target.value)} />
          {tab === 'my' && (
            <select className="input" style={{ width: 'auto' }} value={statusFilter} onChange={(e) => setStatusFilter(e.target.value)}>
              <option value="all">All Statuses</option>
              <option value="todo">To do</option>
              {OUTCOMES.map((k) => <option key={k} value={k}>{STATUS_META[k].label}</option>)}
            </select>
          )}
          {isMgr && (
            <>
              <select className="input" style={{ width: 'auto' }} value={deptFilter} onChange={(e) => {
                const nextDept = e.target.value;
                setDeptFilter(nextDept);
                if (empFilter && nextDept) {
                  const emp = staffList.find((u) => u.uid === empFilter);
                  if (!emp || emp.department !== nextDept) setEmpFilter('');
                }
              }}>
                <option value="">All Departments</option>
                {departments.map((d) => <option key={d} value={d}>{d}</option>)}
              </select>
              <select className="input" style={{ width: 'auto' }} value={empFilter} onChange={(e) => setEmpFilter(e.target.value)}>
                <option value="">All Employees</option>
                {filteredStaff.map((u) => <option key={u.uid} value={u.uid}>{u.name || u.email}</option>)}
              </select>
            </>
          )}
          {tab === 'dashboard' && (
            <div className="flex" style={{ gap: 4, marginLeft: 'auto' }}>
              {['daily', 'weekly', 'monthly'].map((p) => (
                <button key={p} className={`btn btn-xs ${period === p ? 'btn-primary' : 'btn-ghost'}`}
                  onClick={() => setPeriod(p)} style={{ textTransform: 'capitalize' }}>
                  {p}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      {/* TAB 1: DAILY TASKS LIST */}
      {tab === 'my' && (
        <div>
          {previousPending.length > 0 && (
            <div className="card" style={{ marginBottom: 16, borderLeft: '4px solid var(--amber, #f59e0b)' }}>
              <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
                <div>
                  <strong style={{ fontSize: 14 }}>⚠️ Previous Pending Tasks ({previousPending.length})</strong>
                  <div style={{ fontSize: 12, color: 'var(--text2)' }}>Uncompleted tasks from earlier dates</div>
                </div>
                {isMgr && (
                  <button className="btn btn-xs btn-primary" onClick={() => carryForwardAll(previousPending.map((p) => p.id))}>
                    ↪ Carry Forward All to Today
                  </button>
                )}
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 8 }}>
                {previousPending.map((tk) => (
                  <TaskRow
                    key={tk.id}
                    task={tk}
                    today={today}
                    isMgr={isMgr}
                    onStart={() => quickStart(tk)}
                    onUpdate={() => setUpdatingTask(tk)}
                    onFeedback={() => setFeedbackTask(tk)}
                    onCarryForward={() => carryForwardAll([tk.id])}
                    onDelete={() => deleteTask(tk)}
                    onToggleSubtask={(subId) => toggleSubtask(tk, subId)}
                  />
                ))}
              </div>
            </div>
          )}

          {loading ? (
            <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text3)' }}>Loading daily tasks…</div>
          ) : !myTasksForToday.length ? (
            <div className="card" style={{ padding: 32, textAlign: 'center', color: 'var(--text3)' }}>
              No daily tasks for {date}.
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 14 }}>
              {groupTasksByList(myTasksForToday).length > 1 && (
                <div className="flex items-center" style={{ gap: 8, justifyContent: 'flex-end', marginBottom: -6 }}>
                  <button type="button" className="btn btn-ghost btn-xs" data-testid="lists-expand-all"
                    onClick={() => setOpenOverride(Object.fromEntries(
                      groupTasksByList(myTasksForToday).map((g) => [g.listId || '_ungrouped', true]),
                    ))}>Show all</button>
                  <button type="button" className="btn btn-ghost btn-xs" data-testid="lists-collapse-all"
                    onClick={() => setOpenOverride(Object.fromEntries(
                      groupTasksByList(myTasksForToday).map((g) => [g.listId || '_ungrouped', false]),
                    ))}>Hide all</button>
                </div>
              )}
              {groupTasksByList(myTasksForToday).map((grp) => {
                const done = grp.tasks.filter((t) => t.status === 'completed').length;
                const key = grp.listId || '_ungrouped';
                const open = key in openOverride
                  ? openOverride[key]
                  : listsStartOpen({
                    total: myTasksForToday.length,
                    filtered: statusFilter !== 'all' || !!empFilter || !!deptFilter,
                  });
                return (
                  <div key={key} data-testid="task-list-group">
                    {/* The heading the batch went out under, and the
                        control for the list under it. A day's work arrives
                        as a named list; reading it without the name loses
                        what the morning was about, and reading every task
                        of every list at once loses the morning. */}
                    <button
                      type="button"
                      data-testid="task-list-toggle"
                      aria-expanded={open}
                      onClick={() => setOpenOverride((m) => ({ ...m, [key]: !open }))}
                      className="flex items-center justify-between"
                      style={{ width: '100%', marginBottom: 8, flexWrap: 'wrap', gap: 6, background: 'var(--surface)', border: '1px solid var(--border)', borderRadius: 8, padding: '9px 12px', cursor: 'pointer', textAlign: 'left' }}
                    >
                      <span className="flex items-center" style={{ gap: 8, minWidth: 0 }}>
                        <span aria-hidden="true" style={{ fontSize: 11, color: 'var(--text3)', transform: open ? 'rotate(90deg)' : 'none', transition: 'transform .12s', display: 'inline-block' }}>▶</span>
                        <span data-testid="task-list-title" style={{ fontSize: 14.5, fontWeight: 700 }}>
                          {grp.listTitle || '✋ Added by me'}
                        </span>
                      </span>
                      <span className="flex items-center" style={{ gap: 10 }}>
                        {/* Shown whether the list is open or shut: closed
                            must still answer "how much is left here?". */}
                        <span data-testid="task-list-progress" style={{ fontSize: 12, color: 'var(--text2)', fontWeight: 600 }}>
                          {done} of {grp.tasks.length} done
                        </span>
                        <span style={{ fontSize: 11.5, color: 'var(--text3)' }}>{open ? 'Hide' : 'Show'}</span>
                      </span>
                    </button>
                    <div data-testid="task-list-body" hidden={!open} style={{ display: open ? 'flex' : 'none', flexDirection: 'column', gap: 10, marginBottom: 4 }}>
                      {grp.tasks.map((tk) => (
                        <TaskRow
                          key={tk.id}
                          task={tk}
                          today={today}
                          isMgr={isMgr}
                          onStart={() => quickStart(tk)}
                          onUpdate={() => setUpdatingTask(tk)}
                          onFeedback={() => setFeedbackTask(tk)}
                          onDelete={() => deleteTask(tk)}
                          onToggleSubtask={(subId) => toggleSubtask(tk, subId)}
                        />
                      ))}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* TAB 2: BULK ASSIGN */}
      {tab === 'assign' && isMgr && (
        <BulkAssignTab
          staffList={staffList}
          departments={departments}
          defaultDate={date}
          onAssigned={() => { setTab('my'); loadTasks(); }}
        />
      )}

      {/* TAB 3: MANAGEMENT DASHBOARD */}
      {tab === 'dashboard' && isMgr && (
        <ManagementDashboardTab
          data={dashData}
          loading={dashLoading}
          tasks={tasks}
          previousPending={previousPending}
          onCarryForwardAll={() => carryForwardAll(previousPending.map((p) => p.id))}
          onFeedback={(tk) => setFeedbackTask(tk)}
        />
      )}

      {addingMine && (
        <AddMyTaskModal
          date={date}
          onClose={() => setAddingMine(false)}
          onAdded={() => { setAddingMine(false); loadTasks(); }}
        />
      )}

      {updatingTask && (
        <UpdateProgressModal
          task={updatingTask}
          onClose={() => setUpdatingTask(null)}
          onSaved={() => { setUpdatingTask(null); loadTasks(); }}
        />
      )}

      {feedbackTask && (
        <FeedbackModal
          task={feedbackTask}
          onClose={() => setFeedbackTask(null)}
          onSaved={() => { setFeedbackTask(null); loadTasks(); loadDashboard(); }}
        />
      )}

      {showReportModal && (
        <SubmitDailyReportModal
          date={date}
          tasks={myTasksForToday.filter((t) => t.assignedTo === user?.uid || !isMgr)}
          onClose={() => setShowReportModal(false)}
          onSubmitted={() => { setShowReportModal(false); if (isMgr) loadDashboard(); }}
        />
      )}
    </div>
  );
}

function TabBtn({ active, onClick, children }) {
  return (
    <button
      onClick={onClick}
      style={{
        padding: '8px 14px',
        background: 'transparent',
        border: 'none',
        borderBottom: active ? '2px solid var(--primary, #2563EB)' : '2px solid transparent',
        color: active ? 'var(--primary, #2563EB)' : 'var(--text2)',
        fontWeight: active ? 700 : 500,
        cursor: 'pointer',
        fontSize: 13.5,
        marginBottom: -2,
      }}
    >
      {children}
    </button>
  );
}

function TaskRow({ task: tk, today, isMgr, onStart, onUpdate, onFeedback, onCarryForward, onDelete, onToggleSubtask }) {
  const st = STATUS_META[tk.status] || STATUS_META.todo;
  const carried = Number(tk.carryCount) || 0;
  const od = isOverdue(tk, today);
  const subtasks = Array.isArray(tk.subtasks) ? tk.subtasks : [];
  const doneSubCount = subtasks.filter((s) => s.done).length;
  return (
    <div className="card" style={{ padding: 14 }}>
      <div className="flex items-start justify-between" style={{ gap: 12, flexWrap: 'wrap' }}>
        <div style={{ flex: '1 1 320px', minWidth: 0 }}>
          <div className="flex items-center" style={{ gap: 6, flexWrap: 'wrap' }}>
            <strong style={{ fontSize: 14.5 }}>{tk.title}</strong>
            <span className={`badge ${st.badge}`}>{st.label}</span>
            {subtasks.length > 0 && (
              <span className={`badge ${doneSubCount === subtasks.length ? 'badge-green' : 'badge-blue'}`}>
                ☑ {doneSubCount}/{subtasks.length} Done
              </span>
            )}
            {/* Work the person did that nobody asked for still counts, and
                the day's record is wrong without it. */}
            {tk.selfAdded && <span className="badge" style={{ background: 'var(--surface2)' }} data-testid="task-self">✋ Added by me</span>}
            {/* A task on its fifth morning is a different conversation from
                one on its first, so the list says which. */}
            {carried > 0 && (
              <span className="badge badge-amber" data-testid="task-carried"
                title={tk.originalDate ? `First asked for on ${tk.originalDate}` : undefined}>
                ↪ Carried {carried > 1 ? `×${carried}` : ''}
              </span>
            )}
            {tk.priority === 'urgent' && <span className="badge badge-red">🔥 Urgent</span>}
            {od && <span className="badge badge-red">⏰ Overdue</span>}
            {tk.department && <span className="badge" style={{ background: 'var(--surface2)' }}>{tk.department}</span>}
            {tk.carriedFromDate && <span className="badge" style={{ background: 'var(--surface2)' }}>↪ From {tk.carriedFromDate}</span>}
          </div>
          {tk.description && <div style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 4 }}>{tk.description}</div>}
          {subtasks.length > 0 && (
            <div style={{ marginTop: 8, padding: '8px 10px', borderRadius: 8, background: 'var(--surface2, #f8fafc)', border: '1px solid var(--border)', display: 'flex', flexDirection: 'column', gap: 5 }}>
              <div style={{ fontSize: 11.5, fontWeight: 600, color: 'var(--text2)' }}>
                Checklist ({doneSubCount}/{subtasks.length} completed · {subtasks.length - doneSubCount} remaining)
              </div>
              {subtasks.map((stItem) => (
                <label key={stItem.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 12.5 }}>
                  <input
                    type="checkbox"
                    checked={!!stItem.done}
                    onChange={() => onToggleSubtask && onToggleSubtask(stItem.id)}
                  />
                  <span style={{ textDecoration: stItem.done ? 'line-through' : 'none', color: stItem.done ? 'var(--text3)' : 'var(--text)' }}>
                    {stItem.title}
                  </span>
                </label>
              ))}
            </div>
          )}
          <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 6, display: 'flex', gap: 12, flexWrap: 'wrap' }}>
            <span>👤 {tk.assignedToName}</span>
            <span>📅 {tk.date} · Due {tk.deadlineTime || DEFAULT_EOD}</span>
            {tk.assignedAt && <span>Assigned {fmtTime(tk.assignedAt)}</span>}
            {tk.startedAt && <span>Started {fmtTime(tk.startedAt)}</span>}
            {tk.completedAt && <span>Done {fmtTime(tk.completedAt)}</span>}
            {tk.actualMinutes != null && <span>⏱ {tk.actualMinutes} min</span>}
          </div>

          {tk.reason && tk.status !== 'completed' && (
            <div data-testid="task-reason-note"
              style={{ marginTop: 6, fontSize: 12, color: 'var(--amber, #b45309)', background: 'rgba(245,158,11,.08)', padding: '5px 8px', borderRadius: 6 }}>
              <b>{carried > 0 && !NEEDS_REASON.includes(tk.status) ? 'Held up by:' : 'Reason:'}</b> {tk.reason}
              {tk.expectedDate ? ` · Expected: ${tk.expectedDate}` : ''}
            </div>
          )}

          {tk.remarks && (
            <div style={{ marginTop: 6, fontSize: 12.5, color: 'var(--text)' }}>
              <b>Remarks:</b> {tk.remarks}
            </div>
          )}

          {Array.isArray(tk.attachments) && tk.attachments.length > 0 && (
            <div style={{ marginTop: 6, display: 'flex', gap: 6, flexWrap: 'wrap' }}>
              {tk.attachments.map((a, idx) => (
                <a key={idx} href={a.url} target="_blank" rel="noopener noreferrer"
                  className="btn btn-xs btn-ghost" style={{ border: '1px solid var(--border)' }}>
                  📎 {a.name || `Attachment ${idx + 1}`}
                </a>
              ))}
            </div>
          )}

          {(tk.qualityRating || tk.managementFeedback) && (
            <div style={{ marginTop: 6, fontSize: 12, color: 'var(--blue, #2563EB)', background: 'rgba(37,99,235,.06)', padding: '5px 8px', borderRadius: 6 }}>
              {tk.qualityRating ? <span>⭐ {tk.qualityRating}/5 </span> : null}
              {tk.managementFeedback ? <span>· <b>Feedback:</b> {tk.managementFeedback}</span> : null}
            </div>
          )}
        </div>

        <div className="flex" style={{ gap: 6, flexWrap: 'wrap', alignItems: 'center' }}>
          {tk.status === 'todo' && (
            <button className="btn btn-xs btn-ghost" onClick={onStart} style={{ border: '1px solid var(--border)' }}>
              ▶ Start
            </button>
          )}
          <button className="btn btn-xs btn-primary" onClick={onUpdate}>
            Update Progress
          </button>
          {isMgr && (
            <button className="btn btn-xs btn-ghost" onClick={onFeedback} style={{ border: '1px solid var(--border)' }}>
              ⭐ Feedback
            </button>
          )}
          {isMgr && onCarryForward && tk.status !== 'completed' && (
            <button className="btn btn-xs btn-ghost" onClick={onCarryForward} style={{ border: '1px solid var(--border)' }}>
              ↪ Carry Forward
            </button>
          )}
          {isMgr && onDelete && (
            <button className="btn btn-xs btn-ghost" onClick={onDelete}
              style={{ border: '1px solid rgba(239,68,68,.35)', color: '#dc2626' }}>
              🗑 Delete
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

function BulkAssignTab({ staffList, departments, defaultDate, onAssigned }) {
  // What the whole batch is called. A day's work is handed over as a named
  // list, not as ten unrelated lines, and the employee's screen is a great
  // deal easier to read for having the heading on it.
  const [listTitle, setListTitle] = useState('');
  const [pasteText, setPasteText] = useState('');
  const [rows, setRows] = useState([{ title: '', description: '', priority: 'normal', deadlineTime: DEFAULT_EOD, subtasks: [], showSubtasks: false }]);
  const [date, setDate] = useState(defaultDate || todayStr());
  const [defaultDeadlineTime, setDefaultDeadlineTime] = useState(DEFAULT_EOD);
  const [selectedDept, setSelectedDept] = useState('');
  const [selectedUids, setSelectedUids] = useState([]);
  const [saving, setSaving] = useState(false);

  const applyPaste = () => {
    const parsed = parseTaskLines(pasteText);
    if (!parsed.length) return showToast('Paste at least one task line', 'error');
    setRows(parsed.map((title) => ({ title, description: '', priority: 'normal', deadlineTime: defaultDeadlineTime, subtasks: [], showSubtasks: false })));
    showToast(`Parsed ${parsed.length} task(s)`, 'success');
  };

  const toggleUid = (uid) => {
    setSelectedUids((prev) => (prev.includes(uid) ? prev.filter((x) => x !== uid) : [...prev, uid]));
  };

  const selectByDept = (dept) => {
    setSelectedDept(dept);
    if (!dept) return;
    const ids = staffList.filter((u) => u.department === dept).map((u) => u.uid);
    setSelectedUids(ids);
  };

  const validRows = rows.filter((r) => r.title.trim());

  const submit = async (e) => {
    e.preventDefault();
    if (!validRows.length) return showToast('Add at least one task title', 'error');
    if (!selectedUids.length && !selectedDept) return showToast('Select at least one employee or department', 'error');
    setSaving(true);
    try {
      const res = await dailyTasksApi.bulkAssign({
        tasks: validRows.map((r) => ({
          title: r.title,
          description: r.description,
          priority: r.priority,
          deadlineTime: r.deadlineTime,
          subtasks: (r.subtasks || []).map((s) => s.trim()).filter(Boolean),
        })),
        listTitle: listTitle.trim() || undefined,
        assignees: selectedUids,
        department: selectedDept || undefined,
        date,
        defaultDeadlineTime,
      });
      showToast(`Assigned ${res?.createdCount || validRows.length} daily task(s) & notified staff`, 'success');
      onAssigned();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to assign tasks', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <form onSubmit={submit} style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {/* Step 1 — what day, and what the list is called. Both before a
          single task is typed, because they frame everything under them. */}
      <div className="card">
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 10px' }}>1️⃣ Which day, and what is the list called?</h3>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', alignItems: 'flex-end' }}>
          <div className="form-group" style={{ margin: 0 }}>
            <label>Date *</label>
            <input type="date" className="input" data-testid="assign-date" value={date} onChange={(e) => setDate(e.target.value)} />
          </div>
          <div className="form-group" style={{ margin: 0, flex: '1 1 320px' }}>
            <label>Task list title *</label>
            <input className="input" data-testid="assign-list-title" value={listTitle}
              onChange={(e) => setListTitle(e.target.value)}
              placeholder="Today's Tasks — IT &amp; Development" />
          </div>
        </div>
        <div style={{ fontSize: 12, color: 'var(--text2)', marginTop: 8 }}>
          Everyone you assign gets this one heading, with the tasks below it inside.
        </div>
      </div>

      {/* Step 2 — the tasks themselves, with the format spelled out. */}
      <div className="card">
        <h3 style={{ fontSize: 15, fontWeight: 700, margin: '0 0 6px' }}>2️⃣ Add the tasks — one per line</h3>
        {/* The format, shown rather than described: somebody pasting from
            WhatsApp wants to see that their numbering is fine as it is. */}
        <div style={{ fontSize: 12, color: 'var(--text2)', marginBottom: 8 }}>
          <b>Format:</b> one task per line. Numbers and bullets (<code>1.</code> <code>2)</code> <code>-</code> <code>•</code> <code>[ ]</code>)
          are cleaned off automatically, so paste straight from WhatsApp or a notepad. Blank lines are ignored.
        </div>
        <div data-testid="format-example" style={{ fontSize: 12, fontFamily: 'monospace', background: 'var(--bg)', border: '1px dashed var(--border2, var(--border))', borderRadius: 6, padding: '8px 10px', marginBottom: 10, color: 'var(--text2)', whiteSpace: 'pre-line' }}>
          {'1. Follow up with ABC client\n2. Prepare flex print layout\n3. Check stock for vinyl roll'}
        </div>
        <textarea
          className="input"
          rows={5}
          data-testid="assign-paste"
          placeholder="Paste or type your task list here — one per line…"
          value={pasteText}
          onChange={(e) => setPasteText(e.target.value)}
        />
        <div style={{ marginTop: 8 }}>
          <button type="button" className="btn btn-sm btn-ghost" onClick={applyPaste} style={{ border: '1px solid var(--border)' }}>
            ⚡ Parse Lines into Task List
          </button>
        </div>
      </div>

      {/* Multi-row Task Builder */}
      <div className="card">
        <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>✅ Tasks ({validRows.length})</h3>
          <div className="flex items-center" style={{ gap: 8 }}>
            <label style={{ fontSize: 12, color: 'var(--text2)' }}>Default EOD:</label>
            <input type="time" className="input" style={{ width: 'auto' }} value={defaultDeadlineTime} onChange={(e) => setDefaultDeadlineTime(e.target.value)} />
          </div>
        </div>

        <div style={{ display: 'flex', flexDirection: 'column', gap: 10 }}>
          {rows.map((r, idx) => {
            const subList = Array.isArray(r.subtasks) ? r.subtasks : [];
            const activeSubCount = subList.filter((s) => s.trim()).length;
            return (
              <div key={idx} style={{ border: '1px solid var(--border)', borderRadius: 8, padding: 8 }}>
                <div style={{ display: 'grid', gridTemplateColumns: 'minmax(180px, 2fr) minmax(140px, 1.5fr) 110px 100px auto 36px', gap: 8, alignItems: 'center' }}>
                  <input
                    className="input"
                    placeholder={`Task ${idx + 1} title *`}
                    value={r.title}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, title: e.target.value } : x)))}
                  />
                  <input
                    className="input"
                    placeholder="Notes / details (optional)"
                    value={r.description}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, description: e.target.value } : x)))}
                  />
                  <select
                    className="input"
                    value={r.priority}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, priority: e.target.value } : x)))}
                  >
                    <option value="normal">Normal</option>
                    <option value="urgent">🔥 Urgent</option>
                  </select>
                  <input
                    type="time"
                    className="input"
                    title="Optional specific completion time"
                    value={r.deadlineTime}
                    onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx ? { ...x, deadlineTime: e.target.value } : x)))}
                  />
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    style={{ border: '1px solid var(--border)', whiteSpace: 'nowrap' }}
                    onClick={() => setRows((prev) => prev.map((x, i) => (i === idx
                      ? { ...x, showSubtasks: !x.showSubtasks, subtasks: (x.subtasks && x.subtasks.length) ? x.subtasks : [''] }
                      : x)))}
                  >
                    ☑ Sub-tasks{activeSubCount ? ` (${activeSubCount})` : ''}
                  </button>
                  <button
                    type="button"
                    className="btn btn-xs btn-ghost"
                    style={{ color: 'var(--red)' }}
                    onClick={() => setRows((prev) => (prev.length > 1 ? prev.filter((_, i) => i !== idx) : prev))}
                  >
                    ✕
                  </button>
                </div>

                {r.showSubtasks && (
                  <div style={{ marginTop: 8, paddingTop: 8, borderTop: '1px dashed var(--border)', paddingLeft: 12, display: 'flex', flexDirection: 'column', gap: 6 }}>
                    <div style={{ fontSize: 11.5, color: 'var(--text2)', fontWeight: 600 }}>
                      Checklist items inside this task (employee can tick completed items individually):
                    </div>
                    {subList.map((stText, sIdx) => (
                      <div key={sIdx} className="flex items-center" style={{ gap: 6 }}>
                        <span style={{ fontSize: 12, color: 'var(--text3)', width: 18 }}>{sIdx + 1}.</span>
                        <input
                          className="input"
                          style={{ flex: 1 }}
                          placeholder={`Sub-task ${sIdx + 1}…`}
                          value={stText}
                          onChange={(e) => setRows((prev) => prev.map((x, i) => (i === idx
                            ? { ...x, subtasks: x.subtasks.map((s, j) => (j === sIdx ? e.target.value : s)) }
                            : x)))}
                        />
                        <button
                          type="button"
                          className="btn btn-xs btn-ghost"
                          style={{ color: 'var(--red)' }}
                          onClick={() => setRows((prev) => prev.map((x, i) => (i === idx
                            ? { ...x, subtasks: x.subtasks.filter((_, j) => j !== sIdx) }
                            : x)))}
                        >
                          ✕
                        </button>
                      </div>
                    ))}
                    <div>
                      <button
                        type="button"
                        className="btn btn-xs btn-ghost"
                        style={{ border: '1px solid var(--border)' }}
                        onClick={() => setRows((prev) => prev.map((x, i) => (i === idx
                          ? { ...x, subtasks: [...(x.subtasks || []), ''] }
                          : x)))}
                      >
                        + Add Sub-task Item
                      </button>
                    </div>
                  </div>
                )}
              </div>
            );
          })}
        </div>
        <button
          type="button"
          className="btn btn-xs btn-ghost"
          style={{ marginTop: 10, border: '1px solid var(--border)' }}
          onClick={() => setRows((prev) => [...prev, { title: '', description: '', priority: 'normal', deadlineTime: defaultDeadlineTime, subtasks: [], showSubtasks: false }])}
        >
          + Add Another Task Row
        </button>
      </div>

      {/* Multi-Employee / Department Target */}
      <div className="card">
        <div className="flex items-center justify-between" style={{ marginBottom: 10, flexWrap: 'wrap', gap: 8 }}>
          <h3 style={{ fontSize: 15, fontWeight: 700, margin: 0 }}>👥 Assign To Employees ({selectedUids.length} selected)</h3>
          <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
            <select className="input" style={{ width: 'auto' }} value={selectedDept} onChange={(e) => selectByDept(e.target.value)}>
              <option value="">Select by Department…</option>
              {departments.map((d) => <option key={d} value={d}>{d}</option>)}
            </select>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => setSelectedUids(staffList.map((u) => u.uid))}>Select All</button>
            <button type="button" className="btn btn-xs btn-ghost" onClick={() => { setSelectedUids([]); setSelectedDept(''); }}>Clear</button>
          </div>
        </div>
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: 8 }}>
          {staffList.map((u) => {
            const checked = selectedUids.includes(u.uid);
            return (
              <label
                key={u.uid}
                style={{
                  display: 'flex', alignItems: 'center', gap: 8, padding: '6px 10px',
                  borderRadius: 8, border: checked ? '1px solid var(--primary, #2563EB)' : '1px solid var(--border)',
                  background: checked ? 'rgba(37,99,235,.06)' : 'transparent', cursor: 'pointer', fontSize: 13,
                }}
              >
                <input type="checkbox" checked={checked} onChange={() => toggleUid(u.uid)} />
                <div style={{ minWidth: 0 }}>
                  <div style={{ fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{u.name || u.email}</div>
                  <div style={{ fontSize: 11, color: 'var(--text3)' }}>{u.department || u.role}</div>
                </div>
              </label>
            );
          })}
        </div>
      </div>

      <div className="flex items-center justify-between">
        <div style={{ fontSize: 13, color: 'var(--text2)' }}>
          Total assignments to create: <b>{validRows.length * selectedUids.length}</b> (notifications sent automatically)
        </div>
        <button type="submit" className="btn btn-primary" disabled={saving}>
          {saving ? 'Assigning…' : 'Assign Tasks & Notify'}
        </button>
      </div>
    </form>
  );
}

function ManagementDashboardTab({ data, loading, tasks, previousPending, onCarryForwardAll, onFeedback }) {
  const s = data?.summary || {};
  const employees = data?.employees || [];
  const departments = data?.departments || [];
  const thStyle = {
    padding: '10px 14px',
    textAlign: 'left',
    fontSize: 12,
    fontWeight: 600,
    color: 'var(--text2)',
    borderBottom: '1px solid var(--border)',
    background: 'var(--surface2, #f8fafc)',
    whiteSpace: 'nowrap',
  };
  const tdStyle = {
    padding: '10px 14px',
    borderBottom: '1px solid var(--border)',
    verticalAlign: 'middle',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 16 }}>
      {loading && <div style={{ fontSize: 12.5, color: 'var(--text3)' }}>Refreshing dashboard…</div>}

      {/* KPIs */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(150px, 1fr))', gap: 10 }}>
        <KpiCard label="Total Assigned" value={s.total ?? 0} />
        <KpiCard label="Completed" value={s.completed ?? 0} color="var(--green, #059669)" />
        <KpiCard label="In Progress" value={s.inProgress ?? 0} color="var(--blue, #2563EB)" />
        <KpiCard label="Pending / Hold" value={(s.pending ?? 0) + (s.onHold ?? 0)} color="var(--amber, #d97706)" />
        <KpiCard label="Overdue" value={s.overdue ?? 0} color="var(--red, #dc2626)" />
        <KpiCard label="Completion %" value={`${s.completionPct ?? 0}%`} />
      </div>

      {/* Previous Pending Carry Forward */}
      {previousPending.length > 0 && (
        <div className="card flex items-center justify-between" style={{ gap: 10, flexWrap: 'wrap', borderLeft: '4px solid var(--amber, #f59e0b)' }}>
          <div>
            <b>Previous Pending Tasks: {previousPending.length}</b>
            <div style={{ fontSize: 12, color: 'var(--text2)' }}>Carry forward all uncompleted tasks from earlier dates to today.</div>
          </div>
          <button className="btn btn-sm btn-primary" onClick={onCarryForwardAll}>
            ↪ Carry Forward ({previousPending.length})
          </button>
        </div>
      )}

      {/* Department-wise Breakdown (placed above Employee-wise Performance) */}
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <div style={{ padding: '12px 14px', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
          🏢 Department-wise Breakdown
        </div>
        <table style={{ width: '100%', minWidth: 620, borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={thStyle}>Department</th>
              <th style={thStyle}>Assigned</th>
              <th style={thStyle}>Completed</th>
              <th style={thStyle}>Pending / Hold</th>
              <th style={thStyle}>Overdue</th>
              <th style={thStyle}>Completion %</th>
            </tr>
          </thead>
          <tbody>
            {!departments.length ? (
              <tr><td colSpan={6} style={{ ...tdStyle, textAlign: 'center', color: 'var(--text3)', padding: 16 }}>No tasks in selected range.</td></tr>
            ) : departments.map((d) => (
              <tr key={d.department}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>{d.department}</td>
                <td style={tdStyle}>{d.total}</td>
                <td style={{ ...tdStyle, color: 'var(--green)' }}>{d.completed}</td>
                <td style={tdStyle}>{d.pending}</td>
                <td style={{ ...tdStyle, color: d.overdue > 0 ? 'var(--red)' : 'inherit' }}>{d.overdue}</td>
                <td style={tdStyle}>
                  <span className={`badge ${d.completionPct >= 80 ? 'badge-green' : d.completionPct >= 40 ? 'badge-blue' : 'badge-amber'}`}>
                    {d.completionPct}%
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Employee Performance Comparison */}
      <div className="card" style={{ padding: 0, overflow: 'auto' }}>
        <div style={{ padding: '12px 14px', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
          👥 Employee-wise Performance &amp; Daily Report Status ({s.period || 'daily'}: {s.from} → {s.to})
        </div>
        <table style={{ width: '100%', minWidth: 820, borderCollapse: 'collapse', fontSize: 13 }}>
          <thead>
            <tr>
              <th style={thStyle}>Employee</th>
              <th style={thStyle}>Department</th>
              <th style={thStyle}>Assigned</th>
              <th style={thStyle}>Completed</th>
              <th style={thStyle}>Pending/Hold</th>
              <th style={thStyle}>Overdue</th>
              <th style={thStyle}>Completion</th>
              <th style={thStyle}>Time Spent</th>
              <th style={thStyle}>Quality</th>
              <th style={thStyle}>Daily Report</th>
            </tr>
          </thead>
          <tbody>
            {employees.map((e) => (
              <tr key={e.userId}>
                <td style={{ ...tdStyle, fontWeight: 600 }}>{e.name}</td>
                <td style={tdStyle}>{e.department}</td>
                <td style={tdStyle}>{e.total}</td>
                <td style={{ ...tdStyle, color: 'var(--green)' }}>{e.completed}</td>
                <td style={tdStyle}>{e.pending + e.onHold}</td>
                <td style={{ ...tdStyle, color: e.overdue > 0 ? 'var(--red)' : 'inherit' }}>{e.overdue}</td>
                <td style={tdStyle}>
                  <span className={`badge ${e.completionPct >= 80 ? 'badge-green' : e.completionPct >= 40 ? 'badge-blue' : 'badge-amber'}`}>
                    {e.completionPct}%
                  </span>
                </td>
                <td style={tdStyle}>{e.totalMinutes ? `${e.totalMinutes} min` : '—'}</td>
                <td style={tdStyle}>{e.avgRating ? `⭐ ${e.avgRating}` : '—'}</td>
                <td style={tdStyle}>
                  <span className={`badge ${e.reportSubmitted ? 'badge-green' : 'badge-amber'}`}>
                    {e.reportSubmitted ? '✓ Submitted' : '⏳ Pending'}
                  </span>
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      </div>

      {/* Task Review List */}
      {tasks.length > 0 && (
        <div className="card" style={{ padding: 0, overflow: 'auto' }}>
          <div style={{ padding: '12px 14px', fontWeight: 700, borderBottom: '1px solid var(--border)' }}>
            📝 Task Details, Work Proof &amp; Quality Feedback
          </div>
          <table style={{ width: '100%', minWidth: 820, borderCollapse: 'collapse', fontSize: 13 }}>
            <thead>
              <tr>
                <th style={thStyle}>Task</th>
                <th style={thStyle}>Employee</th>
                <th style={thStyle}>Status</th>
                <th style={thStyle}>Timings</th>
                <th style={thStyle}>Remarks / Proof</th>
                <th style={thStyle}>Feedback</th>
              </tr>
            </thead>
            <tbody>
              {tasks.map((tk) => (
                <tr key={tk.id}>
                  <td style={tdStyle}>
                    <div style={{ fontWeight: 600 }}>{tk.title}</div>
                    {Array.isArray(tk.subtasks) && tk.subtasks.length > 0 && (
                      <div style={{ fontSize: 11, color: 'var(--blue, #2563EB)' }}>
                        ☑ {tk.subtasks.filter((s) => s.done).length}/{tk.subtasks.length} sub-tasks done
                      </div>
                    )}
                    {tk.reason && <div style={{ fontSize: 11, color: 'var(--amber)' }}>Reason: {tk.reason} (ETA: {tk.expectedDate || '—'})</div>}
                  </td>
                  <td style={tdStyle}>{tk.assignedToName}</td>
                  <td style={tdStyle}><span className={`badge ${(STATUS_META[tk.status] || STATUS_META.pending).badge}`}>{(STATUS_META[tk.status] || STATUS_META.pending).label}</span></td>
                  <td style={{ ...tdStyle, fontSize: 11.5 }}>
                    <div>Start: {fmtTime(tk.startedAt)}</div>
                    <div>Done: {fmtTime(tk.completedAt)}</div>
                    {tk.actualMinutes != null && <div>⏱ {tk.actualMinutes}m</div>}
                  </td>
                  <td style={{ ...tdStyle, fontSize: 12 }}>
                    {tk.remarks && <div>{tk.remarks}</div>}
                    {Array.isArray(tk.attachments) && tk.attachments.map((a, i) => (
                      <div key={i}><a href={a.url} target="_blank" rel="noopener noreferrer">📎 {a.name}</a></div>
                    ))}
                  </td>
                  <td style={tdStyle}>
                    {tk.qualityRating && <div>⭐ {tk.qualityRating}/5</div>}
                    {tk.managementFeedback && <div style={{ fontSize: 11.5, color: 'var(--text2)' }}>{tk.managementFeedback}</div>}
                    <button className="btn btn-xs btn-ghost" onClick={() => onFeedback(tk)} style={{ marginTop: 2, border: '1px solid var(--border)' }}>
                      Rate / Feedback
                    </button>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </div>
  );
}

function KpiCard({ label, value, color }) {
  return (
    <div className="card" style={{ padding: 12 }}>
      <div style={{ fontSize: 12, color: 'var(--text2)' }}>{label}</div>
      <div style={{ fontSize: 22, fontWeight: 800, color: color || 'var(--text)', marginTop: 4 }}>{value}</div>
    </div>
  );
}

/**
 * A task the employee sets themselves.
 *
 * Deliberately the smallest form on this page: a title, and a date that is
 * already filled in. Somebody logging the plotter repair they just finished
 * will not stop to pick a priority and a deadline, and a form that asks
 * them to is a form they close — leaving the day's record saying they did
 * nothing.
 */
function AddMyTaskModal({ date, onClose, onAdded }) {
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    if (!title.trim()) return showToast('What did you do?', 'error');
    setSaving(true);
    try {
      await dailyTasksApi.addMine({ date, title: title.trim(), description: description.trim() || undefined });
      showToast('Added to your day', 'success');
      onAdded();
    } catch (err) {
      showToast(describeError(err, 'Could not add the task'), 'error');
    } finally { setSaving(false); }
  };

  return createPortal(
    <div
      style={{ position: 'fixed', inset: 0, width: '100vw', height: '100vh', background: 'rgba(0,0,0,.5)', zIndex: 1000, display: 'flex', alignItems: 'flex-start', justifyContent: 'center', padding: '40px 16px 24px', overflowY: 'auto' }}
      onClick={(ev) => { if (ev.target === ev.currentTarget) onClose(); }}
    >
      <form className="card" onSubmit={submit} onClick={(ev) => ev.stopPropagation()}
        style={{ width: '100%', maxWidth: 460, boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 4 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Add my own task</h3>
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>✕</button>
        </div>
        <p style={{ fontSize: 12.5, color: 'var(--text2)', marginTop: 0 }}>
          Something you did that was not on the assigned list — for {date}.
        </p>
        <div className="form-group">
          <label>What did you do? *</label>
          <input className="input" data-testid="my-task-title" value={title} autoFocus
            onChange={(ev) => setTitle(ev.target.value)} placeholder="Fixed the plotter feed roller" required />
        </div>
        <div className="form-group">
          <label>Details <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
          <textarea className="input" rows={2} value={description} onChange={(ev) => setDescription(ev.target.value)} />
        </div>
        <div className="flex justify-end" style={{ gap: 8, marginTop: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" data-testid="my-task-save" disabled={saving}>
            {saving ? 'Adding…' : 'Add to my day'}
          </button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function UpdateProgressModal({ task, onClose, onSaved }) {
  const [status, setStatus] = useState(task.status || 'todo');
  const [reason, setReason] = useState(task.reason || '');
  const [expectedDate, setExpectedDate] = useState(task.expectedDate || '');
  const [remarks, setRemarks] = useState(task.remarks || '');
  const [actualMinutes, setActualMinutes] = useState(task.actualMinutes != null ? String(task.actualMinutes) : '');
  const [attachments, setAttachments] = useState(Array.isArray(task.attachments) ? task.attachments : []);
  const [subtasks, setSubtasks] = useState(Array.isArray(task.subtasks) ? task.subtasks.map((s) => ({ ...s })) : []);
  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);

  const needsReason = NEEDS_REASON.includes(status);

  const handleFiles = async (e) => {
    const files = Array.from(e.target.files || []);
    e.target.value = '';
    if (!files.length) return;
    setUploading(true);
    try {
      for (const file of files) {
        const res = await uploadApi.upload(file);
        if (res?.url) {
          setAttachments((prev) => [...prev, { url: res.url, name: file.name, type: file.type, size: file.size }]);
        }
      }
      showToast('File(s) uploaded', 'success');
    } catch (err) {
      showToast(err?.response?.data?.error || 'Upload failed', 'error');
    } finally {
      setUploading(false);
    }
  };

  const submit = async (e) => {
    e.preventDefault();
    // The reason is the whole point of these two answers: without it,
    // tomorrow's carried copy says only that nobody did the work, which the
    // list already showed. The expected date stays optional — a blocked job
    // often has no honest date, and a forced one is worse than none.
    if (needsReason && !reason.trim()) {
      return showToast(status === 'pending'
        ? 'Please say why this is pending.'
        : 'Please say why this was not completed.', 'error');
    }
    setSaving(true);
    try {
      await dailyTasksApi.updateStatus(task.id, {
        status,
        reason: reason.trim(),
        expectedDate: expectedDate || '',
        remarks: remarks.trim(),
        actualMinutes: actualMinutes !== '' ? Number(actualMinutes) : undefined,
        attachments,
        ...(subtasks.length > 0 ? { subtasks } : {}),
      });
      showToast('Task progress updated', 'success');
      onSaved();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to update task', 'error');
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
        style={{ width: '100%', maxWidth: 500, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto', boxShadow: '0 20px 25px -5px rgba(0,0,0,.35)' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>Update Task Progress</h3>
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>✕</button>
        </div>
        <div style={{ fontWeight: 600, marginBottom: 12, fontSize: 13.5 }}>{task.title}</div>

        {subtasks.length > 0 && (
          <div className="form-group">
            <label>Select Completed Sub-tasks ({subtasks.filter((s) => s.done).length}/{subtasks.length})</label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6, padding: 8, border: '1px solid var(--border)', borderRadius: 8, background: 'var(--surface2, #f8fafc)' }}>
              {subtasks.map((stItem) => (
                <label key={stItem.id} style={{ display: 'flex', alignItems: 'center', gap: 8, cursor: 'pointer', fontSize: 13, margin: 0 }}>
                  <input
                    type="checkbox"
                    checked={!!stItem.done}
                    onChange={() => setSubtasks((prev) => prev.map((x) => (x.id === stItem.id ? { ...x, done: !x.done } : x)))}
                  />
                  <span style={{ textDecoration: stItem.done ? 'line-through' : 'none', color: stItem.done ? 'var(--text3)' : 'var(--text)' }}>
                    {stItem.title}
                  </span>
                </label>
              ))}
            </div>
          </div>
        )}

        <div className="form-group">
          <label>Status *</label>
          <select className="input" data-testid="task-status" value={status} onChange={(e) => setStatus(e.target.value)}>
            {/* An unanswered task offers its own state so the box is never
                blank, but it is not something anyone chooses. */}
            {status === 'todo' && <option value="todo">{STATUS_META.todo.label}</option>}
            {OUTCOMES.map((k) => <option key={k} value={k}>{STATUS_META[k].label}</option>)}
          </select>
        </div>

        {needsReason && (
          <>
            <div className="form-group">
              <label>{status === 'pending' ? 'Why is it pending? *' : 'Why was it not completed? *'}</label>
              <input className="input" data-testid="task-reason" value={reason} onChange={(e) => setReason(e.target.value)}
                placeholder={status === 'pending' ? 'Waiting on the vinyl…' : 'Machine was down all day…'} required />
            </div>
            <div className="form-group">
              <label>Expect to finish by <span style={{ color: 'var(--text3)', fontWeight: 400 }}>(optional)</span></label>
              <input type="date" className="input" value={expectedDate} onChange={(e) => setExpectedDate(e.target.value)} />
            </div>
          </>
        )}

        <div className="form-group">
          <label>Work Remarks</label>
          <textarea className="input" rows={3} value={remarks} onChange={(e) => setRemarks(e.target.value)} placeholder="Progress notes or work completion remarks…" />
        </div>

        <div className="form-group">
          <label>Actual Time Spent (minutes, optional)</label>
          <input type="number" min="0" className="input" value={actualMinutes} onChange={(e) => setActualMinutes(e.target.value)} placeholder="Auto-calculated if started & completed" />
        </div>

        <div className="form-group">
          <label>Upload Photos, Documents &amp; Videos</label>
          <input type="file" multiple accept="image/*,video/*,.pdf,.doc,.docx,.xls,.xlsx,.txt" onChange={handleFiles} disabled={uploading} />
          {uploading && <div style={{ fontSize: 12, color: 'var(--blue)', marginTop: 4 }}>Uploading…</div>}
          {attachments.length > 0 && (
            <div style={{ display: 'flex', flexDirection: 'column', gap: 4, marginTop: 6 }}>
              {attachments.map((a, idx) => (
                <div key={idx} className="flex items-center justify-between" style={{ fontSize: 12, padding: '3px 6px', background: 'var(--surface2)', borderRadius: 4 }}>
                  <a href={a.url} target="_blank" rel="noopener noreferrer">📎 {a.name}</a>
                  <button type="button" className="btn btn-xs btn-ghost" style={{ color: 'var(--red)' }}
                    onClick={() => setAttachments((prev) => prev.filter((_, i) => i !== idx))}>✕</button>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end', marginTop: 12 }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving || uploading}>{saving ? 'Saving…' : 'Save Update'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function FeedbackModal({ task, onClose, onSaved }) {
  const [rating, setRating] = useState(task.qualityRating ? String(task.qualityRating) : '5');
  const [feedback, setFeedback] = useState(task.managementFeedback || '');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await dailyTasksApi.feedback(task.id, { qualityRating: Number(rating), managementFeedback: feedback.trim() });
      showToast('Feedback saved', 'success');
      onSaved();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to save feedback', 'error');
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
        style={{ width: '100%', maxWidth: 440, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>⭐ Work Quality &amp; Feedback</h3>
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>✕</button>
        </div>
        <div style={{ fontSize: 13, fontWeight: 600, marginBottom: 10 }}>{task.title} — {task.assignedToName}</div>
        <div className="form-group">
          <label>Quality Rating (1–5)</label>
          <select className="input" value={rating} onChange={(e) => setRating(e.target.value)}>
            {[5, 4, 3, 2, 1].map((n) => <option key={n} value={n}>{'⭐'.repeat(n)} ({n}/5)</option>)}
          </select>
        </div>
        <div className="form-group">
          <label>Management Feedback</label>
          <textarea className="input" rows={3} value={feedback} onChange={(e) => setFeedback(e.target.value)} placeholder="Review comments for employee…" />
        </div>
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Saving…' : 'Save Feedback'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}

function SubmitDailyReportModal({ date, tasks, onClose, onSubmitted }) {
  const completedDefault = tasks
    .filter((t) => t.status === 'completed')
    .map((t) => `✓ ${t.title}${t.remarks ? ` (${t.remarks})` : ''}`)
    .join('\n');
  const blockersDefault = tasks
    .filter((t) => t.status !== 'completed')
    .map((t) => `• ${t.title} [${t.status}]${t.reason ? ` — ${t.reason}` : ''}${t.expectedDate ? ` (ETA: ${t.expectedDate})` : ''}`)
    .join('\n');

  const [completedTasks, setCompletedTasks] = useState(completedDefault);
  const [blockers, setBlockers] = useState(blockersDefault);
  const [planTomorrow, setPlanTomorrow] = useState('');
  const [saving, setSaving] = useState(false);

  const submit = async (e) => {
    e.preventDefault();
    setSaving(true);
    try {
      await dailyTasksApi.submitReport({ date, completedTasks, blockers, planTomorrow });
      showToast('Daily Work Report submitted', 'success');
      onSubmitted();
    } catch (err) {
      showToast(err?.response?.data?.error || 'Failed to submit daily report', 'error');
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
        style={{ width: '100%', maxWidth: 520, maxHeight: 'calc(100vh - 80px)', overflowY: 'auto' }}>
        <div className="flex items-center justify-between" style={{ marginBottom: 12 }}>
          <h3 style={{ margin: 0, fontSize: 16 }}>📝 Submit Daily Work Report ({date})</h3>
          <button type="button" className="btn btn-ghost btn-xs" onClick={onClose}>✕</button>
        </div>
        <div className="form-group">
          <label>Completed Tasks Today *</label>
          <textarea className="input" rows={4} value={completedTasks} onChange={(e) => setCompletedTasks(e.target.value)} required />
        </div>
        <div className="form-group">
          <label>Pending Tasks / Blockers / Reasons</label>
          <textarea className="input" rows={3} value={blockers} onChange={(e) => setBlockers(e.target.value)} />
        </div>
        <div className="form-group">
          <label>Plan for Tomorrow (Optional)</label>
          <textarea className="input" rows={2} value={planTomorrow} onChange={(e) => setPlanTomorrow(e.target.value)} />
        </div>
        <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
          <button type="button" className="btn btn-ghost" onClick={onClose}>Cancel</button>
          <button type="submit" className="btn btn-primary" disabled={saving}>{saving ? 'Submitting…' : 'Submit Report'}</button>
        </div>
      </form>
    </div>,
    document.body,
  );
}
