/**
 * Breakdowns: what is broken, who has it, and when the machine came back.
 *
 * Two things on this screen are there because of what they prevent.
 *
 * Reporting a fault somebody has already reported is answered as news, not
 * as an error. The server refuses the duplicate and hands back the ticket
 * that already exists; this shows it. When a press stops, several people
 * reach for their phones in the same ten minutes, and the useful reply to
 * the second one is "yes, it is being dealt with — here it is".
 *
 * Closing and releasing are two separate acts with two separate controls.
 * A ticket that stopped a machine for safety closes without putting the
 * machine back into service unless a supervisor ticks the box, and the box
 * is not there for anybody else. Anything that let the person who wants to
 * use the press also declare it safe would undo the point of stopping it.
 */
import { useCallback, useEffect, useState } from 'react';
import { ticketApi, machineAdminApi } from '../../services/api';
import { useT } from '../../i18n/LanguageContext';
import { showToast } from '../common/toast';
import Icon from '../common/Icon';
import { CHECK_TEXT } from './text';
import { maintenanceOf } from '../machines/Category';

const SEVERITIES = [['low', 'sevLow'], ['normal', 'sevNormal'], ['high', 'sevHigh'], ['critical', 'sevCritical']];
// Mirrors the server's own table. The server is the authority; this is so
// the screen offers only moves that will be accepted.
const MOVES = {
  open: ['assigned', 'in_progress'],
  assigned: ['in_progress'],
  in_progress: ['awaiting_verification'],
  awaiting_verification: ['in_progress'],
  closed: ['open'],
  cancelled: [],
};
const stateKey = (s) => `st${s[0].toUpperCase()}${s.slice(1)}`;

