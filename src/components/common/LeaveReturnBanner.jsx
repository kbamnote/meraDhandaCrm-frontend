/**
 * Shown to somebody whose leave ends today, or who is due back: when to come,
 * with Accept or a note. It stays on every page until they answer.
 */
import { useCallback, useEffect, useState } from 'react';
import { describeError, meApi } from '../../services/api';
import { socket } from '../../services/realtime';
import { useAuth } from '../../context/AuthContext';
import { useT } from '../../i18n/LanguageContext';
import { TASK_EXTRA_TEXT, put } from '../tasks/extraText';
import { niceDate } from '../tasks/LeaveInfo';
import { showToast } from './toast';
import Icon from './Icon';

const shopToday = () => new Date(Date.now() + 330 * 60000).toISOString().slice(0, 10);

export default function LeaveReturnBanner() {
  const t = useT(TASK_EXTRA_TEXT);
  const { profile, isPlatformAdmin } = useAuth();
  const me = isPlatformAdmin ? null : profile?.id;
  const [leave, setLeave] = useState(null);
  const [note, setNote] = useState(null);
  const [busy, setBusy] = useState(false);

  const load = useCallback(() => (me
    ? meApi.leaveReturn().then((r) => setLeave(r.leave)).catch(() => {}) : undefined), [me]);
  useEffect(() => {
    load();
    const onChange = ({ path } = {}) => { if (/^(?:mpw\/)?leaves(?:\/|$)/.test(path || '')) load(); };
    socket.on('data:change', onChange);
    window.addEventListener('focus', load);
    return () => { socket.off('data:change', onChange); window.removeEventListener('focus', load); };
  }, [load]);

  const answer = async (body) => {
    setBusy(true);
    try {
      await meApi.answerLeaveReturn(leave.leaveId, body);
      setLeave(null); setNote(null);
      showToast(t('told'), 'success');
    } catch (e) { showToast(describeError(e, t('failed')), 'error'); } finally { setBusy(false); }
  };

  if (!leave || leave.response) return null;
  return (
    <div className="card" data-testid="leave-return" role="status" style={{ marginBottom: 14, borderLeft: '4px solid var(--green, #059669)' }}>
      <div style={{ fontWeight: 700 }}>
        <Icon name="CalendarDays" className="crm-icon-inline" /> {t(shopToday() <= leave.to ? 'endToday' : 'ended')}
      </div>
      <div style={{ fontSize: 13.5, margin: '4px 0 10px' }}>{put(t('comeBack'), { date: niceDate(leave.returnsOn) })}</div>
      {note !== null && (
        <textarea className="input" rows={2} value={note} autoFocus aria-label={t('note')} placeholder={t('noteHint')}
          onChange={(e) => setNote(e.target.value)} style={{ marginBottom: 8 }} />
      )}
      <div className="flex" style={{ gap: 8, flexWrap: 'wrap' }}>
        {note === null ? (
          <>
            <button type="button" className="btn btn-sm btn-success" disabled={busy} onClick={() => answer({ status: 'accepted' })}>{t('accept')}</button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setNote('')}>{t('sendNote')}</button>
          </>
        ) : (
          <>
            <button type="button" className="btn btn-sm btn-primary" disabled={busy || !note.trim()} onClick={() => answer({ status: 'note', note: note.trim() })}>{t('send')}</button>
            <button type="button" className="btn btn-sm btn-ghost" disabled={busy} onClick={() => setNote(null)}>{t('cancel')}</button>
          </>
        )}
      </div>
    </div>
  );
}
