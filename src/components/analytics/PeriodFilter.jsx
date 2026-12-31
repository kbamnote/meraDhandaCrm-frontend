/** Which dates Analytics is looking at: a kind of period, then which one. */
import { useState } from 'react';
import { useLang, useT } from '../../i18n/LanguageContext';
import Icon from '../common/Icon';
import { KINDS, periodChoices, periodDates, periodName, readPeriod, stepPeriod } from './period';
import { ANALYTICS_TEXT } from './text';

const LOCALE = { hi: 'hi-IN', mwr: 'hi-IN', gu: 'gu-IN', mr: 'mr-IN' };
const shown = (day) => day.split('-').reverse().join('-');

export default function PeriodFilter({ period, withAll, onChange }) {
  const t = useT(ANALYTICS_TEXT);
  const { lang } = useLang();
  const { kind, start } = readPeriod(period);
  const kinds = withAll ? [...KINDS, 'all'] : KINDS;
  // From one kind to custom dates: start from the dates already on screen.
  const choose = (next) => {
    const { from, to } = periodDates(period);
    onChange(next === 'custom' && from ? `custom.${from}.${to}` : next);
  };
  const { from, to } = periodDates(period);
  const later = start && stepPeriod(period, 1);

  return (
    <div className="flex" data-testid="period-filter" style={{ gap: 10, flexWrap: 'wrap', alignItems: 'center' }}>
      <div className="flex analytics-choices" style={{ gap: 6, flexWrap: 'wrap' }}>
        {kinds.map((k) => <button key={k} type="button" aria-pressed={k === kind} data-testid={`period-${k}`} className={`btn btn-xs ${k === kind ? 'btn-primary' : 'btn-ghost'}`} onClick={() => choose(k)}>{t(`p_${k}`)}</button>)}
      </div>
      {/* On a phone: a dropdown in place of the row of buttons. */}
      <div className="analytics-pickers">
        <label>{t('pickTime')}
          <select className="input" value={kind} onChange={(e) => choose(e.target.value)}>
            {kinds.map((k) => <option key={k} value={k}>{t(`p_${k}`)}</option>)}
          </select>
        </label>
      </div>
      {start ? (
        <div className="flex" style={{ gap: 4, alignItems: 'center' }}>
          <button type="button" className="btn btn-outline btn-xs" data-testid="period-earlier" aria-label={t('earlier')} title={t('earlier')} onClick={() => onChange(stepPeriod(period, -1))}><Icon name="ChevronLeft" /></button>
          <select className="input" style={{ width: 'auto' }} data-testid="period-which" aria-label={t(`p_${kind}`)} value={start} onChange={(e) => onChange(`${kind}.${e.target.value}`)}>
            {periodChoices(period).map((s) => <option key={s} value={s}>{periodName(kind, s, LOCALE[lang])}</option>)}
          </select>
          <button type="button" className="btn btn-outline btn-xs" data-testid="period-later" aria-label={t('later')} title={t('later')} disabled={!later} onClick={() => onChange(later)}><Icon name="ChevronRight" /></button>
        </div>
      ) : null}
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
