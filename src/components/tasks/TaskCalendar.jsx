/** A month of work at a glance. Pick a day to open its tasks. */
import { useEffect, useState } from 'react';
import { dailyTasksApi } from '../../services/api';
import { useLang, useT } from '../../i18n/LanguageContext';
import { monthCells, shiftMonth } from '../../utils/taskViews';

const L = {
  calendar: { en: 'Task calendar', hi: 'काम का कैलेंडर', hinglish: 'Task calendar', gu: 'કામનું કૅલેન્ડર', mr: 'कामाचे कॅलेंडर', mwr: 'काम रो कैलेंडर' },
  prev: { en: 'Previous month', hi: 'पिछला महीना', hinglish: 'Pichhla mahina', gu: 'પાછલો મહિનો', mr: 'मागील महिना', mwr: 'पाछलो महीनो' },
  next: { en: 'Next month', hi: 'अगला महीना', hinglish: 'Agla mahina', gu: 'આગલો મહિનો', mr: 'पुढील महिना', mwr: 'आगलो महीनो' },
  today: { en: 'Today', hi: 'आज', hinglish: 'Aaj', gu: 'આજે', mr: 'आज', mwr: 'आज' },
  allDone: { en: 'All done', hi: 'सब पूरा', hinglish: 'Sab poora', gu: 'બધું પૂરું', mr: 'सर्व पूर्ण', mwr: 'सगळो पूरो' },
  left: { en: 'Work left', hi: 'काम बाकी', hinglish: 'Kaam baaki', gu: 'કામ બાકી', mr: 'काम बाकी', mwr: 'काम बाकी' },
  failed: { en: 'Calendar could not load', hi: 'कैलेंडर लोड नहीं हुआ', hinglish: 'Calendar load nahi hua', gu: 'કૅલેન્ડર લોડ થયું નથી', mr: 'कॅलेंडर लोड झाले नाही', mwr: 'कैलेंडर लोड कोनी हुयो' },
  retry: { en: 'Retry', hi: 'फिर कोशिश करें', hinglish: 'Phir try karein', gu: 'ફરી પ્રયાસ કરો', mr: 'पुन्हा प्रयत्न करा', mwr: 'फेर कोशिश करो' },
  done: { en: 'done', hi: 'पूरे', hinglish: 'done', gu: 'પૂર્ણ', mr: 'पूर्ण', mwr: 'पूरा' },
};
const LOCALE = { hi: 'hi-IN', gu: 'gu-IN', mr: 'mr-IN', mwr: 'hi-IN' };
// 5 January 2026 was a Monday.
const WEEKDAYS = Array.from({ length: 7 }, (_, i) => new Date(Date.UTC(2026, 0, 5 + i)));

/**
 * `refresh` is anything that changes when a task does, so a day's colour
 * follows the work being ticked off beside it. Nothing is asked for until
 * `ready`, so the day's own list is never kept waiting by a whole month.
 */
export default function TaskCalendar({ date, today, view, viewLabel, params, ready = true, refresh, onPick }) {
  const t = useT(L);
  const { lang } = useLang();
  const locale = LOCALE[lang] || 'en-IN';
  const [month, setMonth] = useState(date.slice(0, 7));
  const [data, setData] = useState({ key: '', days: {} });
  const [failed, setFailed] = useState(false);
  const [attempt, setAttempt] = useState(0);
  useEffect(() => { setMonth(date.slice(0, 7)); }, [date]);

  const query = JSON.stringify({ ...params, month });
  useEffect(() => {
    if (!ready) return undefined;
    let live = true;
    dailyTasksApi.calendar(JSON.parse(query))
      .then((r) => { if (live) { setData({ key: query, days: r?.days || {} }); setFailed(false); } })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [query, refresh, ready, attempt]);
  // Never one person's or one month's numbers under another's heading.
  const days = data.key === query ? data.days : {};

  const title = new Date(`${month}-01T00:00:00Z`).toLocaleDateString(locale, { month: 'long', year: 'numeric', timeZone: 'UTC' });
  return (
    <section className="card task-cal" aria-label={t('calendar')} data-testid="task-calendar">
      <div className="flex items-center justify-between" style={{ marginBottom: 8 }}>
        <button type="button" className="btn btn-ghost btn-xs" aria-label={t('prev')} onClick={() => setMonth(shiftMonth(month, -1))}>‹</button>
        <strong style={{ fontSize: 14 }} data-testid="cal-month">{title}</strong>
        <button type="button" className="btn btn-ghost btn-xs" aria-label={t('next')} onClick={() => setMonth(shiftMonth(month, 1))}>›</button>
      </div>
      <div className="task-cal-grid">
        {WEEKDAYS.map((d) => (
          <span key={d.getTime()} className="task-cal-head">{d.toLocaleDateString(locale, { weekday: 'narrow', timeZone: 'UTC' })}</span>
        ))}
        {monthCells(month).map((d, i) => {
          if (!d) return <span key={`gap${i}`} />;
          const n = days[d];
          const shown = n ? n[view] : 0;
          // On All the useful figure is how much of the day is done; on any
          // other view it is how many of that kind there were.
          const text = !shown ? '' : view === 'all' ? `${n.completed}/${n.all - n.cancelled}` : String(shown);
          const tone = !shown ? '' : n.balance ? ' is-left' : ' is-done';
          return (
            <button
              key={d}
              type="button"
              data-testid={`cal-${d}`}
              className={`task-cal-day${tone}${d === date ? ' is-on' : ''}${d === today ? ' is-today' : ''}`}
              aria-pressed={d === date}
              aria-label={`${d}${shown ? `, ${viewLabel} ${text}${view === 'all' ? ` ${t('done')}` : ''}` : ''}`}
              onClick={() => onPick(d)}
            >
              <span>{Number(d.slice(8))}</span>
              <small>{text}</small>
            </button>
          );
        })}
      </div>
      <div className="flex items-center justify-between" style={{ marginTop: 10, gap: 8, flexWrap: 'wrap', fontSize: 11.5, color: 'var(--text2)' }}>
        {failed ? (
          <span className="flex items-center" style={{ gap: 8 }}>
            <span role="status">{t('failed')}</span>
            <button type="button" className="btn btn-ghost btn-xs" onClick={() => { setFailed(false); setAttempt((n) => n + 1); }}>{t('retry')}</button>
          </span>
        ) : (
          <span className="flex items-center" style={{ gap: 10 }}>
            <span className="flex items-center" style={{ gap: 5 }}><i className="task-cal-dot is-done" />{t('allDone')}</span>
            <span className="flex items-center" style={{ gap: 5 }}><i className="task-cal-dot is-left" />{t('left')}</span>
          </span>
        )}
        {date !== today && <button type="button" className="btn btn-ghost btn-xs" onClick={() => onPick(today)}>{t('today')}</button>}
      </div>
    </section>
  );
}