function RaiseForm({ machines, onCancel, onRaised }) {
  const t = useT(CHECK_TEXT);
  const [f, setF] = useState({ machineId: machines[0]?.id || '', title: '', detail: '', severity: 'normal', stopped: false });
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');
  const [dup, setDup] = useState(null);
  const set = (k) => (e) => setF((x) => ({ ...x, [k]: e.target.value }));

  const save = async (e) => {
    e.preventDefault();
    setErr(''); setDup(null); setBusy(true);
    try {
      const r = await ticketApi.raise(f.machineId, {
        title: f.title, detail: f.detail, severity: f.severity,
        stoppedAt: f.stopped ? Date.now() : null,
      });
      onRaised(r);
    } catch (x) {
      // 409 is the duplicate guard, which is information rather than a
      // failure: the fault is already on somebody's list.
      if (x.response?.status === 409 && x.response.data?.ticket) setDup(x.response.data.ticket);
      else setErr(x.response?.data?.error || t('saveFailed'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} data-testid="raise-form">
      <div className="form-group">
        <label htmlFor="tk-machine">{t('tMachine')}</label>
        <select id="tk-machine" data-testid="tk-machine" className="input" value={f.machineId} onChange={set('machineId')}>
          {machines.map((m) => <option key={m.id} value={m.id}>{m.name}</option>)}
        </select>
      </div>
      <div className="form-group">
        <label htmlFor="tk-title">{t('tTitle')} *</label>
        <input id="tk-title" data-testid="tk-title" className="input" required maxLength={120} value={f.title} onChange={set('title')} />
      </div>
      <div className="form-group">
        <label htmlFor="tk-detail">{t('tDetail')}</label>
        <textarea id="tk-detail" className="input" rows={3} maxLength={4000} value={f.detail} onChange={set('detail')} />
      </div>
      <div className="form-group">
        <label htmlFor="tk-sev">{t('tSeverity')}</label>
        <select id="tk-sev" data-testid="tk-sev" className="input" value={f.severity} onChange={set('severity')}>
          {SEVERITIES.map(([v, k]) => <option key={v} value={v}>{t(k)}</option>)}
        </select>
      </div>
      <label className="flex" style={{ gap: 8, alignItems: 'center', marginBottom: 14, fontWeight: 600 }}>
        <input type="checkbox" data-testid="tk-stopped" checked={f.stopped}
          onChange={(e) => setF((x) => ({ ...x, stopped: e.target.checked }))} /> {t('tStopped')}
      </label>

      {dup ? (
        <div role="status" data-testid="duplicate-notice" className="card" style={{ borderColor: 'var(--amber, #B45309)', marginBottom: 12 }}>
          <b>{t('alreadyReported')}</b>
          <div style={{ marginTop: 6, fontSize: 13 }}>
            {dup.title} — {t(stateKey(dup.state))}{dup.assignedToName ? ` · ${dup.assignedToName}` : ''}
          </div>
        </div>
      ) : null}
      {err ? <div role="alert" data-testid="raise-error" style={{ color: 'var(--red)', marginBottom: 12 }}>{err}</div> : null}
      <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn btn-primary" data-testid="save-ticket" disabled={busy}>{t('save')}</button>
      </div>
    </form>
  );
}

function CloseForm({ ticket, canSupervise, onCancel, onClosed }) {
  const t = useT(CHECK_TEXT);
  const [note, setNote] = useState('');
  const [restored, setRestored] = useState(!!ticket.stoppedAt);
  const [release, setRelease] = useState(false);
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState('');

  // The box only exists for somebody who may actually use it. Showing it
  // greyed out to everyone else would invite "ask someone to tick it for me".
  const mayRelease = canSupervise;
  const willStayStopped = ticket.safetyStop && !release;

  const save = async (e) => {
    e.preventDefault();
    setErr(''); setBusy(true);
    try {
      const r = await ticketApi.close(ticket.id, {
        note,
        restoredAt: restored ? Date.now() : null,
        release: mayRelease && release,
      });
      onClosed(r);
    } catch (x) {
      setErr(x.response?.data?.error || t('saveFailed'));
      setBusy(false);
    }
  };

  return (
    <form onSubmit={save} data-testid="close-form">
      <div className="form-group">
        <label htmlFor="cl-note">{t('closeNote')}</label>
        <textarea id="cl-note" data-testid="cl-note" className="input" rows={3} maxLength={2000} value={note} onChange={(e) => setNote(e.target.value)} />
      </div>
      {ticket.stoppedAt ? (
        <label className="flex" style={{ gap: 8, alignItems: 'center', marginBottom: 12 }}>
          <input type="checkbox" data-testid="cl-restored" checked={restored} onChange={(e) => setRestored(e.target.checked)} />
          {t('tStopped')} → {t('release')}
        </label>
      ) : null}

      {ticket.safetyStop ? (
        mayRelease ? (
          <label className="flex" style={{ gap: 8, alignItems: 'center', marginBottom: 12, fontWeight: 700 }}>
            <input type="checkbox" data-testid="cl-release" checked={release} onChange={(e) => setRelease(e.target.checked)} />
            {t('release')}
          </label>
        ) : (
          <p data-testid="release-denied" style={{ color: 'var(--text2)', fontSize: 13 }}>{t('releaseOnly')}</p>
        )
      ) : null}
      {willStayStopped ? (
        <p data-testid="stays-stopped" style={{ color: 'var(--amber, #B45309)', fontSize: 13, fontWeight: 600 }}>{t('staysStopped')}</p>
      ) : null}

      {err ? <div role="alert" data-testid="close-error" style={{ color: 'var(--red)', marginBottom: 12 }}>{err}</div> : null}
      <div className="flex" style={{ gap: 8, justifyContent: 'flex-end' }}>
        <button type="button" className="btn btn-ghost" onClick={onCancel}>{t('cancel')}</button>
        <button type="submit" className="btn btn-primary" data-testid="confirm-close" disabled={busy}>{t('closeTicket')}</button>
      </div>
    </form>
  );
}

export default function TicketsTab({ Dialog, kind }) {
  const t = useT(CHECK_TEXT);
  const [data, setData] = useState(null);
  const [machines, setMachines] = useState([]);
  const [failed, setFailed] = useState(false);
  const [showAll, setShowAll] = useState(false);
  const [raising, setRaising] = useState(false);
  const [closing, setClosing] = useState(null);

  const load = useCallback(() => {
    setFailed(false);
    ticketApi.list(showAll ? { show: 'all' } : undefined).then(setData).catch(() => setFailed(true));
    machineAdminApi.list().then((r) => setMachines(r.machines || [])).catch(() => {});
  }, [showAll]);
  useEffect(() => { load(); }, [load]);

  const move = async (tk, to) => {
    try {
      await ticketApi.update(tk.id, { state: to });
      showToast(t('saved'), 'success');
      load();
    } catch (e) { showToast(e.response?.data?.error || t('saveFailed'), 'error'); }
  };

  if (failed) return <div className="card">{t('failed')} <button className="btn btn-sm btn-outline" onClick={load}>{t('retry')}</button></div>;
  if (!data) return <div className="card">{t('loading')}</div>;

  const own = kind ? machines.filter((m) => maintenanceOf(m.category) === kind) : machines;
  const kindOf = (tk) => maintenanceOf(machines.find((m) => m.id === tk.machineId)?.category);
  const tickets = kind ? data.tickets.filter((tk) => kindOf(tk) === kind) : data.tickets;
  return (
    <>
      <div className="flex" style={{ gap: 10, alignItems: 'center', marginBottom: 12, flexWrap: 'wrap' }}>
        <button className="btn btn-primary" data-testid="raise-ticket" onClick={() => setRaising(true)}>
          <Icon name="TriangleAlert" /> {t('raiseTicket')}
        </button>
        <label className="flex" style={{ gap: 6, alignItems: 'center', fontSize: 13 }}>
          <input type="checkbox" data-testid="show-closed" checked={showAll} onChange={(e) => setShowAll(e.target.checked)} />
          {t('showClosed')}
        </label>
      </div>

      {tickets.length ? (
        <div className="crm-box-grid" style={{ '--box-min': '300px' }}>
          {tickets.map((tk) => (
            <div key={tk.id} className="card" data-testid="ticket-row">
              <div className="flex" style={{ justifyContent: 'space-between', gap: 8, alignItems: 'flex-start' }}>
                <div style={{ fontSize: 15, fontWeight: 700 }}>{tk.title}</div>
                <span style={{ fontSize: 11, color: 'var(--text3)' }}>{t(stateKey(tk.state))}</span>
              </div>
              <div style={{ color: 'var(--text2)', fontSize: 13, margin: '2px 0 6px' }}>{tk.machineName}</div>
              {tk.safetyStop ? (
                <div data-testid="safety-tag" style={{ color: 'var(--red)', fontSize: 12, fontWeight: 700, marginBottom: 6 }}>
                  <Icon name="TriangleAlert" size={12} /> {t('safetyStopTag')}
                </div>
              ) : null}
              {tk.reopenCount ? (
                <div data-testid="reopened" style={{ color: 'var(--amber, #B45309)', fontSize: 12, fontWeight: 600, marginBottom: 6 }}>
                  {t('raisedAgain')} ×{tk.reopenCount}
                </div>
              ) : null}
              <div style={{ fontSize: 12, color: 'var(--text3)', marginBottom: 10 }}>
                {t('raisedBy')}: {tk.raisedByName || '—'}
              </div>
              <div className="flex" style={{ gap: 6, flexWrap: 'wrap' }}>
                {(MOVES[tk.state] || []).map((to) => (
                  <button key={to} className="btn btn-outline btn-sm" data-testid={`move-${tk.id}-${to}`} onClick={() => move(tk, to)}>
                    {t(stateKey(to))}
                  </button>
                ))}
                {tk.state === 'awaiting_verification' ? (
                  <button className="btn btn-primary btn-sm" data-testid={`close-${tk.id}`} onClick={() => setClosing(tk)}>
                    {t('closeTicket')}
                  </button>
                ) : null}
              </div>
            </div>
          ))}
        </div>
      ) : <div className="card" data-testid="no-tickets">{t('noTickets')}</div>}

      {raising ? (
        <Dialog title={t('raiseTicket')} onClose={() => setRaising(false)}>
          <RaiseForm machines={own} onCancel={() => setRaising(false)}
            onRaised={() => { setRaising(false); showToast(t('saved'), 'success'); load(); }} />
        </Dialog>
      ) : null}
      {closing ? (
        <Dialog title={closing.title} onClose={() => setClosing(null)}>
          <CloseForm ticket={closing} canSupervise={!!data.canSupervise}
            onCancel={() => setClosing(null)}
            onClosed={(r) => {
              setClosing(null);
              showToast(r.note || t('saved'), r.leavesMachineStopped ? 'error' : 'success');
              load();
            }} />
        </Dialog>
      ) : null}
    </>
  );
}
