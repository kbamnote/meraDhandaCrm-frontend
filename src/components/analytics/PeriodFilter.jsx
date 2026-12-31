/** Which dates Analytics is looking at: every choice in one dropdown. */
import { useState } from 'react';
import { useLang, useT } from '../../i18n/LanguageContext';
import { KINDS, periodChoices, periodDates, periodName, periodWord, readPeriod } from './period';
import { ANALYTICS_TEXT } from './text';

const LOCALE = { hi: 'hi-IN', mwr: 'hi-IN', gu: 'gu-IN', mr: 'mr-IN' };
const shown = (day) => day.split('-').reverse().join('-');

export default function PeriodFilter({ period, withAll, onChange }) {
  const t = useT(ANALYTICS_TEXT);
  const { lang } = useLang();
  const { kind, start } = readPeriod(period);
  const { from, to } = periodDates(period);
  // Custom dates start from the dates already on screen.
  const choose = (next) => onChange(next === 'custom' && from ? `custom.${from}.${to}` : next);
  const name = (k, s) => (k === 'fy' ? `${t('p_fy')} ` : '') + periodName(k, s, LOCALE[lang]);

  return (
    <div className="flex" data-testid="period-filter" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <label className="flex" style={{ gap: 8, alignItems: 'center', fontSize: 13, fontWeight: 600, color: 'var(--text2)' }}>{t('pickTime')}
        <select className="input" style={{ width: 'auto' }} data-testid="period-pick" value={start ? periodWord(kind, start) : kind} onChange={(e) => choose(e.target.value)}>
          <option value="custom">{t('p_custom')}</option>
          {withAll ? <option value="all">{t('p_all')}</option> : null}
          {KINDS.map((k) => (
            <optgroup key={k} label={t(`p_${k}`)}>
              {periodChoices(k, period).map((s) => <option key={s} value={periodWord(k, s)}>{name(k, s)}</option>)}
            </optgroup>
          ))}
        </select>
      </label>
      {kind === 'custom' ? <CustomDates key={period} from={from} to={to} t={t} onChange={onChange} />
        : from ? <span data-testid="period-dates" style={{ fontSize: 13, color: 'var(--text2)' }}>{shown(from)} → {shown(to)}</span> : null}
    </div>
  );
}

/** Two dates and a button: figures are read once, not at every key pressed. */
function CustomDates({ from, to, t, onChange }) {
  const [a, setA] = useState(from);
  const [b, setB] = useState(to);
  const wrong = a && b && a > b;
  const tooLong = !wrong && (Date.parse(b) - Date.parse(a)) / 86400000 > 731;
  const ready = a >= '1900' && b >= '1900' && !wrong && !tooLong;
  return (
    <form className="flex" style={{ gap: 8, flexWrap: 'wrap', alignItems: 'center' }} onSubmit={(e) => { e.preventDefault(); if (ready) onChange(`custom.${a}.${b}`); }}>
      <label className="flex" style={{ gap: 6, alignItems: 'center', fontSize: 13 }}>{t('fromDate')}<input type="date" className="input" style={{ width: 'auto' }} data-testid="period-from" value={a} onChange={(e) => setA(e.target.value)} /></label>
      <label className="flex" style={{ gap: 6, alignItems: 'center', fontSize: 13 }}>{t('toDate')}<input type="date" className="input" style={{ width: 'auto' }} data-testid="period-to" value={b} onChange={(e) => setB(e.target.value)} /></label>
      <button type="submit" className="btn btn-primary btn-sm" data-testid="period-show" disabled={!ready || (a === from && b === to)}>{t('showDates')}</button>
      {wrong || tooLong ? <span role="alert" style={{ color: 'var(--red)', fontSize: 13 }}>{t(wrong ? 'datesWrong' : 'datesLong')}</span> : null}
    </form>
  );
}
