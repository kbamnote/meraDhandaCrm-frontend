/** My Scoreboard: one person's month, each piece of work counted once. */
import { useEffect, useState } from 'react';
import { dailyTasksApi } from '../../services/api';
import { useLang, useT } from '../../i18n/LanguageContext';
import { shiftMonth } from '../../utils/taskViews';

const L = {
  breakdown: { en: 'Task breakdown', hi: 'काम का विवरण', hinglish: 'Task breakdown', gu: 'કામની વિગત', mr: 'कामांचा तपशील', mwr: 'काम रो ब्योरो' },
  rules: { en: 'Scoring rules', hi: 'स्कोर के नियम', hinglish: 'Scoring rules', gu: 'સ્કોરના નિયમો', mr: 'गुणांचे नियम', mwr: 'स्कोर रा नियम' },
  help: { en: 'Each task is counted once, however many days it was carried. Cancelled work does not lower the score.', hi: 'हर काम एक ही बार गिना जाता है, चाहे कितने भी दिन आगे बढ़ा हो। रद्द काम से स्कोर कम नहीं होता।', hinglish: 'Har task ek hi baar gina jata hai, chahe kitne bhi din carry forward hua ho. Cancelled kaam se score kam nahi hota.', gu: 'દરેક કામ એક જ વાર ગણાય છે, ભલે કેટલા દિવસ આગળ ગયું હોય. રદ થયેલા કામથી સ્કોર ઘટતો નથી.', mr: 'प्रत्येक काम एकदाच मोजले जाते, कितीही दिवस पुढे गेले तरी. रद्द कामामुळे स्कोअर कमी होत नाही.', mwr: 'हरेक काम एक ही बार गिण्यो जावै, चाहे कित्ता ही दिन आगै गयो हो। रद्द काम सूं स्कोर कम कोनी हुवै।' },
  me: { en: 'Me', hi: 'मैं', hinglish: 'Main', gu: 'હું', mr: 'मी', mwr: 'म्हैं' },
  whose: { en: 'Whose scoreboard', hi: 'किसका स्कोरबोर्ड', hinglish: 'Kiska scoreboard', gu: 'કોનું સ્કોરબોર્ડ', mr: 'कोणाचा स्कोअरबोर्ड', mwr: 'किणरो स्कोरबोर्ड' },
  prev: { en: 'Previous month', hi: 'पिछला महीना', hinglish: 'Pichhla mahina', gu: 'પાછલો મહિનો', mr: 'मागील महिना', mwr: 'पाछलो महीनो' },
  next: { en: 'Next month', hi: 'अगला महीना', hinglish: 'Agla mahina', gu: 'આગલો મહિનો', mr: 'पुढील महिना', mwr: 'आगलो महीनो' },
  loading: { en: 'Loading…', hi: 'लोड हो रहा है…', hinglish: 'Load ho raha hai…', gu: 'લોડ થઈ રહ્યું છે…', mr: 'लोड होत आहे…', mwr: 'लोड हुय रह्यो है…' },
  failed: { en: 'Scoreboard could not load. Please try again.', hi: 'स्कोरबोर्ड लोड नहीं हुआ। फिर कोशिश करें।', hinglish: 'Scoreboard load nahi hua. Phir try karein.', gu: 'સ્કોરબોર્ડ લોડ થયું નથી. ફરી પ્રયાસ કરો.', mr: 'स्कोअरबोर्ड लोड झाला नाही. पुन्हा प्रयत्न करा.', mwr: 'स्कोरबोर्ड लोड कोनी हुयो। फेर कोशिश करो।' },
  empty: { en: 'No tasks in this month.', hi: 'इस महीने कोई काम नहीं।', hinglish: 'Is mahine koi task nahi.', gu: 'આ મહિને કોઈ કામ નથી.', mr: 'या महिन्यात काम नाही.', mwr: 'इण महीनै कोई काम कोनी।' },
  score: { en: 'Completed', hi: 'पूरा हुआ', hinglish: 'Completed', gu: 'પૂર્ણ', mr: 'पूर्ण', mwr: 'पूरो' },
  of: { en: '{done} of {total} tasks', hi: '{total} में से {done} काम', hinglish: '{total} mein se {done} tasks', gu: '{total}માંથી {done} કામ', mr: '{total} पैकी {done} कामे', mwr: '{total} में सूं {done} काम' },
  onTime: { en: 'Finished on time', hi: 'समय पर पूरा', hinglish: 'Time par poora', gu: 'સમયસર પૂર્ણ', mr: 'वेळेवर पूर्ण', mwr: 'टेम माथे पूरो' },
  all: { en: 'All tasks', hi: 'सभी काम', hinglish: 'All tasks', gu: 'બધાં કામ', mr: 'सर्व कामे', mwr: 'सगळा काम' },
  balance: { en: 'Balance', hi: 'बाकी', hinglish: 'Balance', gu: 'બાકી', mr: 'बाकी', mwr: 'बाकी' },
  pending: { en: 'Pending (stuck)', hi: 'रुके हुए', hinglish: 'Pending (ruka hua)', gu: 'અટકેલાં', mr: 'अडलेली', mwr: 'अटक्योड़ा' },
  cancelled: { en: 'Cancelled', hi: 'रद्द', hinglish: 'Cancelled', gu: 'રદ', mr: 'रद्द', mwr: 'रद्द' },
  carried: { en: 'Carried forward', hi: 'आगे बढ़े काम', hinglish: 'Carry forward hue', gu: 'આગળ ગયેલાં', mr: 'पुढे गेलेली', mwr: 'आगै गयोड़ा' },
  longest: { en: 'Longest carried', hi: 'सबसे ज़्यादा दिन', hinglish: 'Sabse zyada din', gu: 'સૌથી વધુ દિવસ', mr: 'सर्वाधिक दिवस', mwr: 'सगळां सूं घणा दिन' },
  days: { en: 'days', hi: 'दिन', hinglish: 'din', gu: 'દિવસ', mr: 'दिवस', mwr: 'दिन' },
  rating: { en: 'Quality rating', hi: 'गुणवत्ता रेटिंग', hinglish: 'Quality rating', gu: 'ગુણવત્તા રેટિંગ', mr: 'गुणवत्ता रेटिंग', mwr: 'गुणवत्ता रेटिंग' },
  time: { en: 'Time recorded', hi: 'दर्ज समय', hinglish: 'Time recorded', gu: 'નોંધાયેલો સમય', mr: 'नोंदलेला वेळ', mwr: 'दर्ज टेम' },
  passed: { en: 'Passed to me: {total}, done: {done}', hi: 'मुझे सौंपे गए: {total}, पूरे: {done}', hinglish: 'Mujhe pass kiye gaye: {total}, done: {done}', gu: 'મને સોંપેલાં: {total}, પૂર્ણ: {done}', mr: 'मला सोपवलेली: {total}, पूर्ण: {done}', mwr: 'म्हनै सौंप्या: {total}, पूरा: {done}' },
};
const LOCALE = { hi: 'hi-IN', gu: 'gu-IN', mr: 'mr-IN', mwr: 'hi-IN' };
const fill = (s, v) => s.replace(/\{(\w+)\}/g, (_, k) => v[k]);
const hours = (min) => (min ? `${Math.floor(min / 60)}h ${min % 60}m` : '—');

