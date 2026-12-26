/**
 * An admin's own to-do list. The server keeps it to the person who wrote it;
 * nobody else, admins included, can open it.
 */
import { useCallback, useEffect, useState } from 'react';
import { describeError, todosApi } from '../../services/api';
import { socket } from '../../services/realtime';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import Icon from '../common/Icon';
import { TASK_EXTRA_TEXT } from './extraText';

const linesOf = (raw) => raw.split(/\r?\n/)
  .map((l) => l.replace(/^\s*(?:[-*•]+|\d+[.)])\s*/, '').trim()).filter(Boolean);

export default function MyTodoList({ today }) {
  const t = useT(TASK_EXTRA_TEXT);
  const [todos, setTodos] = useState(null);
  const [raw, setRaw] = useState('');
  const [dueDate, setDueDate] = useState('');
  const [urgent, setUrgent] = useState(false);
  const [busy, setBusy] = useState(false);
  const [editing, setEditing] = useState(null);   // { id, title, dueDate, urgent }

  const load = useCallback(() => todosApi.list().then((r) => setTodos(r.todos))
    .catch((e) => { setTodos((prev) => prev || []); showToast(describeError(e, t('failed')), 'error'); }), [t]);

  useEffect(() => {
    load();
    socket.on('todos:change', load);
    return () => socket.off('todos:change', load);
  }, [load]);

  const run = async (work) => {
    setBusy(true);
    try { await work(); await load(); return true; } catch (e) {
      showToast(describeError(e, t('failed')), 'error');
      return false;
    } finally { setBusy(false); }
  };

  const add = async (e) => {
    e.preventDefault();
    const titles = linesOf(raw);
    if (!titles.length) return;
    if (await run(() => todosApi.add({ titles, dueDate: dueDate || undefined, urgent }))) {
      setRaw(''); setDueDate(''); setUrgent(false);
    }
  };

  const open = (todos || []).filter((x) => !x.done)
    .sort((a, b) => Number(b.urgent) - Number(a.urgent) || (a.dueDate || '9').localeCompare(b.dueDate || '9'));
  const done = (todos || []).filter((x) => x.done).sort((a, b) => b.doneAt - a.doneAt);

  const saveEdit = async (e) => {
    e.preventDefault();
    const { id, title, dueDate: due, urgent: rush } = editing;
    if (!title.trim()) return;
    if (await run(() => todosApi.update(id, { title: title.trim(), dueDate: due || null, urgent: rush }))) setEditing(null);
  };

  const row = (x) => (editing?.id === x.id ? (
    <li key={x.id} data-testid="todo-edit" style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
      <form className="flex items-center" style={{ gap: 10, flexWrap: 'wrap' }} onSubmit={saveEdit}>
        <input className="input" style={{ flex: '1 1 240px' }} autoFocus maxLength={300} aria-label={t('todoWrite')} value={editing.title}
          onChange={(e) => setEditing({ ...editing, title: e.target.value })} />
        <input type="date" className="input" style={{ width: 'auto' }} aria-label={t('dueDate')} value={editing.dueDate}
          onChange={(e) => setEditing({ ...editing, dueDate: e.target.value })} />
        <label className="flex items-center" style={{ gap: 6, margin: 0, fontSize: 13, cursor: 'pointer' }}>
          <input type="checkbox" checked={editing.urgent} onChange={(e) => setEditing({ ...editing, urgent: e.target.checked })} /> {t('urgent')}
        </label>
        <button type="submit" className="btn btn-primary btn-xs" disabled={busy || !editing.title.trim()}>{t('save')}</button>
        <button type="button" className="btn btn-ghost btn-xs" disabled={busy} onClick={() => setEditing(null)}>{t('cancel')}</button>
      </form>
    </li>
  ) : (
    <li key={x.id} className="flex items-center" data-testid="todo-row"
      style={{ gap: 10, padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
      <label className="flex items-center" style={{ gap: 10, flex: 1, minWidth: 0, margin: 0, cursor: 'pointer' }}>
        <input type="checkbox" checked={x.done} disabled={busy}
          onChange={() => run(() => todosApi.update(x.id, { done: !x.done }))} />
        <span style={{ overflowWrap: 'anywhere', textDecoration: x.done ? 'line-through' : 'none', color: x.done ? 'var(--text3)' : 'var(--text)' }}>{x.title}</span>
      </label>
      {x.urgent && !x.done && <span className="badge badge-red">{t('urgent')}</span>}
      {x.dueDate && !x.done && <span className={`badge ${x.dueDate < today ? 'badge-red' : 'badge-blue'}`}>{x.dueDate}</span>}
      {!x.done && <button type="button" className="btn btn-xs btn-ghost" disabled={busy}
        aria-label={`${t('edit')}: ${x.title}`} title={t('edit')}
        onClick={() => setEditing({ id: x.id, title: x.title, dueDate: x.dueDate || '', urgent: !!x.urgent })}><Icon name="Pencil" size={14} /></button>}
      <button type="button" className="btn btn-xs btn-ghost" disabled={busy}
        aria-label={`${t('remove')}: ${x.title}`} title={t('remove')}
        onClick={() => run(() => todosApi.remove(x.id))}><Icon name="X" size={14} /></button>
    </li>
  ));

  return (
    <div data-testid="my-todo" style={{ maxWidth: 760 }}>
      <form className="card" onSubmit={add} style={{ marginBottom: 14 }}>
        <div style={{ fontSize: 12.5, color: 'var(--text2)', marginBottom: 8 }}><Icon name="LockKeyhole" size={13} /> {t('todoHint')}</div>
        <textarea className="input" rows={3} value={raw} onChange={(e) => setRaw(e.target.value)}
          aria-label={t('todoWrite')} placeholder={t('todoWrite')} />
        <div className="flex items-center" style={{ gap: 12, flexWrap: 'wrap', marginTop: 8 }}>
          <label className="flex items-center" style={{ gap: 6, margin: 0, fontSize: 13 }}>
            {t('dueDate')}
            <input type="date" className="input" style={{ width: 'auto' }} value={dueDate} onChange={(e) => setDueDate(e.target.value)} />
          </label>
          <label className="flex items-center" style={{ gap: 6, margin: 0, fontSize: 13, cursor: 'pointer' }}>
            <input type="checkbox" checked={urgent} onChange={(e) => setUrgent(e.target.checked)} /> {t('urgent')}
          </label>
          <button type="submit" className="btn btn-primary btn-sm" disabled={busy || !raw.trim()} style={{ marginLeft: 'auto' }}>{t('todoAdd')}</button>
        </div>
      </form>

      {todos === null ? <div className="spinner" /> : (
        <div className="card" style={{ padding: 0 }}>
          {open.length ? <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{open.map(row)}</ul>
            : <div style={{ padding: 24, textAlign: 'center', color: 'var(--text3)' }}>{t('todoEmpty')}</div>}
        </div>
      )}
      {done.length > 0 && (
        <div className="card" style={{ padding: 0, marginTop: 14 }}>
          <div className="flex items-center justify-between" style={{ padding: '10px 12px', borderBottom: '1px solid var(--border)' }}>
            <b>{t('todoDone')} ({done.length})</b>
            <button type="button" className="btn btn-xs btn-ghost" disabled={busy}
              onClick={() => run(() => todosApi.clearDone())}>{t('clearDone')}</button>
          </div>
          <ul style={{ listStyle: 'none', margin: 0, padding: 0 }}>{done.map(row)}</ul>
        </div>
      )}
    </div>
  );
}
