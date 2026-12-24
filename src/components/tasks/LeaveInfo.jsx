/** Who is on leave, or just coming back, shown wherever work is being assigned. */
import { useEffect, useState } from 'react';
import { dailyTasksApi } from '../../services/api';
import { socket } from '../../services/realtime';
import { useT } from '../../i18n/LanguageContext';
import { TASK_EXTRA_TEXT, put } from './extraText';

export const niceDate = (iso) => new Date(`${iso}T00:00:00Z`)
  .toLocaleDateString('en-IN', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' });

/** { [userId]: standing } for the day, kept current as leave is approved or answered. */
export function useLeaveOn(date) {
  const [people, setPeople] = useState({});
  useEffect(() => {
    if (!date) return undefined;
    let alive = true;
    const load = () => dailyTasksApi.availability(date)
      .then((r) => { if (alive) setPeople(r.people || {}); })
      .catch(() => { if (alive) setPeople({}); });
    const onChange = ({ path } = {}) => { if (/^(?:mpw\/)?leaves(?:\/|$)/.test(path || '')) load(); };
    setPeople({});
    load();
    socket.on('data:change', onChange);
    return () => { alive = false; socket.off('data:change', onChange); };
  }, [date]);
  return people;
}

/** The same facts as plain text, for a dropdown option or a sentence. */
export function useLeaveWords() {
  const t = useT(TASK_EXTRA_TEXT);
  return (at) => {
    if (!at) return '';
    const back = put(t('backOn'), { date: niceDate(at.returnsOn) });
    const answer = at.response ? t(at.response.status === 'accepted' ? 'confirmed' : 'note') : t('notConfirmed');
    return at.state === 'leave'
      ? `${put(t('leaveTill'), { date: niceDate(at.to) })} · ${back}${at.response ? ` (${answer})` : ''}`
      : `${back} (${answer})`;
  };
}

export function LeaveBadge({ at }) {
  const words = useLeaveWords();
  if (!at) return null;
  return (
    <div data-testid="leave-badge" className={`badge ${at.state === 'leave' ? 'badge-red' : 'badge-green'}`}
      style={{ whiteSpace: 'normal', textAlign: 'left', marginTop: 3 }}>
      {words(at)}{at.response?.note ? ` · ${at.response.note}` : ''}
    </div>
  );
}