function Box({ label, value, note, color, testid }) {
  return (
    <div className="card" style={{ padding: 14 }} data-testid={testid}>
      <div className="crm-stat-label">{label}</div>
      <div className="crm-stat-value" style={{ marginTop: 4, color: color || 'var(--text)' }}>{value}</div>
      {note ? <div style={{ fontSize: 12, color: 'var(--text3)', marginTop: 4 }}>{note}</div> : null}
    </div>
  );
}

/** `people`: those whose month the viewer may open besides their own. */
export default function TaskScoreboard({ today, people = [] }) {
  const t = useT(L);
  const { lang } = useLang();
  const [month, setMonth] = useState(today.slice(0, 7));
  const [who, setWho] = useState('');
  const [data, setData] = useState(null);
  const [failed, setFailed] = useState(false);
  useEffect(() => {
    let live = true;
    setData(null);
    setFailed(false);
    dailyTasksApi.scoreboard({ month, ...(who ? { assignedTo: who } : {}) })
      .then((r) => { if (live) setData(r); })
      .catch(() => { if (live) setFailed(true); });
    return () => { live = false; };
  }, [month, who]);
  const title = new Date(`${month}-01T00:00:00Z`)
    .toLocaleDateString(LOCALE[lang] || 'en-IN', { month: 'long', year: 'numeric', timeZone: 'UTC' });
  const pct = (n) => (n == null ? '—' : `${n}%`);

  return (
    <div data-testid="scoreboard">
      <div className="card flex items-center" style={{ marginBottom: 14, gap: 8, flexWrap: 'wrap' }}>
        <h3 style={{ flexBasis: '100%', margin: 0 }}>{title}</h3>
        <button type="button" className="btn btn-ghost btn-sm" onClick={() => setMonth(shiftMonth(month, -1))}>{t('prev')}</button>
        <button type="button" className="btn btn-ghost btn-sm" disabled={month >= today.slice(0, 7)} onClick={() => setMonth(shiftMonth(month, 1))}>{t('next')}</button>
        {people.length > 0 && (
          <select className="input" aria-label={t('whose')} style={{ width: 'auto' }} value={who} onChange={(e) => setWho(e.target.value)}>
            <option value="">{t('me')}</option>
            {people.map((p) => <option key={p.id} value={p.id}>{p.name}</option>)}
          </select>
        )}
      </div>
      {failed ? <div className="card" role="alert" style={{ padding: 24, textAlign: 'center' }}>{t('failed')}</div>
        : !data ? <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text3)' }}>{t('loading')}</div>
          : (
            <>
              {!data.all && <div className="card" style={{ padding: 24, textAlign: 'center', color: 'var(--text3)', marginBottom: 14 }}>{t('empty')}</div>}
              {data.all > 0 && (
                <>
                  <div className="crm-box-grid" style={{ marginBottom: 12, '--box-min': '240px' }}>
                    <Box testid="score-completed" label={t('score')} value={pct(data.completionPct)} color="var(--green)"
                      note={fill(t('of'), { done: data.completed, total: data.all - data.cancelled })} />
                    <Box testid="score-ontime" label={t('onTime')} value={pct(data.onTimePct)} color="var(--blue)"
                      note={data.timed ? fill(t('of'), { done: data.onTime, total: data.timed }) : ''} />
                  </div>
                  <h3>{t('breakdown')}</h3>
                  <div className="crm-box-grid" style={{ '--box-min': '200px' }}>
                    <Box testid="score-all" label={t('all')} value={data.all} />
                    <Box testid="score-balance" label={t('balance')} value={data.balance} />
                    <Box testid="score-pending" label={t('pending')} value={data.pending} />
                    <Box testid="score-cancelled" label={t('cancelled')} value={data.cancelled} />
                    <Box testid="score-carried" label={t('carried')} value={data.everCarried} />
                    <Box testid="score-longest" label={t('longest')} value={data.longestDays ? `${data.longestDays} ${t('days')}` : '—'} />
                    <Box testid="score-rating" label={t('rating')} value={data.avgRating == null ? '—' : `${data.avgRating}/5`} />
                    <Box testid="score-time" label={t('time')} value={hours(data.minutes)} />
                  </div>
                </>
              )}
              {data.passedToMe > 0 && <p style={{ fontSize: 13, marginTop: 12 }}>{fill(t('passed'), { total: data.passedToMe, done: data.passedToMeDone })}</p>}
              <div className="card" style={{ marginTop: 14 }}><h3>{t('rules')}</h3><p style={{ fontSize: 12.5, color: 'var(--text2)', margin: 0 }}>{t('help')}</p></div>
            </>
          )}
    </div>
  );
}
